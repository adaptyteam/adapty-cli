import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { restoreFetch } from '../helpers/mock-fetch.js';
import { APP, runCli, sent, serve, useStreams } from '../helpers/retention-messaging.js';

import type { Answer } from '../helpers/retention-messaging.js';
import type * as sinon from 'sinon';

/**
 * The `profiles` writes are thin: each sends the given values once, with no date rule, role rule or default, and shows
 * the answer of the API. The three that can take something away ask first, and send nothing without a yes.
 */

const PROFILE = 'aa0e8400-e29b-41d4-a716-446655440021';
const LEVEL = 'bb0e8400-e29b-41d4-a716-446655440031';
const GRANT = 'cc0e8400-e29b-41d4-a716-446655440041';
const ATTRIBUTE = 'ee0e8400-e29b-41d4-a716-446655440061';
const BASE = `/apps/${APP}/profiles`;

const BY_ID = ['--profile', PROFILE];
const BY_USER = ['--customer-user-id', 'user+42@x'];
const USER_QUERY = { customer_user_id: 'user+42@x' };

const ACCESS = {
    data: {
        inherited: [],
        own: [{
            activated_at: '2026-12-01T10:00:00Z',
            expires_at: '2027-01-31T23:59:59.999999Z',
            paid_access_level_id: LEVEL,
            profile_paid_access_level_id: GRANT,
            title: 'premium',
        }],
        shared: [],
    },
};

const NO_ACCESS = { data: { inherited: [], own: [], shared: [] } };
const SAVED = { data: { id: ATTRIBUTE, name: 'plan_source', value: 'promo' } };
const DELETED_ATTRIBUTE = { deleted: true, id: ATTRIBUTE };
const DELETED_PROFILE = { deleted: true, id: PROFILE };

const refusal = (status: number, code: string, message: string): Answer =>
    ({ body: { error_code: code, errors: { non_field_errors: [message] }, status_code: status }, status });

type Request = { body?: unknown; method: string; path: string; query: Record<string, string> };

const SET = ['access-levels', 'set', '--access-level', LEVEL];
const DATE = ['--expiration-date', '2027-01-31'];
const CREATE = ['attributes', 'create', '--name', 'plan_source', '--value', 'promo'];
const UPDATE = ['attributes', 'update', ATTRIBUTE, '--name', 'plan_source', '--value', 'promo'];
const DELETE_ATTRIBUTE = ['attributes', 'delete', ATTRIBUTE];

