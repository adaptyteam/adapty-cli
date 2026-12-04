import { expect } from 'chai';

import { createAdapty } from '../../../../src/sdk/adapty/index.js';
import { ValidationError } from '../../../../src/sdk/core/errors.js';
import { createScriptedFetch } from '../../../../src/sdk/core/testing.js';
import { rejection } from '../../../helpers/rejection.js';

type Script = Parameters<typeof createScriptedFetch>[0];

const BASE = 'https://api.example.com/v1';

const setup = (script: Script) => {
    const scripted = createScriptedFetch(script);
    const adapty = createAdapty({ baseUrl: BASE, fetch: scripted.fetch, token: 't' });

    return { calls: scripted.calls, offers: adapty.productOffers };
};

const BODY = { offer_type: 'promotional', rows: [{ app_store_price: 4.99, region_code: 'US' }], store_offer_id: 'spring', title: 'Spring' };

// Admission `external`: the path and the body the server gets, and that a bad store sends nothing.
describe('adapty.productOffers push', () => {
    for (const { name, path, run } of [
        { name: 'pushPreview', path: '/apps/a1/products/p1/offers/push/play_store/preview/', run: 'pushPreview' },
        { name: 'push', path: '/apps/a1/products/p1/offers/push/play_store/', run: 'push' },
    ] as const) {
        it(`${name} posts the body as given to the push path of the store`, async () => {
            const answer = { errors: [], existing_store_offers: [], rows: [] };
            const { calls, offers } = setup([{ body: answer }]);

            const result = await offers[run]('a1', 'p1', { body: BODY, store: 'play_store' });

            expect(calls[0]?.method).to.equal('POST');
            expect(calls[0]?.url).to.equal(`${BASE}${path}`);
            expect(JSON.parse(calls[0]?.body ?? '')).to.deep.equal(BODY);
            expect(result).to.deep.equal(answer);
        });
    }

    it('push is sent once: a 503 is not repeated, because the store write can have gone through', async () => {
        const { calls, offers } = setup([{ body: { detail: 'down' }, status: 503 }, { body: {} }]);

        await rejection(offers.push('a1', 'p1', { body: BODY, store: 'app_store' }));

        expect(calls).to.have.length(1);
    });

    for (const store of ['google_play', '../prices', '']) {
        it(`refuses the store "${store}" before any request`, async () => {
            const { calls, offers } = setup([{ body: {} }]);

            const error = await rejection(offers.pushPreview('a1', 'p1', { body: BODY, store }));

            expect(error, store).to.be.instanceOf(ValidationError);
            expect((error as ValidationError).issues).to.deep.equal([{ message: 'must be one of app_store, play_store', path: 'store' }]);
            expect(calls, store).to.have.length(0);
        });
    }
});
