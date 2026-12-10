import { expect } from 'chai';

import { createAdapty } from '../../../../src/sdk/adapty/index.js';
import { toUpdateRequest, unsavedStores, validateStoreChange, validateUpdateProduct } from '../../../../src/sdk/adapty/products/update.js';
import { ValidationError } from '../../../../src/sdk/core/errors.js';
import { createScriptedFetch } from '../../../../src/sdk/core/testing.js';
import { rejection } from '../../../helpers/rejection.js';

import type { Product, UpdateProductInput, VendorProduct } from '../../../../src/sdk/adapty/products/index.js';

const BASE = 'https://api.example.com/v1';

const binding = (productId: string, basePlanId: null | string = null): VendorProduct => ({
    base_plan_id: basePlanId,
    id: `v-${productId}`,
    product_id: productId,
    store_status: null,
});

const stored = (overrides: Partial<Product> = {}): Product => ({
    access_level_id: 'al1',
    id: 'p1',
    offers_count: 0,
    period: 'monthly',
    price_usd: null,
    title: 'Monthly',
    vendor_products: {},
    ...overrides,
});

const WITH_PLAY = stored({ vendor_products: { app_store: binding('a1'), play_store: binding('P', 'B1') } });

const storeFlags = [
    'iosProductId',
    'androidProductId',
    'androidBasePlanId',
    'stripeProductId',
    'stripePriceId',
    'paddleProductId',
    'paddlePriceId',
] as const;

/** The other half of a Stripe or Paddle pair: a blank half is still given, so only the blank value is wrong. */
const pairPartner = (field: string): UpdateProductInput => {
    const partners: Record<string, UpdateProductInput> = {
        paddlePriceId: { paddleProductId: 'pro_x' },
        paddleProductId: { paddlePriceId: 'pri_x' },
        stripePriceId: { stripeProductId: 'prod_x' },
        stripeProductId: { stripePriceId: 'price_x' },
    };

    return partners[field] ?? {};
};

// Admission `external`: a CLI user sees each refusal on the flag they typed, before any request is sent.
describe('validateUpdateProduct: store fields', () => {
    const rows: { input: UpdateProductInput; name: string; paths: (string | undefined)[] }[] = [
        { input: { stripeProductId: 'prod_x' }, name: 'a Stripe product with no price', paths: ['stripePriceId'] },
        { input: { stripePriceId: 'price_x' }, name: 'a Stripe price with no product', paths: ['stripeProductId'] },
        { input: { paddleProductId: 'pro_x' }, name: 'a Paddle product with no price', paths: ['paddlePriceId'] },
        { input: { paddlePriceId: 'pri_x' }, name: 'a Paddle price with no product', paths: ['paddleProductId'] },
        ...storeFlags.flatMap(field => [
            { input: { ...pairPartner(field), [field]: '' }, name: `an empty ${field}`, paths: [field] },
            { input: { ...pairPartner(field), [field]: '  ' }, name: `a blank ${field}`, paths: [field] },
        ]),
        { input: {}, name: 'nothing at all', paths: [undefined] },
    ];

    for (const { input, name, paths } of rows) {
        it(`refuses ${name} on its own field`, () => {
            expect(validateUpdateProduct(input).map(issue => issue.path)).to.deep.equal(paths);
        });
    }

    it('names the store IDs in "nothing to update"', () => {
        expect(validateUpdateProduct({})).to.deep.equal([
            { message: 'nothing to update: pass a title, an access level, a USD price or a store ID' },
        ]);
    });

    it('takes a store field alone as something to update', () => {
        expect(validateUpdateProduct({ iosProductId: 'a2' })).to.deep.equal([]);
    });
});

