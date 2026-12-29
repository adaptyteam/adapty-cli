import { expect } from 'chai';

import { createAdapty } from '../../../src/sdk/adapty/index.js';
import { ValidationError } from '../../../src/sdk/core/errors.js';
import { createFakeClock, createScriptedFetch } from '../../../src/sdk/core/testing.js';
import { rejection } from '../../helpers/rejection.js';

type Script = Parameters<typeof createScriptedFetch>[0];

const BASE = 'https://api.example.com/v1';

const setup = (script: Script) => {
    const scripted = createScriptedFetch(script);
    const adapty = createAdapty({ baseUrl: BASE, clock: createFakeClock(), fetch: scripted.fetch, token: 't' });

    return { calls: scripted.calls, stores: adapty.stores };
};

const CATALOG = {
    data: [{
        in_sandbox: true,
        intro: null,
        linked_in_other_app: false,
        price: { amount: '9.99', currency: 'USD' },
        price_id: 'premium_monthly',
        product_title: 'Premium access',
        product_type: 'funnelfox_billing',
        store_product_id: 'premium',
        vendor_product_id: null,
    }],
    meta: { pagination: { count: 1, page: 1, pages: 1 } },
};

describe('adapty.stores', () => {
    it('reads the catalog of a store for a period, and answers it as the server sent it', async () => {
        const { calls, stores } = setup([{ body: CATALOG }]);

        const catalog = await stores.catalog('a1', 'funnelfox-billing', 'monthly');

        expect(`${calls[0]?.method} ${calls[0]?.url}`).to.equal(`GET ${BASE}/apps/a1/store-catalog/funnelfox-billing/?product_period=monthly`);
        expect(catalog).to.deep.equal(CATALOG);
    });

    it('retries the catalog read after a 502, as every read', async () => {
        const { calls, stores } = setup([
            { body: { error_code: 'funnelfox_billing_unavailable', errors: {}, status_code: 502 }, status: 502 },
            { body: CATALOG },
        ]);

        await stores.catalog('a1', 'app_store', 'lifetime');

        expect(calls).to.have.lengthOf(2);
    });

    it('writes both checkout settings in one PUT, sent once, a null URL as null', async () => {
        const { calls, stores } = setup([{ body: {}, status: 502 }]);

        await rejection(stores.funnelfoxBilling.setCheckoutSettings('a1', { appReturnUrl: null, template: 'tiles' }));

        expect(calls.map(call => `${call.method} ${call.url}`)).to.deep.equal([`PUT ${BASE}/apps/a1/stores/funnelfox-billing/checkout-settings/`]);
        expect(JSON.parse(calls[0]?.body ?? '')).to.deep.equal({ app_return_url: null, template: 'tiles' });
    });

    it('refuses an empty app return URL before any request', async () => {
        const { calls, stores } = setup([]);

        const error = await rejection(stores.funnelfoxBilling.setCheckoutSettings('a1', { appReturnUrl: ' ', template: 'express' }));

        expect(error).to.be.instanceOf(ValidationError);
        expect(calls).to.have.lengthOf(0);
    });
});
