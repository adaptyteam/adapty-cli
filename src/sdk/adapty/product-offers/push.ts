/**
 * The push of an offer into the store: a preview that writes nothing, then the push, which creates the store offer and
 * writes its Adapty offer. The request body is the server's own shape and goes out as given: every rule on the offer,
 * its terms and its prices is the server's, and its preview answers them per region.
 */

import type { ProductOffer } from './model.js';
import type { Issue } from '../../core/errors.js';

/** The stores of the push path, as the server names them. */
export const offerPushStores = ['app_store', 'play_store'] as const;
export type OfferPushStore = (typeof offerPushStores)[number];

const isOfferPushStore = (value: unknown): value is OfferPushStore =>
    (offerPushStores as readonly unknown[]).includes(value);

/**
 * The body as the server takes it: `offer_type`, `store_offer_id`, `title`, `reference_name` (App Store), `offer_id`,
 * the terms of the store (`app_store` or `play_store`) and `rows` in the row shape of the price preview. An
 * introductory offer has no `store_offer_id` or `reference_name`.
 */
export type OfferPushRequest = Record<string, unknown>;

export type OfferPushInput = {
    body: OfferPushRequest;
    store: string;
};

export type OfferPushError = {
    error_code: string;
    message: string;
    region_code: null | string;
};

export type OfferPushPreviewRow = {
    currency: null | string;
    /** The store price; null for a free offer. */
    price: null | number;
    /** The App Store price point of the price; null on Google Play and for a free offer. */
    price_point_id: null | string;
    region_code: string;
    subscription_price: null | number;
    /** The App Store territory of the price point. */
    territory: null | string;
};

export type ExistingStoreOffer = {
    reference_name?: null | string;
    /** The territory of an existing introductory offer. */
    region_code?: null | string;
    same_terms: boolean;
    /** The Google Play state: DRAFT, ACTIVE or INACTIVE; null on the App Store. */
    state?: null | string;
    store_offer_id: string;
};

/** Nothing is written. A push of a preview with errors is refused by the server. */
export type OfferPushPreview = {
    errors: OfferPushError[];
    existing_store_offers: ExistingStoreOffer[];
    rows: OfferPushPreviewRow[];
};

export type OfferPushFailure = {
    error_code: string;
    message: string;
    /** Null when the store refused the whole offer. */
    region_code: null | string;
};

/** The App Store counts the territories of the request; Google Play counts the offer as one. */
export type OfferPushStoreResult = {
    created: number;
    failed: number;
    failures: OfferPushFailure[];
    skipped: number;
};

export type OfferPushResult = {
    /** Null when the store refused the offer: no Adapty offer is written then. */
    offer: null | ProductOffer;
    store_result: OfferPushStoreResult;
};

/** The store is a part of the path, so it is checked before it goes into one. */
export const validateOfferPush = (input: OfferPushInput): Issue[] =>
    (isOfferPushStore(input.store)
        ? []
        : [{ message: `must be one of ${offerPushStores.join(', ')}`, path: 'store' }]);
