/**
 * The App Store price points of the subscription of a product, read for the prices of an offer push. An App Store offer
 * takes only an exact price point of each territory: the read gives, per region, the highest price point at or below a
 * target price, or every price point of a range, and its rows go into the push body as they are. The request body is
 * the server's own shape and goes out as given: every rule on it is the server's.
 */

import type { OfferPushError } from './push.js';

/**
 * The body as the server takes it: `rows` (one per region: `region_code`, optional `app_store_currency`, and
 * `app_store_price`, the target, or `min_price` and `max_price`), `relative_price` (the target is the subscription
 * price times it; no rows then means every territory of the subscription) and `billing_plan_type` (`monthly` or null).
 */
export type PricePointsRequest = Record<string, unknown>;

/** A row of the push body: the price point of the target of one region. */
export type PricePointRow = {
    app_store_currency: null | string;
    app_store_price: null | number;
    region_code: string;
};

export type PricePointRegion = {
    currency: null | string;
    /** The lowest price point above the target; null for a range. */
    next_price: null | number;
    /** The highest price point at or below the target; null for a range or below the lowest price point. */
    price: null | number;
    /** Every price point of a range, lowest first; empty for a target. */
    prices: number[];
    region_code: string;
    /** The current subscription price of the billing plan. */
    subscription_price: number;
    /** Null for a range. */
    target_price: null | number;
    /** The App Store territory. */
    territory: string;
};

/** Nothing is written. A region with an error has no row. */
export type PricePoints = {
    errors: OfferPushError[];
    regions: PricePointRegion[];
    rows: PricePointRow[];
};
