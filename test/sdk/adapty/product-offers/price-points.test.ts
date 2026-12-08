import { expect } from 'chai';

import { createAdapty } from '../../../../src/sdk/adapty/index.js';
import { createScriptedFetch } from '../../../../src/sdk/core/testing.js';
import { rejection } from '../../../helpers/rejection.js';

type Script = Parameters<typeof createScriptedFetch>[0];

const BASE = 'https://api.example.com/v1';

const setup = (script: Script) => {
    const scripted = createScriptedFetch(script);
    const adapty = createAdapty({ baseUrl: BASE, fetch: scripted.fetch, token: 't' });

    return { calls: scripted.calls, offers: adapty.productOffers };
};

// Admission `external`: the path and the body the server gets.
describe('adapty.productOffers pricePoints', () => {
    it('posts the body as given to the App Store price point path of the product', async () => {
        const body = { relative_price: 0.5, rows: [{ region_code: 'DE' }], unknown: true };
        const answer = { errors: [], regions: [], rows: [] };
        const { calls, offers } = setup([{ body: answer }]);

        const result = await offers.pricePoints('a1', 'p1', body);

        expect(calls[0]?.method).to.equal('POST');
        expect(calls[0]?.url).to.equal(`${BASE}/apps/a1/products/p1/offers/push/app_store/price-points/`);
        expect(JSON.parse(calls[0]?.body ?? '')).to.deep.equal(body);
        expect(result).to.deep.equal(answer);
    });

    it('a 424 of the read is the error of the call, sent once', async () => {
        const { calls, offers } = setup([
            { body: { error_code: 'app_store_read_error', errors: {} }, status: 424 },
            { body: {} },
        ]);

        await rejection(offers.pricePoints('a1', 'p1', { relative_price: 0.5 }));

        expect(calls).to.have.length(1);
    });
});
