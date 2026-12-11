import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import sinon from 'sinon';

import { exitCode } from '../../src/cli/errors.js';
import {
    assertFetch,
    EMPTY_LIST_RESPONSE,
    mockFetch,
    mockFetchFailure,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';
import { refusalFailures, removalFailures, restoreFailures } from '../helpers/removal.js';

const PAYWALL_RESPONSE = { id: TEST_RESOURCE_ID, title: 'Default Paywall' };

/** The `data` of the paywall archive refusal as the server sends it: the uses as the dashboard gets them. */
const PAYWALL_IN_USE_DATA = {
    ab_tests: [{
        ab_test_id: '7d76edc1-b45e-46ab-b710-587561d878ad',
        audience: null,
        audience_priority: null,
        created_at: null,
        goal: 'Revenue',
        parent_id: null,
        paywalls_group_id: null,
        placement: {
            created_at: '2026-01-01T00:00:00Z',
            developer_id: 'main',
            has_deprecated_paywall_builder_configs: false,
            is_active: true,
            is_deleted: false,
            is_tracking_purchases: true,
            placement_id: 'f252fcb2-9c6a-49b0-817d-c4501584b92b',
            purchase_container: null,
            purchase_group: null,
            title: 'Main',
            type: null,
            updated_at: '2026-01-01T00:00:00Z',
        },
        result_state: null,
        started_at: null,
        state: 'live',
        stopped_at: null,
        title: 'Price test',
        type: 'regular',
        updated_at: null,
    }],
    placements: [{
        audiences: [],
        placement: {
            created_at: '2026-01-01T00:00:00Z',
            developer_id: 'main',
            has_deprecated_paywall_builder_configs: false,
            is_active: true,
            is_deleted: false,
            is_tracking_purchases: true,
            placement_id: '856181fb-16e2-4b46-bd5c-ff02476f547b',
            purchase_container: null,
            purchase_group: null,
            title: 'Main',
            type: null,
            updated_at: '2026-01-01T00:00:00Z',
        },
        state: 'live',
    }],
};

const PRODUCT_ID = '770e8400-e29b-41d4-a716-446655440002';
const OFFER_ID = '880e8400-e29b-41d4-a716-446655440003';

const PRODUCTS = [
    {
        billing_plan_id: null,
        fallback_offer_id: null,
        flow_product_id: null,
        offer_id: OFFER_ID,
        product_id: PRODUCT_ID,
    },
];

const DEPRECATION_WARNING = 'The --product-id flag is deprecated: it sets products with no offer and no billing plan. '
    + 'Use --products with a JSON list of {product_id, offer_id, fallback_offer_id, billing_plan_id, flow_product_id}.';

// oclif wraps a warning at the terminal width and starts each line with a marker: `›`, and `»` on Windows,
// where the lines also end in \r\n. Without the markers and with one space between words, it reads as written.
const unwrap = (text: string): string => text.replaceAll(/[›»]/g, '').replaceAll(/\s+/g, ' ');

const REMOTE_CONFIGS = [{ data: '{"cta":"Buy"}', locale: 'en' }, { data: '{"cta":"Acheter"}', locale: 'fr' }];

// The body of `paywalls get --json`: the file that `update --file` sends back
const FULL_PAYWALL = {
    builder_screenshot_id: 7,
    id: TEST_RESOURCE_ID,
    products: PRODUCTS,
    remote_configs: REMOTE_CONFIGS,
    screenshot_id: null,
    title: 'Default Paywall',
    use_paywall_builder_v4: true,
    web_purchase_url: 'https://example.com/buy',
};

const APP_ID_HINT = 'Invalid app ID format. Run `adapty apps list` to find your app ID.';

describe('paywalls', () => {
    let fetchStub: sinon.SinonStub;

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    it('list calls GET /apps/{app}/paywalls', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`paywalls list --app ${TEST_APP_ID}`);
        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/paywalls/`, stub: fetchStub });
    });

    it('get calls GET /apps/{app}/paywalls/{id} and prints the products as a list of objects', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([FULL_PAYWALL]);

        const { stdout } = await runCommand(`paywalls get ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);

        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`, stub: fetchStub });
        expect(stdout).to.contain(`Products:\n  - Offer ID: ${OFFER_ID}\n    Product ID: ${PRODUCT_ID}\n`);
    });

    it('list prints the products of each paywall', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        fetchStub = mockFetch([{
            ...EMPTY_LIST_RESPONSE,
            data: [{ id: TEST_RESOURCE_ID, products: PRODUCTS, title: 'Default Paywall' }],
        }]);

        const { stdout } = await runCommand(`paywalls list --app ${TEST_APP_ID}`);

        expect(stdout).to.contain(`Products:\n  - Offer ID: ${OFFER_ID}\n    Product ID: ${PRODUCT_ID}\n`);
    });

    // external: the --kind filter that a person or an agent sends, and the kind they read on each row
    describe('list --kind', () => {
        const queryOf = (index: number): URLSearchParams =>
            new URL(fetchStub.getCall(index).args[0] as string).searchParams;

        it('sends filter[kind] only when --kind is given, and shows the kind of each paywall', async () => {
            process.env.ADAPTY_TOKEN = 'test-token';

            fetchStub = mockFetch([{
                ...EMPTY_LIST_RESPONSE,
                data: [{ id: TEST_RESOURCE_ID, kind: 'legacy_builder', products: PRODUCTS, title: 'Old Paywall' }],
            }]);

            const { stdout } = await runCommand(`paywalls list --app ${TEST_APP_ID} --kind legacy_builder`);

            expect(queryOf(0).get('filter[kind]'), 'the filter the server gets').to.equal('legacy_builder');
            expect(stdout, 'the human view').to.contain('Kind: legacy_builder');

            const json = await runCommand(`paywalls list --app ${TEST_APP_ID} --json`);

            expect((JSON.parse(json.stdout) as { data: { kind: string }[] }).data.map(item => item.kind)).to.deep.equal(['legacy_builder']);
            expect(queryOf(1).has('filter[kind]'), 'no filter without --kind').to.equal(false);
        });

        it('sends a kind it cannot judge, and the server answer is the error', async () => {
            process.env.ADAPTY_TOKEN = 'test-token';

            fetchStub = mockFetchFailure(
                {
                    error_code: 'validation_error',
                    errors: { 'filter[kind]': ['Allowed values: custom, legacy_builder'] },
                    status_code: 400,
                },
                { status: 400 },
            );

            const { error } = await runCommand(`paywalls list --app ${TEST_APP_ID} --kind wrong`);

            expect(queryOf(0).get('filter[kind]'), 'the CLI sends the value as it is').to.equal('wrong');
            expect(error?.message).to.contain('Allowed values: custom, legacy_builder');
        });
    });

    it('create sends the --products list as it is', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PAYWALL_RESPONSE]);

        await runCommand([
            'paywalls',
            'create',
            '--app',
            TEST_APP_ID,
            '--title',
            'T',
            '--products',
            JSON.stringify(PRODUCTS),
        ]);

        assertFetch({
            body: { products: PRODUCTS, title: 'T' },
            callIndex: 0,
            method: 'POST',
            path: `/apps/${TEST_APP_ID}/paywalls/`,
            stub: fetchStub,
        });
    });

    it('create turns each --product-id into a product with no offer, and warns', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PAYWALL_RESPONSE]);

        const { stderr } = await runCommand(
            `paywalls create --app ${TEST_APP_ID} --title T --product-id ${PRODUCT_ID} --product-id ${TEST_RESOURCE_ID}`,
        );

        assertFetch({
            body: { products: [{ product_id: PRODUCT_ID }, { product_id: TEST_RESOURCE_ID }], title: 'T' },
            callIndex: 0,
            method: 'POST',
            path: `/apps/${TEST_APP_ID}/paywalls/`,
            stub: fetchStub,
        });

        expect(unwrap(stderr)).to.contain(DEPRECATION_WARNING);
    });

    it('create and update warn about --product-id on stderr under --json too, with clean JSON on stdout', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([FULL_PAYWALL]);

        const create = await runCommand(
            `paywalls create --app ${TEST_APP_ID} --title T --product-id ${PRODUCT_ID} --json`,
        );

        const update = await runCommand([
            'paywalls',
            'update',
            TEST_RESOURCE_ID,
            '--app',
            TEST_APP_ID,
            '--title',
            'T',
            '--product-id',
            PRODUCT_ID,
            '--remote-configs',
            '[]',
            '--use-paywall-builder-v4',
            '--screenshot-id',
            'null',
            '--builder-screenshot-id',
            'null',
            '--web-purchase-url',
            'null',
            '--json',
        ]);

        expect(create.stderr).to.equal(`Warning: ${DEPRECATION_WARNING}\n`);
        expect(update.stderr).to.equal(`Warning: ${DEPRECATION_WARNING}\n`);
        expect(JSON.parse(create.stdout)).to.deep.equal(FULL_PAYWALL);
        expect(JSON.parse(update.stdout)).to.deep.equal(FULL_PAYWALL);
    });

    it('create refuses --product-id together with --products, before any request', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PAYWALL_RESPONSE]);

        const result = await runCommand(
            `paywalls create --app ${TEST_APP_ID} --title T --product-id ${PRODUCT_ID} --products []`,
        );

        expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(result.error?.message).to.contain('--products=[] cannot also be provided when using --product-id');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('create without --products and --product-id exits 2 and sends no request', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PAYWALL_RESPONSE]);

        const result = await runCommand(`paywalls create --app ${TEST_APP_ID} --title T`);

        expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(result.error?.message).to.equal('Missing flags: --products, or the deprecated --product-id. Give one of the two.');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('create sends the new fields it is given, with null as a literal', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([FULL_PAYWALL]);

        await runCommand([
            'paywalls',
            'create',
            '--app',
            TEST_APP_ID,
            '--title',
            'T',
            '--products',
            JSON.stringify(PRODUCTS),
            '--remote-configs',
            JSON.stringify(REMOTE_CONFIGS),
            '--use-paywall-builder-v4',
            '--screenshot-id',
            '12',
            '--web-purchase-url',
            'null',
        ]);

        assertFetch({
            body: {
                products: PRODUCTS,
                remote_configs: REMOTE_CONFIGS,
                screenshot_id: 12,
                title: 'T',
                use_paywall_builder_v4: true,
                web_purchase_url: null,
            },
            callIndex: 0,
            method: 'POST',
            path: `/apps/${TEST_APP_ID}/paywalls/`,
            stub: fetchStub,
        });
    });

    describe('update', () => {
        let dir: string;

        beforeEach(async () => {
            process.env.ADAPTY_TOKEN = 'test-token';
            fetchStub = mockFetch([FULL_PAYWALL]);
            dir = await mkdtemp(join(tmpdir(), 'paywall-update-'));
        });

        it('--file sends the body of `get --json` as it is', async () => {
            const file = join(dir, 'p.json');

            await writeFile(file, JSON.stringify({ ...FULL_PAYWALL, title: 'New' }));
            await runCommand(`paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file ${file}`);

            assertFetch({
                body: { ...FULL_PAYWALL, title: 'New' },
                callIndex: 0,
                method: 'PUT',
                path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
                stub: fetchStub,
            });
        });

        it('sends every field from its flag, null as a literal and the builder flag off with --no-', async () => {
            await runCommand([
                'paywalls',
                'update',
                TEST_RESOURCE_ID,
                '--app',
                TEST_APP_ID,
                '--title',
                'T',
                '--products',
                JSON.stringify(PRODUCTS),
                '--remote-configs',
                '[]',
                '--no-use-paywall-builder-v4',
                '--screenshot-id',
                'null',
                '--builder-screenshot-id',
                '7',
                '--web-purchase-url',
                'null',
            ]);

            assertFetch({
                body: {
                    builder_screenshot_id: 7,
                    products: PRODUCTS,
                    remote_configs: [],
                    screenshot_id: null,
                    title: 'T',
                    use_paywall_builder_v4: false,
                    web_purchase_url: null,
                },
                callIndex: 0,
                method: 'PUT',
                path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
                stub: fetchStub,
            });
        });

        it('names --products first among the missing flags when only the title is given', async () => {
            const result = await runCommand(`paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --title T`);

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain('Missing flags: --products, --remote-configs, ');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('takes the products from --product-id: one product with no offer each, and a warning', async () => {
            const { stderr } = await runCommand([
                'paywalls',
                'update',
                TEST_RESOURCE_ID,
                '--app',
                TEST_APP_ID,
                '--title',
                'T',
                '--product-id',
                PRODUCT_ID,
                '--remote-configs',
                '[]',
                '--use-paywall-builder-v4',
                '--screenshot-id',
                'null',
                '--builder-screenshot-id',
                'null',
                '--web-purchase-url',
                'null',
            ]);

            assertFetch({
                body: {
                    builder_screenshot_id: null,
                    products: [{ product_id: PRODUCT_ID }],
                    remote_configs: [],
                    screenshot_id: null,
                    title: 'T',
                    use_paywall_builder_v4: true,
                    web_purchase_url: null,
                },
                callIndex: 0,
                method: 'PUT',
                path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
                stub: fetchStub,
            });

            expect(unwrap(stderr)).to.contain(DEPRECATION_WARNING);
        });

        it('refuses --product-id together with --products, before any request', async () => {
            const result = await runCommand(
                `paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --product-id ${PRODUCT_ID} --products []`,
            );

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain('--products=[] cannot also be provided when using --product-id');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses --file together with --product-id, before any request', async () => {
            const file = join(dir, 'p.json');

            await writeFile(file, JSON.stringify(FULL_PAYWALL));

            const result = await runCommand(
                `paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file ${file} --product-id ${PRODUCT_ID}`,
            );

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain(`--product-id=${PRODUCT_ID} cannot also be provided when using --file`);
            expect(fetchStub.callCount).to.equal(0);
        });

        it('lists every missing flag in one exit-2 error and sends no request', async () => {
            const result = await runCommand(
                `paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --title T --products ${JSON.stringify(PRODUCTS)}`,
            );

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);

            expect(result.error?.message).to.equal(
                'Missing flags: --remote-configs, --use-paywall-builder-v4 or --no-use-paywall-builder-v4, '
                + '--screenshot-id, --builder-screenshot-id, --web-purchase-url. '
                + 'Give every field (null is valid for --screenshot-id, --builder-screenshot-id and --web-purchase-url), '
                + 'or send the whole body with --file PATH|-.',
            );

            expect(fetchStub.callCount).to.equal(0);
        });

        it('--file - reads the body from stdin', async () => {
            const stdin = sinon.stub(process, 'stdin').value(Readable.from([Buffer.from(JSON.stringify(FULL_PAYWALL))]));

            try {
                await runCommand(`paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file -`);
            } finally {
                stdin.restore();
            }

            assertFetch({
                body: FULL_PAYWALL,
                callIndex: 0,
                method: 'PUT',
                path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
                stub: fetchStub,
            });
        });

        it('refuses a --file that is not valid JSON, before any request', async () => {
            const file = join(dir, 'p.json');

            await writeFile(file, '{');

            const result = await runCommand(`paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file ${file}`);

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain(`Invalid ${file} JSON:`);
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses a --screenshot-id that is neither an integer nor null, before any request', async () => {
            const result = await runCommand(
                `paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --screenshot-id abc`,
            );

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain('Expected an image ID (an integer) or null.');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses a --remote-configs that is not valid JSON, before any request', async () => {
            const result = await runCommand([
                'paywalls',
                'update',
                TEST_RESOURCE_ID,
                '--app',
                TEST_APP_ID,
                '--remote-configs',
                '[{',
            ]);

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain('Invalid --remote-configs JSON:');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses --file together with a field flag, before any request', async () => {
            const file = join(dir, 'p.json');

            await writeFile(file, JSON.stringify(FULL_PAYWALL));

            const result = await runCommand(
                `paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file ${file} --title x`,
            );

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.contain('--title');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses a --file that is not a JSON object, before any request', async () => {
            const file = join(dir, 'p.json');

            await writeFile(file, '[1]');

            const result = await runCommand(`paywalls update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --file ${file}`);

            expect(result.error?.oclif?.exit).to.equal(exitCode.usage);
            expect(result.error?.message).to.equal(`${file} must hold a JSON object.`);
            expect(fetchStub.callCount).to.equal(0);
        });
    });

    it('placements calls GET /apps/{app}/paywalls/{id}/placements', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{ data: [] }]);
        await runCommand(`paywalls placements ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);

        assertFetch({
            callIndex: 0,
            method: 'GET',
            path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/placements/`,
            stub: fetchStub,
        });
    });

    it('rejects an --app that is not a uuid with exit 2 before any request, under --json too', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        const human = await runCommand('paywalls list --app not-a-uuid');

        // oclif keeps an exit code an earlier command left behind, so start from none
        process.exitCode = undefined;

        const json = await runCommand('paywalls list --app not-a-uuid --json');
        const exit = process.exitCode;

        process.exitCode = 0;

        expect(human.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(human.error?.message).to.contain(APP_ID_HINT);
        expect(exit).to.equal(exitCode.usage);

        // A legacy command extends oclif's Command, which serializes the error object itself:
        // CliError.toJSON makes that the same clean shape a migrated command prints
        expect(JSON.parse(json.stdout)).to.deep.equal({ error: { message: APP_ID_HINT } });

        expect(fetchStub.callCount).to.equal(0);
    });

    it('paywalls archive asks first: --yes, --json with no --yes, and "n" at a terminal', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        expect(await removalFailures({
            answer: { deleted: true, id: TEST_RESOURCE_ID },
            command: ['paywalls', 'archive'],
            done: `Archived paywall ${TEST_RESOURCE_ID}.`,
            effect: 'Bring it back with `adapty paywalls restore`.',
            path: `/apps/${TEST_APP_ID}/paywalls/${TEST_RESOURCE_ID}/`,
        })).to.deep.equal([]);
    });

    it('restore sends one POST with no --yes, in --json and in text mode, and prints the object', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        expect(await restoreFailures('paywalls', { id: TEST_RESOURCE_ID, title: 'Spring sale' }, 'Restored paywall "Spring sale".'))
            .to.deep.equal([]);
    });

    // text mode prints the server message only; --json has the uses in `data` as the server sent them.
    it('an archive refusal of a paywall in use keeps its message, and its data under --json', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        expect(await refusalFailures({
            args: ['paywalls', 'archive', TEST_RESOURCE_ID, '--app', TEST_APP_ID, '--yes'],
            body: {
                data: PAYWALL_IN_USE_DATA,
                error_code: 'validation_error',
                errors: { non_field_errors: ['Paywall can not be removed while it is in use.'] },
                status_code: 400,
            },
            exit: exitCode.api,
            id: 'paywall in use',
            text: 'Paywall can not be removed while it is in use.',
        })).to.deep.equal([]);
    });
});
