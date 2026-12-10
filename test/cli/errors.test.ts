import { Errors } from '@oclif/core';
import { expect } from 'chai';

import { withUnknownResult } from '../../src/cli/errors/unknown-result.js';
import { exitCode, toCliError } from '../../src/cli/errors.js';
import {
    ApiError,
    AuthRequiredError,
    CancelledError,
    DeviceFlowDeniedError,
    DeviceFlowExpiredError,
    NetworkError,
    ValidationError,
} from '../../src/sdk/core/errors.js';

import type { ErrorJson } from '../../src/cli/errors.js';
import type { AnySdkError } from '../../src/sdk/core/errors.js';

/** What oclif reads off a thrown error, in the two places it looks. */
type CliError = Error & { code?: string; exitCode?: number; oclif?: { exit?: number } };

const cases: [AnySdkError, number][] = [
    [new ApiError({ code: 'validation_error', message: 'title: is required', status: 400 }), exitCode.api],
    [new ApiError({ code: 'forbidden', message: 'Access denied', status: 403 }), exitCode.auth],
    [new ApiError({ code: 'migration_wizard_no_company', message: 'No company', status: 403 }), exitCode.auth],
    [new ApiError({ message: 'Forbidden', status: 403 }), exitCode.auth],
    [new ApiError({ code: 'revision_conflict', message: 'Revision changed', status: 409 }), exitCode.api],
    [new ApiError({ code: 'validation_failed', message: 'Invalid input', status: 422 }), exitCode.api],
    [new AuthRequiredError('missing'), exitCode.auth],
    [new AuthRequiredError('rejected'), exitCode.auth],
    [new CancelledError(), exitCode.cancelled],
    [new DeviceFlowDeniedError(), exitCode.auth],
    [new DeviceFlowExpiredError(), exitCode.auth],
    [new NetworkError('https://api.example.com/apps/', new TypeError('fetch failed')), exitCode.network],
    [new ValidationError([{ message: 'is required', path: 'appleBundleId' }]), exitCode.usage],
];

