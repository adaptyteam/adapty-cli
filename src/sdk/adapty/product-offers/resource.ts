import { assertValid } from '../../core/validation.js';

import { validateCreateProductOffer } from './create.js';
import { toWriteRequest } from './model.js';
import { validateOfferPush } from './push.js';
import { mergeProductOffer, validateMergedProductOffer, validateUpdateProductOffer } from './update.js';

import type { CreateProductOfferInput } from './create.js';
import type { ProductOffer } from './model.js';
import type { PricePoints, PricePointsRequest } from './price-points.js';
import type { OfferPushInput, OfferPushPreview, OfferPushResult } from './push.js';
import type { UpdateProductOfferInput } from './update.js';
import type { Http } from '../../core/http/index.js';
import type { Paginated } from '../pagination.js';

/** The store is a part of the push path, so its rule runs before the path is built. */
const pushPath = (appId: string, productId: string, input: OfferPushInput): string => {
    assertValid(validateOfferPush(input));

    return `/apps/${appId}/products/${productId}/offers/push/${input.store}`;
};

/**
 * Offers are listed and created under a product and read and changed by their own id under the app:
 * the two path shapes the server routes. There is no delete: offers are deleted in the dashboard only.
 *
 * The validating methods are async on purpose: a broken rule arrives as a rejected promise, like a
 * network failure.
 */
export const productOffers = (http: Http) => ({
    get: (appId: string, offerId: string) => http.get<ProductOffer>(`/apps/${appId}/offers/${offerId}`),

    /** The server answers every offer of the product on one page. */
    list: (appId: string, productId: string) =>
        http.get<Paginated<ProductOffer>>(`/apps/${appId}/products/${productId}/offers`),

    create: async (appId: string, productId: string, input: CreateProductOfferInput): Promise<ProductOffer> => {
        assertValid(validateCreateProductOffer(input));

        return http.post<ProductOffer>(`/apps/${appId}/products/${productId}/offers`, toWriteRequest(input));
    },

    /** A full replace on the server, so this reads the stored offer and sends it back merged. */
    update: async (appId: string, offerId: string, input: UpdateProductOfferInput): Promise<ProductOffer> => {
        assertValid(validateUpdateProductOffer(input));

        const stored = await http.get<ProductOffer>(`/apps/${appId}/offers/${offerId}`);
        const merged = mergeProductOffer(stored, input);

        assertValid(validateMergedProductOffer(stored, input, merged));

        return http.put<ProductOffer>(`/apps/${appId}/offers/${offerId}`, toWriteRequest(merged));
    },

    /** Nothing is written: the App Store price point of each target, or of each range, for the rows of a push. */
    pricePoints: async (appId: string, productId: string, body: PricePointsRequest): Promise<PricePoints> =>
        http.post<PricePoints>(`/apps/${appId}/products/${productId}/offers/push/app_store/price-points`, body),

    /** Nothing is written: the store price and price point of each region, the store offers that exist, the errors. */
    pushPreview: async (appId: string, productId: string, input: OfferPushInput): Promise<OfferPushPreview> =>
        http.post<OfferPushPreview>(`${pushPath(appId, productId, input)}/preview`, input.body),

    /**
     * Creates the store offer and writes its Adapty offer. A store refusal is an answer, not an error: it is in
     * `store_result.failures`. Never retried, like every POST: the store write can have gone through.
     */
    push: async (appId: string, productId: string, input: OfferPushInput): Promise<OfferPushResult> =>
        http.post<OfferPushResult>(pushPath(appId, productId, input), input.body),
});

export type ProductOffersApi = ReturnType<typeof productOffers>;
