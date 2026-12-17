/**
 * What every operation of the resource shares: the currency and its mappings as the server sends them.
 * Answers pass through exactly as they arrive, in snake_case, which is what --json prints.
 */

import type { Pagination } from '../pagination.js';

/**
 * When the coins of a rule expire; no object (or null) is never. `date` is a date-time with an offset, `duration` an
 * ISO 8601 duration from the grant, `intervals` a count of the intervals of a schedule, `period_end` the end of the
 * paid period. The server owns which type each trigger allows.
 */
export type GrantExpires
    = | { type: 'date'; value: string }
        | { type: 'duration'; value: string }
        | { type: 'intervals'; value: number }
        | { type: 'period_end' };

/** The coins of a schedule rule: `amount` coins every `interval`, on the grid of the paid subscription. */
export type CreditSchedule = {
    amount: number;
    expires?: GrantExpires | null | undefined;
    /** `day`, `week` or `month`. */
    interval: string;
};

/**
 * One grant rule of a mapping. `trigger` is `purchase`, `purchase_or_renewal`, `free_period_start` or `schedule`; a
 * schedule rule keeps its amount and expiry in `credit_schedule`, the others in `amount` and `expires`. `stopped` is
 * the stop switch of a schedule rule. The value lists are the server's, so an unknown trigger passes as it is.
 */
export type GrantRule = {
    amount?: null | number | undefined;
    credit_schedule?: CreditSchedule | null | undefined;
    expires?: GrantExpires | null | undefined;
    id?: string | undefined;
    stopped?: boolean | undefined;
    trigger: string;
};

/**
 * A one-time product gives its coins on each purchase. `rules` is the whole truth; the old field is its projection,
 * null when the rules cannot be said in it. A server before the rules sends no `rules`.
 */
export type OneTimeMapping = {
    credit_per_purchase: null | number;
    product_id: string;
    product_type: 'one-time';
    rules?: GrantRule[] | undefined;
};

/**
 * A subscription gives its coins on each period; null `credit_on_trial_start` gives no coins on a trial. With
 * `rules`, the three old fields are a projection of them and each is null when the rules cannot be said in it.
 */
export type SubscriptionMapping = {
    credit_on_trial_start: null | number;
    credit_per_cycle: null | number;
    expiring: boolean | null;
    product_id: string;
    product_type: 'subscription';
    rules?: GrantRule[] | undefined;
};

export type VirtualCurrencyMapping = OneTimeMapping | SubscriptionMapping;

export type VirtualCurrency = {
    code: string;
    created_at: string;
    description: null | string;
    name: string;
    products_count: number;
    /** Milliseconds since the epoch: the `expected_updated_at` token of the next write. */
    updated_at: number;
    virtual_currency_id: string;
};

export type VirtualCurrencyDetail = VirtualCurrency & {
    mappings: VirtualCurrencyMapping[];
};

export type VirtualCurrencyList = {
    data: VirtualCurrency[];
    meta: {
        pagination: Pagination;
        /** How many more currencies the app can have. */
        remaining_count: number;
    };
};

/** The product ids of an upsert, by what the batch did to each. */
export type MappingChanges = {
    created: string[];
    unchanged: string[];
    updated: string[];
};

export type UpsertedMappings = VirtualCurrencyDetail & {
    changes: MappingChanges;
};

/**
 * One mapping item of a create or an upsert, as the caller wrote it in the file. It is sent as it is: the
 * server owns the item rules (the keys of each type, the product of the app).
 */
export type MappingItem = Record<string, unknown>;

/** The token of a write: the `updated_at` of the read that the caller made its decision on. */
export type WriteToken = {
    expectedUpdatedAt?: number | undefined;
};
