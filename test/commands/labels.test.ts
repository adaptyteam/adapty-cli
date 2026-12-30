import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { mockFetch, mockFetchFailure, requestOf, restoreFetch, TEST_APP_ID, TEST_RESOURCE_ID } from '../helpers/mock-fetch.js';

import type sinon from 'sinon';

const FLOW = { id: TEST_RESOURCE_ID, label: 'spring.promo', name: 'Onboarding', status: 'draft', updated_at: '2026-12-01T10:00:00Z' };
const PAYWALL = { id: TEST_RESOURCE_ID, kind: 'custom', label: 'spring.promo', products: [], title: 'Default Paywall' };
const PAGE = { pagination: { count: 1, page: 1, pages: 1 } };

const PRODUCTS = '[{"product_id":"770e8400-e29b-41d4-a716-446655440002"}]';

const FULL_PAYWALL_FLAGS = [
    '--title', 'T', '--products', PRODUCTS, '--remote-configs', '[]', '--no-use-paywall-builder-v4',
    '--screenshot-id', 'null', '--builder-screenshot-id', 'null', '--web-purchase-url', 'null',
];

// runCommand joins an array with spaces and splits it again: a value with a space keeps its quotes
const run = (args: string[]): ReturnType<typeof runCommand> =>
    runCommand(args.map(arg => (arg.includes(' ') ? `"${arg}"` : arg)).join(' '));

type Sent = {
    body: Record<string, unknown> | undefined;
    method: string | undefined;
    path: string;
    query: URLSearchParams;
};

const sent = (stub: sinon.SinonStub, index = 0): Sent => {
    const request = requestOf(stub, index);
    const url = new URL(request.url);

    return {
        body: request.body === undefined ? undefined : JSON.parse(request.body) as Record<string, unknown>,
        method: request.method,
        path: url.pathname.replace('/api/v1/developer', ''),
        query: url.searchParams,
    };
};