describe('toCliError', () => {
    it('gives every error kind an exit code and a non-empty message', () => {
        for (const [error, exit] of cases) {
            const mapped = toCliError(error) as CliError;

            expect(mapped.exitCode, error.kind).to.equal(exit);
            expect(mapped.oclif?.exit, error.kind).to.equal(exit);
            expect(mapped.message, error.kind).to.not.equal('');
        }
    });

    it('sets both places oclif takes the exit code from', () => {
        // handle() reads oclif.exit; Command.catch under --json reads exitCode and never rethrows
        const mapped = toCliError(new CancelledError()) as CliError;

        expect(mapped.oclif?.exit).to.equal(130);
        expect(mapped.exitCode).to.equal(130);
    });

    it('preserves oclif errors and their assigned exits for JSON handling', () => {
        for (const exit of [exitCode.usage, exitCode.cancelled]) {
            const error = new Errors.CLIError('Invalid flag', { code: 'invalid_flag', exit, suggestions: ['Use --help'] });
            const mapped = toCliError(error) as CliError;

            expect(mapped).to.equal(error);
            expect(mapped.exitCode).to.equal(exit);
            expect(mapped.oclif?.exit).to.equal(exit);
            expect(mapped.message).to.equal('Invalid flag');
            expect(mapped.code).to.equal('invalid_flag');
            expect(error.suggestions).to.deep.equal(['Use --help']);
        }
    });

    it('keeps an existing exitCode and does not turn non-exiting errors into usage errors', () => {
        const explicit = Object.assign(new Errors.CLIError('Already mapped', { exit: 4 }), { exitCode: 4 });
        const nonExiting = new Errors.CLIError('Handled elsewhere', { exit: false });

        expect(toCliError(explicit)).to.equal(explicit);
        expect(explicit.exitCode).to.equal(4);
        expect(toCliError(nonExiting)).to.equal(nonExiting);
        expect(nonExiting).to.not.have.property('exitCode');
    });

    it('names the flag the user typed, not the sdk field, for a validation issue', () => {
        const error = new ValidationError([
            { message: 'is required', path: 'appleBundleId' },
            { message: 'at least one store binding is required' },
        ]);

        expect(toCliError(error).message).to.equal(
            'Invalid input:\n  --apple-bundle-id: is required\n  at least one store binding is required',
        );
    });

    it('keeps a real server code and hides the synthetic http_<status> one', () => {
        const real = toCliError(new ApiError({ code: 'validation_error', message: 'title: is required', status: 400 }));
        const synthetic = toCliError(new ApiError({ code: 'http_500', message: 'Server error', status: 500 }));

        expect((real as CliError).code).to.equal('validation_error');
        expect((synthetic as CliError).code).to.equal(undefined);
    });

    it('carries the server wait as retry_after_seconds, rounded up, and only when there is one', () => {
        const waited = toCliError(
            new ApiError({ code: 'attribution_busy', message: 'busy', retryAfterMs: 30_000, status: 429 }),
        ) as CliError & { json: ErrorJson };

        const rounded = toCliError(
            new ApiError({ code: 'attribution_busy', message: 'busy', retryAfterMs: 1500, status: 429 }),
        ) as CliError & { json: ErrorJson };

        const plain = toCliError(
            new ApiError({ code: 'validation_error', message: 'title: is required', status: 400 }),
        ) as CliError & { json: ErrorJson };

        expect(waited.json.retry_after_seconds).to.equal(30);
        expect(waited.json.error_code).to.equal('attribution_busy');
        expect(rounded.json.retry_after_seconds).to.equal(2);
        expect(plain.json).to.not.have.property('retry_after_seconds');
    });

    // Admission: external behavior. A 429 or 5xx of a request that the transport retried (a read) says what to do
    // next; a request sent once (a write) gets no such hint: a repeat of it can make a copy.
    describe('the next step of an HTTP status', () => {
        const RATE = 'The Adapty server limits the request rate. Wait a minute, then run the command again.';
        const SERVER = 'This is a temporary failure of the Adapty server. Try again in a few minutes.';

        const read = (init: ConstructorParameters<typeof ApiError>[0]): ApiError =>
            new ApiError({ ...init, retried: true });

        const hints: [string, ApiError, string | undefined][] = [
            ['429', read({ message: 'GET /apps/ failed with HTTP 429', status: 429 }), RATE],
            ['500', read({ code: 'http_500', message: 'GET /apps/ failed with HTTP 500', status: 500 }), SERVER],
            ['502', read({ code: 'http_502', message: 'GET /apps/ failed with HTTP 502', status: 502 }), SERVER],
            ['503 with a server code', read({ code: 'service_unavailable', message: 'service_unavailable', status: 503 }), SERVER],
            ['504', read({ message: 'GET /apps/ failed with HTTP 504', status: 504 }), SERVER],
            ['400', read({ code: 'validation_error', message: 'title: is required', status: 400 }), undefined],
            ['403', read({ code: 'forbidden', message: 'Access denied', status: 403 }), undefined],
            ['404', read({ code: 'not_found', message: 'Not found.', status: 404 }), undefined],
            ['a code hint over a status hint', read({ code: 'flow_publishing', message: 'Publishing.', status: 503 }),
                'Wait until the publish ends.'],
            ['a 503 of a write sent once', new ApiError({ message: 'POST /apps/x/flows/f/duplicate failed with HTTP 503', status: 503 }),
                undefined],
            ['a 429 of a write sent once', new ApiError({ message: 'POST /apps/x/flows failed with HTTP 429', status: 429 }), undefined],
        ];

        for (const [name, error, hint] of hints) {
            it(`${name}: ${hint === undefined ? 'no hint' : 'the hint under the message and in --json'}`, () => {
                const mapped = toCliError(error) as CliError & { json: ErrorJson };

                expect(mapped.message).to.equal(hint === undefined ? error.message : `${error.message}\n${hint}`);
                expect(mapped.json.hint).to.equal(hint);
            });
        }

        it('a lost write (5xx) says only that the result is unknown, never to try again', () => {
            const error = new ApiError({ message: 'POST /apps/x/retention-messages failed with HTTP 503', status: 503 });
            const mapped = withUnknownResult(error, 'Do not repeat the create before you read the list.') as CliError & { json: ErrorJson };

            expect(mapped.message).to.equal('POST /apps/x/retention-messages failed with HTTP 503\n'
                + 'The result is unknown: the answer to the write was lost. Do not repeat the create before you read the list.');

            expect(mapped.json.message).to.not.contain('Try again');
        });
    });

    it('tells which host could not be reached', () => {
        const error = new NetworkError('https://api.example.com/apps/', new TypeError('fetch failed'));

        expect(toCliError(error).message).to.contain('https://api.example.com/apps/');
    });

    it('passes a foreign error through untouched and wraps a thrown non-error', () => {
        const foreign = new TypeError('boom');

        expect(toCliError(foreign)).to.equal(foreign);
        expect(foreign).to.not.have.property('exitCode');
        expect(toCliError('boom').message).to.equal('boom');
    });
});
