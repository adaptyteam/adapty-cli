import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

import { exitCode } from '../../../../../src/cli/errors.js';
import { TEST_APP_ID, TEST_RESOURCE_ID } from '../../../../helpers/mock-fetch.js';
import { routeFetch } from '../../../../helpers/route-fetch.js';

import type { RouteAnswer } from '../../../../helpers/route-fetch.js';

const VALIDATE_PATH = `/api/v1/developer/apps/${TEST_APP_ID}/flows/${TEST_RESOURCE_ID}/config/validate/`;
const CONFIG = '{"locales":[],"screens":[]}';
const apiError = (status: number, message: string) => ({ error_code: 'error', errors: { non_field_errors: [message] }, status_code: status });
const NOT_PUBLISHABLE = { issues: [{ message: 'missing screens', severity: 'error' }], valid: false };

type Row = {
    /** The answer of the validate POST; none when no request may go out. */
    answer?: RouteAnswer;
    /** Arguments after `flows config validate`. */
    argv?: string[];
    exit: number;
    id: string;
    json?: boolean;
    /** With --json on a failure: fields of the printed `error` object. */
    jsonError?: Record<string, unknown>;
    /** Part of stdout on a success, or of the error message. */
    output: string;
    /** How many validate POSTs went out. */
    sent: number;
    /** What stdin holds, for `--config-file -`. */
    stdin?: string;
    token?: boolean;
};

const standard = [TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--config', CONFIG];

/**
 * external: `flows config validate` is a gate for scripts and agents. Exit 1 says only "the server checked the config
 * and it is not publishable"; when the check was not made, the exit code says why (3 auth, 4 API, 5 network, 2 input),
 * so a failed check never reads as a bad config. The POST is sent once.
 */
const rows: Row[] = [
    { answer: { body: { issues: [], valid: true } }, exit: 0, id: '200 valid true: exit 0', output: 'Config is publishable.', sent: 1 },
    { answer: { body: NOT_PUBLISHABLE }, exit: 1, id: '200 valid false: exit 1', output: 'Config is NOT publishable.', sent: 1 },
    { answer: { body: NOT_PUBLISHABLE }, exit: 1, id: '200 valid false, --json: exit 1, the answer as sent', json: true, output: '"valid": false', sent: 1 },
    { answer: { contentType: 'text/html', raw: '<html>Bad gateway</html>', status: 502 }, exit: exitCode.api, id: '502: exit 4, sent once', output: '502', sent: 1 },
    { answer: { contentType: 'text/html', raw: '<html>Bad gateway</html>', status: 502 }, exit: exitCode.api, id: '502, --json: exit 4, status_code 502', json: true, jsonError: { status_code: 502 }, output: '502', sent: 1 },
    { answer: { body: { issues: [], valid: true } }, argv: [TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--config-file', '-'], exit: 0, id: '--config-file - reads stdin: the config sent as given', output: 'Config is publishable.', sent: 1, stdin: CONFIG },
    { answer: { body: apiError(404, 'Flow not found.'), status: 404 }, exit: exitCode.api, id: '404: exit 4', output: 'Flow not found.', sent: 1 },
    { answer: { contentType: 'text/html', raw: '<html>Gateway page</html>' }, exit: exitCode.api, id: '200 HTML page: exit 4', output: 'not a JSON object', sent: 1 },
    { answer: { body: { issues: [] } }, exit: exitCode.api, id: '200 JSON without valid: exit 4, not "not publishable"', output: 'has no valid', sent: 1 },
    { answer: { body: { issues: [], valid: 'false' } }, exit: exitCode.api, id: '200 valid not a boolean: exit 4', output: 'has no valid', sent: 1 },
    { answer: { body: { detail: 'Invalid token.' }, status: 401 }, exit: exitCode.auth, id: '401: exit 3', output: 'adapty auth login', sent: 1 },
    { answer: { body: apiError(403, 'No access to this app.'), status: 403 }, exit: exitCode.auth, id: '403: exit 3', output: 'No access to this app.', sent: 1 },
    { answer: { network: true }, exit: exitCode.network, id: 'no answer: exit 5, sent once', output: 'Could not reach', sent: 1 },
    { exit: exitCode.auth, id: 'no token: exit 3, no request', output: 'Not authenticated.', sent: 0, token: false },
    { argv: ['not-a-uuid', '--app', TEST_APP_ID, '--config', CONFIG], exit: exitCode.usage, id: 'a bad flow id: exit 2, no request', output: 'Invalid flow ID format.', sent: 0 },
    { argv: [TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--config', '{nope'], exit: exitCode.usage, id: 'bad --config JSON: exit 2, no request', output: 'Invalid --config JSON', sent: 0 },
    { argv: [TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--config-file', 'MISSING'], exit: exitCode.usage, id: 'an unreadable --config-file: exit 2, no request', output: 'Could not read', sent: 0 },
];

describe('flows config validate', () => {
    let missingFile: string;

    before(async () => {
        missingFile = join(await mkdtemp(join(tmpdir(), 'adapty-validate-')), 'absent.json');
    });

    after(async () => {
        await rm(join(missingFile, '..'), { force: true, recursive: true });
    });

    // Another test file can leave an exit code behind; each row reads only its own
    beforeEach(() => {
        process.exitCode = undefined;
    });

    afterEach(() => {
        process.exitCode = undefined;
    });

    for (const row of rows) {
        it(row.id, async () => {
            if (row.token !== false) {
                process.env.ADAPTY_TOKEN = 'test-token';
            }

            const fake = routeFetch(row.answer === undefined ? [] : [{ answers: [row.answer], method: 'POST', path: /\/config\/validate\/$/ }]);
            const stdin = row.stdin === undefined ? undefined : sinon.stub(process, 'stdin').value(Readable.from([Buffer.from(row.stdin)]));

            try {
                // MISSING stands for a file in a fresh temp folder that nobody wrote
                const argv = (row.argv ?? standard).map(arg => (arg === 'MISSING' ? missingFile : arg));
                const { error, stdout } = await runCommand(['flows', 'config', 'validate', ...argv, ...(row.json ? ['--json'] : [])]);

                const failure = row.jsonError === undefined
                    ? error?.message
                    : (JSON.parse(stdout) as { error: { message: string } }).error.message;

                expect(error?.oclif?.exit ?? process.exitCode ?? 0, row.id).to.equal(row.exit);
                expect(row.exit <= 1 ? stdout : `${failure}`, row.id).to.include(row.output);
                expect(fake.sent.filter(request => request.path === VALIDATE_PATH).length, row.id).to.equal(row.sent);
                expect(fake.sent.length, row.id).to.equal(row.sent);

                if (row.sent > 0) {
                    expect(fake.sent[0], row.id).to.deep.equal({ body: { config: { locales: [], screens: [] } }, method: 'POST', path: VALIDATE_PATH });
                }

                if (row.jsonError !== undefined) {
                    expect((JSON.parse(stdout) as { error: unknown }).error, row.id).to.deep.include(row.jsonError);
                } else if (row.json) {
                    expect(JSON.parse(stdout), row.id).to.deep.equal(NOT_PUBLISHABLE);
                }
            } finally {
                stdin?.restore();
                fake.stub.restore();
            }
        });
    }
});