describe('profiles writes', () => {
    let fetchStub: sinon.SinonStub | undefined;
    let restoreStreams: () => void;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
        restoreStreams = useStreams({ terminal: false });
    });

    afterEach(() => {
        if (fetchStub) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }

        restoreStreams();
        delete process.env.ADAPTY_TOKEN;
        process.exitCode = undefined;
    });

    const drive = async (args: readonly string[], answer: Answer = {}) => {
        fetchStub = serve([answer]);

        const { error, stderr, stdout } = await runCli(['profiles', ...args, '--app', APP]);

        const requests = sent(fetchStub).map(({ body, method, path, query }): Request => ({
            ...(body === undefined ? {} : { body: JSON.parse(body as string) as unknown }),
            method,
            path,
            query: Object.fromEntries(query),
        }));

        return { error, requests, stderr, stdout };
    };

    // external: each write sends one request to the route of its address form; --json is the answer
    describe('the request', () => {
        type Row = { answer: unknown; args: string[]; id: string; request: Request };

        const attributeBody = { name: 'plan_source', value: 'promo' };

        const rows: Row[] = [
            {
                answer: ACCESS,
                args: [...SET, ...BY_ID, ...DATE, '--yes'],
                id: 'access-levels set by profile ID: the level and the date',
                request: {
                    body: { expiration_date: '2027-01-31', paid_access_level_id: LEVEL },
                    method: 'POST',
                    path: `${BASE}/${PROFILE}/access-levels/`,
                    query: {},
                },
            },
            {
                answer: ACCESS,
                args: [...SET, ...BY_USER, '--yes'],
                id: 'access-levels set by customer user ID with no date: no expiration_date field',
                request: { body: { paid_access_level_id: LEVEL }, method: 'POST', path: `${BASE}/access-levels/`, query: USER_QUERY },
            },
            {
                answer: ACCESS,
                args: [...SET, ...BY_ID, '--expiration-date', '2020-02-30', '--yes'],
                id: 'access-levels set with a past day that does not exist: sent as given',
                request: {
                    body: { expiration_date: '2020-02-30', paid_access_level_id: LEVEL },
                    method: 'POST',
                    path: `${BASE}/${PROFILE}/access-levels/`,
                    query: {},
                },
            },
            {
                answer: SAVED,
                args: [...CREATE, ...BY_ID],
                id: 'attributes create by profile ID: does not ask',
                request: { body: attributeBody, method: 'POST', path: `${BASE}/${PROFILE}/attributes/`, query: {} },
            },
            {
                answer: SAVED,
                args: ['attributes', 'create', '--name', 'score', '--value', '-007', ...BY_USER],
                id: 'attributes create by customer user ID: a numeric value goes as the given string',
                request: { body: { name: 'score', value: '-007' }, method: 'POST', path: `${BASE}/attributes/`, query: USER_QUERY },
            },
            {
                answer: SAVED,
                args: [...UPDATE, ...BY_ID],
                id: 'attributes update by profile ID: does not ask',
                request: { body: attributeBody, method: 'PUT', path: `${BASE}/${PROFILE}/attributes/${ATTRIBUTE}/`, query: {} },
            },
            {
                answer: SAVED,
                args: [...UPDATE, ...BY_USER],
                id: 'attributes update by customer user ID',
                request: { body: attributeBody, method: 'PUT', path: `${BASE}/attributes/${ATTRIBUTE}/`, query: USER_QUERY },
            },
            {
                answer: DELETED_ATTRIBUTE,
                args: [...DELETE_ATTRIBUTE, ...BY_ID, '--yes'],
                id: 'attributes delete by profile ID',
                request: { method: 'DELETE', path: `${BASE}/${PROFILE}/attributes/${ATTRIBUTE}/`, query: {} },
            },
            {
                answer: DELETED_ATTRIBUTE,
                args: [...DELETE_ATTRIBUTE, ...BY_USER, '--yes'],
                id: 'attributes delete by customer user ID',
                request: { method: 'DELETE', path: `${BASE}/attributes/${ATTRIBUTE}/`, query: USER_QUERY },
            },
            {
                answer: DELETED_PROFILE,
                args: ['delete', ...BY_ID, '--yes'],
                id: 'delete by profile ID',
                request: { method: 'DELETE', path: `${BASE}/${PROFILE}/`, query: {} },
            },
            {
                answer: DELETED_PROFILE,
                args: ['delete', ...BY_USER, '--yes'],
                id: 'delete by customer user ID',
                request: { method: 'DELETE', path: `${BASE}/by-customer-user-id/`, query: USER_QUERY },
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { error, requests, stdout } = await drive([...row.args, '--json'], { body: row.answer });

                expect(error).to.equal(undefined);
                expect(process.exitCode).to.equal(undefined);
                expect(requests).to.deep.equal([row.request]);
                expect(JSON.parse(stdout)).to.deep.equal(row.answer);
            });
        }
    });

    // external: what a person reads after each write
    describe('the readable answer', () => {
        const rows = [
            { answer: ACCESS, args: [...SET, ...BY_ID, ...DATE, '--yes'], id: 'access-levels set: the access levels', text: `Own:\n  - Activated At: 2026-12-01T10:00:00Z\n    Expires At: 2027-01-31T23:59:59.999999Z\n    Paid Access Level ID: ${LEVEL}` },
            { answer: NO_ACCESS, args: [...SET, ...BY_ID, ...DATE, '--yes'], id: 'access-levels set: no access levels', text: 'No access levels.' },
            { answer: SAVED, args: [...CREATE, ...BY_ID], id: 'attributes create: the attribute with its ID', text: `ID: ${ATTRIBUTE}\nName: plan_source\nValue: promo` },
            { answer: SAVED, args: [...UPDATE, ...BY_ID], id: 'attributes update: the attribute with its ID', text: `ID: ${ATTRIBUTE}\nName: plan_source\nValue: promo` },
            { answer: DELETED_ATTRIBUTE, args: [...DELETE_ATTRIBUTE, ...BY_ID, '--yes'], id: 'attributes delete', text: `Deleted custom attribute ${ATTRIBUTE}.` },
            { answer: DELETED_PROFILE, args: ['delete', ...BY_ID, '--yes'], id: 'delete', text: `Deleted profile ${PROFILE}.` },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { error, stdout } = await drive(row.args, { body: row.answer });

                expect(error).to.equal(undefined);
                expect(stdout).to.contain(row.text);
            });
        }
    });

    // hard limit: a write that can take something away is never sent without a yes
    describe('the question', () => {
        const EARLIER = 'A date earlier than the current end shortens the access, and a past date takes it away at once.';

        const rows = [
            { args: [...SET, ...BY_ID, ...DATE], id: 'access-levels set with a date', texts: [`the profile ${PROFILE}`, `access level ${LEVEL}`, 'the last day of access is 2027-01-31 (UTC)', EARLIER] },
            { args: [...SET, ...BY_USER], id: 'access-levels set with no date', texts: ['the profile with the customer user ID user+42@x', `access level ${LEVEL}`, 'lifetime', EARLIER] },
            { args: [...DELETE_ATTRIBUTE, ...BY_ID], id: 'attributes delete', texts: [`custom attribute ${ATTRIBUTE}`, `the profile ${PROFILE}`] },
            { args: ['delete', ...BY_USER], id: 'delete', texts: ['the profile with the customer user ID user+42@x', 'cannot be undone'] },
        ];

        for (const row of rows) {
            it(`${row.id}: exit 6 with no terminal, nothing sent`, async () => {
                const { error, requests } = await drive(row.args);

                expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
                expect(requests).to.deep.equal([]);

                for (const text of row.texts) {
                    expect(error?.message).to.contain(text);
                }
            });

            it(`${row.id}: exit 1 on no, nothing sent`, async () => {
                restoreStreams();
                restoreStreams = useStreams({ terminal: true, typed: 'n' });

                const { error, requests, stderr } = await drive(row.args);

                expect(error?.oclif?.exit).to.equal(1);
                expect(error?.message).to.equal('Cancelled, nothing was sent.');
                expect(requests).to.deep.equal([]);

                for (const text of [...row.texts, 'Apply? [y/N]']) {
                    expect(stderr).to.contain(text);
                }
            });
        }

        it('delete: a yes at a terminal sends the delete', async () => {
            restoreStreams();
            restoreStreams = useStreams({ terminal: true, typed: 'y' });

            const { error, requests } = await drive(['delete', ...BY_ID], { body: DELETED_PROFILE });

            expect(error).to.equal(undefined);
            expect(requests.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`DELETE ${BASE}/${PROFILE}/`]);
        });
    });

    // hard limit: a write with a wrong or unclear target is refused before any request
    describe('the input errors', () => {
        const commands = [[...SET, '--yes'], CREATE, UPDATE, [...DELETE_ATTRIBUTE, '--yes'], ['delete', '--yes']];

        const rows = [
            ...commands.flatMap(args => [
                { args, id: `${args.slice(0, 2).join(' ')}: no profile address` },
                { args: [...args, ...BY_ID, ...BY_USER], id: `${args.slice(0, 2).join(' ')}: both profile addresses` },
            ]),
            // An ID is a part of the path: `..` would reach the route of the profile itself
            { args: ['attributes', 'delete', '..', ...BY_ID, '--yes'], id: 'attributes delete: an attribute ID that is not a UUID' },
            { args: ['attributes', 'update', '..', '--name', 'a', '--value', 'b', ...BY_ID], id: 'attributes update: an attribute ID that is not a UUID' },
            { args: ['attributes', 'update', ATTRIBUTE, '--name', 'a', ...BY_ID], id: 'attributes update: no --value' },
            { args: ['access-levels', 'set', ...BY_ID, '--yes'], id: 'access-levels set: no --access-level' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { error, requests } = await drive(row.args);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(requests).to.deep.equal([]);
            });
        }
    });

    // external: a refusal of the API keeps its text and gets the exit code of its kind; a write is never sent twice
    describe('the refusals of the API', () => {
        const rows = [
            { answer: refusal(404, 'paid_access_level_does_not_exist', 'Access level not found'), args: [...SET, ...BY_ID, '--yes'], exit: exitCode.api, id: '404 of an access level', text: 'Access level not found' },
            { answer: refusal(404, 'profile_custom_attribute_does_not_exist', 'Attribute not found'), args: [...UPDATE, ...BY_ID], exit: exitCode.api, id: '404 of an attribute', text: 'Attribute not found' },
            { answer: refusal(403, 'edit_rights_required', 'Only owner and admin can delete a profile'), args: ['delete', ...BY_ID, '--yes'], exit: exitCode.auth, id: '403 of a role', text: 'Only owner and admin can delete a profile' },
            { answer: refusal(429, 'throttled', 'Too many requests'), args: [...CREATE, ...BY_ID], exit: exitCode.api, id: '429: sent once', text: 'Too many requests' },
            { answer: 'network' as const, args: [...UPDATE, ...BY_ID], exit: exitCode.network, id: 'a lost answer: sent once', text: '' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { error, requests } = await drive(row.args, row.answer);

                expect(error?.oclif?.exit).to.equal(row.exit);
                expect(error?.message).to.contain(row.text);
                expect(requests).to.have.length(1);
            });
        }
    });
});
