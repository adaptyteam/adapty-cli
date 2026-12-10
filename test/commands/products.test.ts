import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import {
    assertFetch,
    EMPTY_LIST_RESPONSE,
    mockFetch,
    mockFetchSteps,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

import type sinon from 'sinon';

const PRODUCT_RESPONSE = { id: TEST_RESOURCE_ID, title: 'Monthly', vendor_products: {} };

const binding = (productId: string, basePlanId: null | string = null) => ({
    base_plan_id: basePlanId,
    id: `v-${productId}`,
    product_id: productId,
    store_status: null,
});

describe('products', () => {
    let fetchStub: sinon.SinonStub;

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    const sentBody = (callIndex: number): unknown =>
        JSON.parse((fetchStub.getCall(callIndex).args[1] as { body: string }).body);

    const methods = (): string[] => fetchStub.getCalls().map(call => (call.args[1] as { method: string }).method);

    it('list calls GET /apps/{app}/products', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`products list --app ${TEST_APP_ID}`);
        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/products/`, stub: fetchStub });
    });

    it('get calls GET /apps/{app}/products/{id}', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{ ...PRODUCT_RESPONSE, access_level_id: 'al', period: 'monthly' }]);
        await runCommand(`products get ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);
        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/`, stub: fetchStub });
    });

    const CREATE = `products create --app ${TEST_APP_ID} --title Monthly --access-level-id ${TEST_RESOURCE_ID}`;

    it('create with no store binding sends the title, period, access level and USD price only', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PRODUCT_RESPONSE]);
        await runCommand(`${CREATE} --period monthly --price-usd 9.99`);

        assertFetch({ callIndex: 0, method: 'POST', path: `/apps/${TEST_APP_ID}/products/`, stub: fetchStub });

        const sent: unknown = JSON.parse((fetchStub.firstCall.args[1] as { body: string }).body);

        expect(sent).to.deep.equal({ access_level_id: TEST_RESOURCE_ID, period: 'monthly', price_usd: 9.99, title: 'Monthly' });
    });

    it('create sends the iOS product id', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PRODUCT_RESPONSE]);
        await runCommand(`${CREATE} --period monthly --ios-product-id com.example.monthly`);

        assertFetch({
            body: { access_level_id: TEST_RESOURCE_ID, ios_product_id: 'com.example.monthly', period: 'monthly', title: 'Monthly' },
            callIndex: 0,
            method: 'POST',
            path: `/apps/${TEST_APP_ID}/products/`,
            stub: fetchStub,
        });
    });

    it('create maps Stripe and Paddle bindings to the POST body', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PRODUCT_RESPONSE]);
        await runCommand(`${CREATE} --period monthly --stripe-product-id prod_x --stripe-price-id price_x --paddle-product-id pro_x --paddle-price-id pri_x`);

        assertFetch({
            body: { paddle_price_id: 'pri_x', paddle_product_id: 'pro_x', stripe_price_id: 'price_x', stripe_product_id: 'prod_x' },
            callIndex: 0,
            method: 'POST',
            path: `/apps/${TEST_APP_ID}/products/`,
            stub: fetchStub,
        });
    });

    const badCreates = [
        { flags: '--period monthly --stripe-product-id prod_x', name: 'a Stripe product without its price' },
        { flags: '--period monthly --stripe-price-id price_x', name: 'a Stripe price without its product' },
        { flags: '--period monthly --paddle-product-id pro_x', name: 'a Paddle product without its price' },
        { flags: '--period monthly --paddle-price-id pri_x', name: 'a Paddle price without its product' },
        { flags: '--period monthly --android-product-id premium', name: 'an Android subscription without a base plan' },
        { flags: '--period monthly --price-usd abc', name: 'a price that is not a number' },
        { flags: '--period yearly', name: 'an unknown period' },
    ];

    for (const { flags, name } of badCreates) {
        it(`create with ${name} exits 2 and sends nothing`, async () => {
            process.env.ADAPTY_TOKEN = 'test-token';
            fetchStub = mockFetch([PRODUCT_RESPONSE]);
            const { error } = await runCommand(`${CREATE} ${flags}`);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(fetchStub.callCount).to.equal(0);
        });
    }

    it('create --json prints the product', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PRODUCT_RESPONSE]);
        const { stdout } = await runCommand(`${CREATE} --period lifetime --android-product-id premium --json`);

        expect(JSON.parse(stdout)).to.deep.equal(PRODUCT_RESPONSE);
    });

    it('update reads the product, then PUTs it whole with the title changed and no store field', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        const storedWithStores = { ...PRODUCT_RESPONSE, access_level_id: 'al', vendor_products: { app_store: binding('a1'), play_store: binding('P', 'B1') } };
        fetchStub = mockFetch([storedWithStores, { ...storedWithStores, title: 'Yearly' }]);
        const { error } = await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --title Yearly`);

        expect(error).to.equal(undefined);
        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/`, stub: fetchStub });
        assertFetch({ callIndex: 1, method: 'PUT', path: `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/`, stub: fetchStub });
        expect(sentBody(1)).to.deep.equal({ access_level_id: 'al', title: 'Yearly' });
    });

    it('update --price-usd sends the price with the stored title and access level', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{ ...PRODUCT_RESPONSE, access_level_id: 'al' }, PRODUCT_RESPONSE]);
        await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --price-usd 9.99`);

        assertFetch({
            body: { access_level_id: 'al', price_usd: 9.99, title: 'Monthly' },
            callIndex: 1,
            method: 'PUT',
            path: `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/`,
            stub: fetchStub,
        });
    });

    it('update --price-usd prints the product when the server applied the price', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{ ...PRODUCT_RESPONSE, access_level_id: 'al', price_usd: null }, { ...PRODUCT_RESPONSE, price_usd: 9.99 }]);
        const { error, stdout } = await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --price-usd 9.99`);

        expect(error).to.equal(undefined);
        expect(stdout).to.contain('Product updated!');
    });

    it('update --price-usd exits 4 when the product keeps its earlier price', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{ ...PRODUCT_RESPONSE, access_level_id: 'al', price_usd: 4.99 }, { ...PRODUCT_RESPONSE, price_usd: 4.99 }]);
        const { error, stdout } = await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --title Yearly --price-usd 9.99`);

        expect(error?.oclif?.exit).to.equal(exitCode.api);
        expect(error).to.have.property('code', 'price_usd_not_applied');
        expect(error?.message).to.contain('already has a USD price of 4.99');
        expect(error?.message).to.contain('The title was saved.');
        expect(stdout).not.to.contain('Product updated!');
    });

    it('update --price-usd --json prints the error with its code when the price was not applied', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        process.exitCode = undefined;
        fetchStub = mockFetch([{ ...PRODUCT_RESPONSE, access_level_id: 'al', price_usd: 4.99 }, { ...PRODUCT_RESPONSE, price_usd: 4.99 }]);
        const { stdout } = await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --price-usd 9.99 --json`);
        const exit = process.exitCode;
        process.exitCode = undefined;

        expect(exit).to.equal(exitCode.api);

        expect(JSON.parse(stdout)).to.deep.include({
            error: {
                code: 'price_usd_not_applied',
                message: 'The product already has a USD price of 4.99: --price-usd was not applied. Nothing else was asked for.',
                saved: false,
            },
        });
    });

    it('get rejects a product id that is not a uuid, before any request', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([{}]);
        const { error } = await runCommand(`products get not-a-uuid --app ${TEST_APP_ID}`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('Invalid product ID format');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('update with nothing to change exits 2 and sends nothing', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([PRODUCT_RESPONSE]);
        const { error } = await runCommand(`products update ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('get prints the USD price and the status of each store product', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        fetchStub = mockFetch([{
            ...PRODUCT_RESPONSE,
            price_usd: 9.99,
            vendor_products: { app_store: { base_plan_id: null, id: 'v1', product_id: 'p1', store_status: 'in_review' } },
        }]);

        const { stdout } = await runCommand(`products get ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);

        expect(stdout).to.contain('Price Usd: 9.99');
        expect(stdout).to.contain('Store Status: in_review');
    });

    describe('update with store IDs', () => {
        const UPDATE = ['products', 'update', TEST_RESOURCE_ID, '--app', TEST_APP_ID];
        const STORED = { ...PRODUCT_RESPONSE, access_level_id: 'al', period: 'monthly', price_usd: null };

        beforeEach(() => {
            process.env.ADAPTY_TOKEN = 'test-token';
        });

        // Admission `external`: a refusal of the typed input exits 2 and sends no request at all.
        const noRequest = [
            { args: ['--stripe-product-id', 'prod_x'], message: '--stripe-price-id: required with --stripe-product-id', name: 'half a Stripe pair' },
            { args: ['--ios-product-id=  '], message: '--ios-product-id: must not be empty', name: 'a blank store ID' },
            { args: [], message: 'nothing to update: pass a title, an access level, a USD price or a store ID', name: 'nothing to update' },
            { args: ['--amazon-product-id', 'x'], message: 'Nonexistent flag: --amazon-product-id', name: 'a flag of another store' },
        ];

        for (const { args, message, name } of noRequest) {
            it(`exits 2 with no request for ${name}`, async () => {
                fetchStub = mockFetch([STORED]);
                const { error } = await runCommand([...UPDATE, ...args]);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(error?.message).to.contain(message);
                expect(fetchStub.callCount).to.equal(0);
            });
        }

        // Admission `external`: the checks that need the stored binding or period read it, then exit 2 with no PUT.
        const afterRead = [
            {
                args: ['--android-base-plan-id', 'B2'],
                message: '--android-base-plan-id: needs --android-product-id: the product has no Google Play product ID',
                name: 'a base plan alone on a product with no Google Play binding',
                stored: { ...STORED, vendor_products: { app_store: binding('a1') } },
            },
            {
                args: ['--android-product-id', 'P2'],
                message: '--android-base-plan-id: required with --android-product-id for a subscription',
                name: 'a Google Play ID with no base plan on a subscription',
                stored: { ...STORED, vendor_products: { play_store: binding('P', 'B1') } },
            },
        ];

        for (const { args, message, name, stored } of afterRead) {
            it(`reads the product, then exits 2 with no PUT for ${name}`, async () => {
                fetchStub = mockFetch([stored]);
                const { error } = await runCommand([...UPDATE, ...args]);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(error?.message).to.contain(message);
                expect(methods()).to.deep.equal(['GET']);
            });
        }

        // Admission `external`: each store flag reaches the server under its field and is found in the answer field
        // of its store; a price ID comes back as the `base_plan_id` of its store.
        const stores = [
            {
                answer: { app_store: binding('a2') },
                args: ['--ios-product-id', 'a2'],
                name: 'the App Store',
                sent: { ios_product_id: 'a2' },
                stored: STORED,
            },
            {
                answer: { play_store: binding('P2', 'B2') },
                args: ['--android-product-id', 'P2', '--android-base-plan-id', 'B2'],
                name: 'Google Play with a base plan',
                sent: { android_base_plan_id: 'B2', android_product_id: 'P2' },
                stored: STORED,
            },
            {
                answer: { play_store: binding('P2') },
                args: ['--android-product-id', 'P2'],
                name: 'Google Play with no base plan on a lifetime product',
                sent: { android_product_id: 'P2' },
                stored: { ...STORED, period: 'lifetime' },
            },
            {
                answer: { play_store: binding('P', 'B2') },
                args: ['--android-base-plan-id', 'B2'],
                name: 'a Google Play base plan alone, with the stored Google Play ID',
                sent: { android_base_plan_id: 'B2', android_product_id: 'P' },
                stored: { ...STORED, vendor_products: { play_store: binding('P', 'B1') } },
            },
            {
                answer: { stripe: binding('prod_x', 'price_x') },
                args: ['--stripe-product-id', 'prod_x', '--stripe-price-id', 'price_x'],
                name: 'Stripe',
                sent: { stripe_price_id: 'price_x', stripe_product_id: 'prod_x' },
                stored: STORED,
            },
            {
                answer: { paddle: binding('pro_x', 'pri_x') },
                args: ['--paddle-product-id', 'pro_x', '--paddle-price-id', 'pri_x'],
                name: 'Paddle',
                sent: { paddle_price_id: 'pri_x', paddle_product_id: 'pro_x' },
                stored: STORED,
            },
        ];

        for (const { answer, args, name, sent, stored } of stores) {
            it(`sends and finds the IDs of ${name}`, async () => {
                const saved = { ...stored, vendor_products: { ...stored.vendor_products, ...answer } };
                fetchStub = mockFetch([stored, saved]);
                const { error, stdout } = await runCommand([...UPDATE, ...args]);

                expect(error).to.equal(undefined);
                expect(methods()).to.deep.equal(['GET', 'PUT']);
                expect(sentBody(1)).to.deep.equal({ access_level_id: 'al', title: 'Monthly', ...sent });
                expect(stdout).to.contain('Product updated!');
            });

            it(`prints the answer with the IDs of ${name} under --json`, async () => {
                const saved = { ...stored, vendor_products: { ...stored.vendor_products, ...answer } };
                fetchStub = mockFetch([stored, saved]);
                const { stdout } = await runCommand([...UPDATE, ...args, '--json']);

                expect(JSON.parse(stdout)).to.deep.equal(saved);
            });
        }

        // Admission `external`: a change of a stored store ID asks nothing, also with no terminal and no --yes.
        it('changes a stored App Store ID with no question', async () => {
            const stored = { ...STORED, vendor_products: { app_store: binding('a1') } };
            fetchStub = mockFetch([stored, { ...stored, vendor_products: { app_store: binding('a2') } }]);
            const { error, stdout } = await runCommand([...UPDATE, '--ios-product-id', 'a2']);

            expect(error).to.equal(undefined);
            expect(methods()).to.deep.equal(['GET', 'PUT']);
            expect(sentBody(1)).to.deep.include({ ios_product_id: 'a2' });
            expect(stdout).to.contain('Product updated!');
        });

        // Admission `real defect` guard: a backend that does not take store fields ignores them and answers 200, so
        // without this check the CLI would say "Product updated!" for IDs that were never saved.
        const OLD_ANSWER = { ...STORED, vendor_products: { play_store: binding('P', 'B1') } };
        const IGNORED = 'The server did not save the store IDs of: play_store. Its Developer API may not take store IDs in a product update yet.';

        it('exits 4 store_ids_not_applied when the answer keeps the old store IDs', async () => {
            fetchStub = mockFetch([OLD_ANSWER, OLD_ANSWER]);
            const { error, stdout } = await runCommand([...UPDATE, '--android-product-id', 'P2', '--android-base-plan-id', 'B2']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error).to.have.property('code', 'store_ids_not_applied');
            expect(error?.message).to.equal(IGNORED);
            expect(stdout).not.to.contain('Product updated!');
        });

        it('prints store_ids_not_applied under --json with exit 4', async () => {
            process.exitCode = undefined;
            fetchStub = mockFetch([OLD_ANSWER, OLD_ANSWER]);
            const { stdout } = await runCommand([...UPDATE, '--android-product-id', 'P2', '--android-base-plan-id', 'B2', '--json']);
            const exit = process.exitCode;
            process.exitCode = undefined;

            expect(exit).to.equal(exitCode.api);
            expect(JSON.parse(stdout)).to.deep.include({ error: { code: 'store_ids_not_applied', message: IGNORED, saved: true } });
        });

        // Admission `external`: the price report keeps its exit 4 and its JSON when store IDs come with the price.
        const PRICE_KEPT = { ...STORED, price_usd: 4.99, vendor_products: { app_store: binding('a1') } };
        const PRICE_KEPT_ANSWER = { ...PRICE_KEPT, vendor_products: { app_store: binding('a2') } };
        const PRICE_MESSAGE = 'The product already has a USD price of 4.99: --price-usd was not applied. The store IDs were saved.';

        it('exits 4 price_usd_not_applied and counts the saved store IDs', async () => {
            fetchStub = mockFetch([PRICE_KEPT, PRICE_KEPT_ANSWER]);
            const { error } = await runCommand([...UPDATE, '--price-usd', '9.99', '--ios-product-id', 'a2']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error).to.have.property('code', 'price_usd_not_applied');
            expect(error?.message).to.equal(PRICE_MESSAGE);
        });

        it('prints price_usd_not_applied under --json with the same keys when store IDs are saved', async () => {
            process.exitCode = undefined;
            fetchStub = mockFetch([PRICE_KEPT, PRICE_KEPT_ANSWER]);
            const { stdout } = await runCommand([...UPDATE, '--price-usd', '9.99', '--ios-product-id', 'a2', '--title', 'Yearly', '--json']);
            const exit = process.exitCode;
            process.exitCode = undefined;

            expect(exit).to.equal(exitCode.api);

            expect(JSON.parse(stdout)).to.deep.equal({
                error: {
                    code: 'price_usd_not_applied',
                    message: 'The product already has a USD price of 4.99: --price-usd was not applied. The title and store IDs were saved.',
                    saved: true,
                },
            });
        });

        // Admission `external`: a refusal of the server reaches the user as `<field>: <message>` with exit 4.
        const refusals = [
            {
                body: {
                    error_code: 'duplicate_vendor_product_store_id',
                    errors: { base_plan_id: ['This store product p2 already belongs to another Adapty product'] },
                },
                text: 'base_plan_id: This store product p2 already belongs to another Adapty product',
            },
            {
                body: {
                    error_code: 'play_fallback_product_change',
                    errors: { android_product_id: ['Change this Google Play product in the Adapty dashboard'] },
                },
                text: 'android_product_id: Change this Google Play product in the Adapty dashboard',
            },
        ];

        for (const { body, text } of refusals) {
            it(`prints the ${body.error_code} refusal with its field and exits 4`, async () => {
                fetchStub = mockFetchSteps([{ body: STORED }, { body, status: 400 }]);
                const { error } = await runCommand([...UPDATE, '--android-product-id', 'p2', '--android-base-plan-id', 'b2']);

                expect(error?.oclif?.exit).to.equal(exitCode.api);
                expect(error?.message).to.contain(text);
            });
        }
    });
});