// Admission `external`: the Play binding is one entry on the server, so the body decides which base plan it keeps.
describe('validateStoreChange and toUpdateRequest: the Google Play binding', () => {
    const rows: {
        body?: Record<string, unknown>;
        input: UpdateProductInput;
        issue?: { message: string; path: string };
        name: string;
        product: Product;
    }[] = [
        {
            body: { access_level_id: 'al1', android_base_plan_id: 'B2', android_product_id: 'P', title: 'Monthly' },
            input: { androidBasePlanId: 'B2' },
            name: 'a base plan alone goes with the stored Play product ID',
            product: WITH_PLAY,
        },
        {
            input: { androidBasePlanId: 'B2' },
            issue: { message: 'needs {androidProductId}: the product has no Google Play product ID', path: 'androidBasePlanId' },
            name: 'a base plan alone on a product with no Play binding',
            product: stored({ vendor_products: { app_store: binding('a1') } }),
        },
        {
            input: { androidProductId: 'P2' },
            issue: { message: 'required with {androidProductId} for a subscription', path: 'androidBasePlanId' },
            name: 'a Play product ID with no base plan on a subscription',
            product: WITH_PLAY,
        },
        {
            input: { androidProductId: 'P2' },
            issue: { message: 'required with {androidProductId} for a subscription', path: 'androidBasePlanId' },
            name: 'a Play product ID with no base plan on a subscription with no Play binding',
            product: stored({ vendor_products: { app_store: binding('a1') } }),
        },
        {
            body: { access_level_id: 'al1', android_product_id: 'P2', title: 'Forever' },
            input: { androidProductId: 'P2' },
            name: 'a Play product ID with no base plan on a lifetime product',
            product: stored({ period: 'lifetime', title: 'Forever', vendor_products: { play_store: binding('P') } }),
        },
        // The server also stores one-time periods that the create does not offer: they have no base plan
        ...(['consumable', 'nonsubscriptions', 'uncategorised'] as const).map(period => ({
            body: { access_level_id: 'al1', android_product_id: 'coins_100', title: 'Monthly' },
            input: { androidProductId: 'coins_100' },
            name: `a Play product ID with no base plan on a ${period} product`,
            product: stored({ period, vendor_products: { app_store: binding('a1') } }),
        })),
        {
            input: { androidProductId: 'P2' },
            issue: { message: 'required with {androidProductId} for a subscription', path: 'androidBasePlanId' },
            name: 'a Play product ID with no base plan on an uncategorised product whose Play binding has a base plan',
            product: stored({ period: 'uncategorised', vendor_products: { play_store: binding('P', 'B1') } }),
        },
        {
            body: { access_level_id: 'al1', android_base_plan_id: 'B2', android_product_id: 'P2', title: 'Monthly' },
            input: { androidBasePlanId: 'B2', androidProductId: 'P2' },
            name: 'a Play product ID with its base plan on a product with no Play binding',
            product: stored(),
        },
    ];

    for (const { body, input, issue, name, product } of rows) {
        it(name, () => {
            const issues = validateStoreChange(product, input);

            if (issue === undefined) {
                expect(issues).to.deep.equal([]);
                expect(toUpdateRequest(product, input)).to.deep.equal(body);
            } else {
                expect(issues.map(({ message, path }) => ({ message, path }))).to.deep.equal([issue]);
            }
        });
    }
});

// Admission `external`: an absent store field keeps the stored binding, so an update sends only the given ones.
describe('toUpdateRequest: store fields', () => {
    it('sends no store field when none is given', () => {
        expect(toUpdateRequest(WITH_PLAY, { title: 'Yearly' })).to.deep.equal({ access_level_id: 'al1', title: 'Yearly' });
    });

    it('sends each given store field under its server name', () => {
        const input = {
            androidBasePlanId: 'b',
            androidProductId: 'p',
            iosProductId: 'i',
            paddlePriceId: 'pp',
            paddleProductId: 'pd',
            stripePriceId: 'sp',
            stripeProductId: 'sd',
        };

        expect(toUpdateRequest(stored(), input)).to.deep.equal({
            access_level_id: 'al1',
            android_base_plan_id: 'b',
            android_product_id: 'p',
            ios_product_id: 'i',
            paddle_price_id: 'pp',
            paddle_product_id: 'pd',
            stripe_price_id: 'sp',
            stripe_product_id: 'sd',
            title: 'Monthly',
        });
    });
});