// external: the --label flags that a person or an agent types on the flow and paywall commands, the request that
// the server gets, and the label that they read back
describe('labels of flows and paywalls', () => {
    let fetchStub: sinon.SinonStub | undefined;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        if (fetchStub) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }

        delete process.env.ADAPTY_TOKEN;
    });

    describe('list --label sends filter[label] and shows the label of each row', () => {
        const cases = [
            { answer: FLOW, command: 'flows list', path: `/apps/${TEST_APP_ID}/flows/` },
            { answer: PAYWALL, command: 'paywalls list', path: `/apps/${TEST_APP_ID}/paywalls/` },
        ];

        for (const { answer, command, path } of cases) {
            it(command, async () => {
                fetchStub = mockFetch([{ data: [answer], meta: PAGE }]);

                const human = await runCommand(`${command} --app ${TEST_APP_ID} --label Spring.Promo`);

                expect(sent(fetchStub).path).to.equal(path);
                expect(sent(fetchStub).query.get('filter[label]'), 'the filter as typed: the server matches any case').to.equal('Spring.Promo');
                expect(human.stdout, 'the human view').to.contain('Label: spring.promo');
                expect(human.stderr, 'no warning from a server with labels').to.equal('');

                const json = await runCommand(`${command} --app ${TEST_APP_ID} --json`);

                expect((JSON.parse(json.stdout) as { data: { label: string }[] }).data[0]?.label).to.equal('spring.promo');
                expect(sent(fetchStub, 1).query.has('filter[label]'), 'no filter without --label').to.equal(false);
            });
        }
    });

    describe('get and --json show the label key, null too', () => {
        const cases = [
            { answer: { ...FLOW, label: null }, command: `flows get ${TEST_RESOURCE_ID}` },
            { answer: { ...PAYWALL, label: null }, command: `paywalls get ${TEST_RESOURCE_ID}` },
        ];

        for (const { answer, command } of cases) {
            it(command, async () => {
                fetchStub = mockFetch([answer]);

                const { stdout } = await runCommand(`${command} --app ${TEST_APP_ID} --json`);

                expect(JSON.parse(stdout)).to.have.property('label', null);
            });
        }
    });

    describe('create and update send the label in the body; null removes it', () => {
        const cases = [
            {
                args: ['flows', 'create', '--app', TEST_APP_ID, '--name', 'Onboarding', '--label', 'ab-test_v2'],
                expected: { body: { label: 'ab-test_v2', name: 'Onboarding' }, method: 'POST', path: `/apps/${TEST_APP_ID}/flows/` },
            },
            {
                args: ['flows', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--name', 'Onboarding v2', '--label', 'null'],
                expected: {
                    body: { label: null, name: 'Onboarding v2' },
                    method: 'PUT',
                    path: `/apps/${TEST_APP_ID}/flows/${TEST_RESOURCE_ID}/`,
                },
            },
            {
                args: ['paywalls', 'create', '--app', TEST_APP_ID, '--title', 'T', '--products', PRODUCTS, '--label', 'promo'],
                expected: {
                    body: { label: 'promo', products: JSON.parse(PRODUCTS) as unknown, title: 'T' },
                    method: 'POST',
                    path: `/apps/${TEST_APP_ID}/paywalls/`,
                },
            },
            {
                args: ['paywalls', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID, ...FULL_PAYWALL_FLAGS, '--label', 'null'],
                expected: {
                    body: {
                        builder_screenshot_id: null,
                        label: null,
                        products: JSON.parse(PRODUCTS) as unknown,
                        remote_configs: [],
                        screenshot_id: null,
                        title: 'T',
                        use_paywall_builder_v4: false,
                        web_purchase_url: null,
                    },
                    method: 'PUT',
                    path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
                },
            },
        ];

        for (const { args, expected } of cases) {
            it(args.slice(0, 2).join(' ') + ' ' + args.slice(-2).join(' '), async () => {
                fetchStub = mockFetch([args[0] === 'flows' ? FLOW : PAYWALL]);

                const result = await run(args);

                expect(result.error).to.equal(undefined);

                const { body, method, path } = sent(fetchStub);

                expect({ body, method, path }).to.deep.equal(expected);
            });
        }
    });

    describe('an update with only --label writes the label route and nothing else', () => {
        const cases = [
            { answer: FLOW, kind: 'flows', path: `/apps/${TEST_APP_ID}/flows/${TEST_RESOURCE_ID}/label/` },
            { answer: PAYWALL, kind: 'paywalls', path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/label/` },
        ];

        for (const { answer, kind, path } of cases) {
            for (const [value, label] of [['Promo', 'Promo'], ['null', null]] as const) {
                it(`${kind} update --label ${value}`, async () => {
                    fetchStub = mockFetch([answer]);

                    const result = await run([kind, 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--label', value]);

                    expect(result.error).to.equal(undefined);
                    expect(fetchStub.callCount).to.equal(1);

                    const { body, method, path: sentPath } = sent(fetchStub);

                    expect({ body, method, path: sentPath }).to.deep.equal({ body: { label }, method: 'PUT', path });
                });
            }
        }
    });

    it('flows update --name alone sends no label key, so the stored label stays', async () => {
        fetchStub = mockFetch([FLOW]);

        await run(['flows', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--name', 'Onboarding v2']);

        expect(sent(fetchStub).body).to.deep.equal({ name: 'Onboarding v2' });
    });

    it('flows update with neither --name nor --label exits 2 and sends nothing', async () => {
        fetchStub = mockFetch([FLOW]);

        const result = await run(['flows', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID]);

        expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(result.error?.message).to.contain('Give --name, --label, or both.');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('paywalls update with --label and only some fields names the missing flags and the label-only form', async () => {
        fetchStub = mockFetch([PAYWALL]);

        const result = await run(['paywalls', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--title', 'T', '--label', 'promo']);

        expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(result.error?.message).to.contain('Missing flags: --products');
        expect(result.error?.message).to.contain('To change only the label, give --label and no other field flag.');
        expect(fetchStub.callCount).to.equal(0);
    });

    describe('a write sends a bad label as given and shows the server refusal', () => {
        const REFUSAL = 'A label has only Latin letters, digits, ".", "-" and "_"';

        const commands = [
            ['flows', 'create', '--app', TEST_APP_ID, '--name', 'N'],
            ['flows', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID],
            ['paywalls', 'create', '--app', TEST_APP_ID, '--title', 'T', '--products', PRODUCTS],
            ['paywalls', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID],
        ];

        for (const command of commands) {
            it(`${command.slice(0, 2).join(' ')} --label "ab test"`, async () => {
                fetchStub = mockFetchFailure(
                    { error_code: 'validation_error', errors: { label: [REFUSAL] }, status_code: 400 },
                    { status: 400 },
                );

                const result = await run([...command, '--label', 'ab test']);

                expect(fetchStub.callCount).to.equal(1);
                expect(sent(fetchStub).body?.label, 'the label as typed').to.equal('ab test');
                expect(result.error?.message).to.contain(REFUSAL);
                // these commands throw the API error as it came, with no exit code of its own: oclif exits 1 for it
                expect(result.error?.oclif?.exit ?? 1, 'the exit of an API error').to.equal(1);
            });
        }
    });

    describe('a list sends a bad label as given and finds nothing', () => {
        for (const command of ['flows list', 'paywalls list']) {
            it(`${command} --label "ab test"`, async () => {
                // the server does not check the format of filter[label]: no item has such a label, so the list is empty
                fetchStub = mockFetch([{ data: [], meta: { pagination: { count: 0, page: 1, pages: 1 } } }]);

                const result = await run([...command.split(' '), '--app', TEST_APP_ID, '--label', 'ab test', '--json']);

                expect(fetchStub.callCount).to.equal(1);
                expect(sent(fetchStub).query.get('filter[label]'), 'the label as typed').to.equal('ab test');
                expect(result.error).to.equal(undefined);
                expect((JSON.parse(result.stdout) as { data: unknown[] }).data).to.deep.equal([]);
            });
        }
    });

    describe('list --label= exits 2 before any request', () => {
        for (const command of ['flows list', 'paywalls list']) {
            it(command, async () => {
                fetchStub = mockFetch([{ data: [FLOW], meta: PAGE }]);

                // runCommand drops an empty argument, so `--label=` stands for the `--label ""` of a shell
                const result = await runCommand([...command.split(' '), '--app', TEST_APP_ID, '--label=']);

                expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
                expect(result.error?.message).to.contain('--label needs a label.');
                expect(fetchStub.callCount).to.equal(0);
            });
        }
    });
});