// Admission `external`: a server that does not know the store fields answers 200; only the answer tells.
describe('unsavedStores', () => {
    type Row = { answer: Record<string, VendorProduct>; input: UpdateProductInput; name: string; unsaved: string[] };

    const rows: Row[] = [
        { answer: { app_store: binding('a2') }, input: { iosProductId: 'a2' }, name: 'the App Store ID saved', unsaved: [] },
        { answer: { app_store: binding('a1') }, input: { iosProductId: 'a2' }, name: 'the old App Store ID', unsaved: ['app_store'] },
        { answer: {}, input: { iosProductId: 'a2' }, name: 'no App Store binding', unsaved: ['app_store'] },
        {
            answer: { play_store: binding('P2', 'B2') },
            input: { androidBasePlanId: 'B2', androidProductId: 'P2' },
            name: 'the Play pair saved',
            unsaved: [],
        },
        {
            answer: { play_store: binding('P2', 'B1') },
            input: { androidBasePlanId: 'B2', androidProductId: 'P2' },
            name: 'the old base plan',
            unsaved: ['play_store'],
        },
        { answer: { play_store: binding('P2') }, input: { androidProductId: 'P2' }, name: 'a Play ID with no base plan saved', unsaved: [] },
        {
            answer: { play_store: binding('P2', 'B1') },
            input: { androidProductId: 'P2' },
            name: 'a Play ID sent with no base plan, answered with one',
            unsaved: ['play_store'],
        },
        { answer: { play_store: binding('P', 'B2') }, input: { androidBasePlanId: 'B2' }, name: 'a base plan alone saved', unsaved: [] },
        {
            answer: { stripe: binding('sd', 'sp') },
            input: { stripePriceId: 'sp', stripeProductId: 'sd' },
            name: 'the Stripe price in base_plan_id',
            unsaved: [],
        },
        {
            answer: { paddle: binding('pd', 'pp') },
            input: { paddlePriceId: 'pp', paddleProductId: 'pd' },
            name: 'the Paddle price in base_plan_id',
            unsaved: [],
        },
        {
            answer: { app_store: binding('a1'), play_store: binding('P', 'B1') },
            input: { androidBasePlanId: 'B2', androidProductId: 'P2', iosProductId: 'a2', title: 'T' },
            name: 'two stores ignored',
            unsaved: ['app_store', 'play_store'],
        },
        { answer: { app_store: binding('a1') }, input: { title: 'T' }, name: 'no store field given', unsaved: [] },
        // The server strips the spaces around a store ID before it saves it
        {
            answer: { app_store: binding('a2'), play_store: binding('P2', 'B2') },
            input: { androidBasePlanId: 'B2 ', androidProductId: ' P2', iosProductId: ' a2 ' },
            name: 'store IDs saved without their spaces',
            unsaved: [],
        },
    ];

    for (const { answer, input, name, unsaved } of rows) {
        it(`gives ${JSON.stringify(unsaved)} for ${name}`, () => {
            expect(unsavedStores(input, stored({ vendor_products: answer }))).to.deep.equal(unsaved);
        });
    }
});

// Admission `external`: the stored-data checks run between the read and the write, so a refusal writes nothing.
describe('adapty.products update: store checks after the read', () => {
    it('reads the product and refuses a base plan with no Play product before the PUT', async () => {
        const scripted = createScriptedFetch([{ body: stored() }]);
        const adapty = createAdapty({ baseUrl: BASE, fetch: scripted.fetch, token: 't' });

        expect(await rejection(adapty.products.update('a1', 'p1', { androidBasePlanId: 'B2' }))).to.be.instanceOf(ValidationError);
        expect(scripted.calls.map(call => call.method)).to.deep.equal(['GET']);
    });
});
