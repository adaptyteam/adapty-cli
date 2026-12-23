import type { QueryParams } from '../../core/http/index.js';

/** One currency of a ledger row: what it changed and the balance after it. */
export type LedgerItem = {
    amount: number;
    balance_after: number;
    currency_code: string;
    expires_at: null | string;
};

export type LedgerRow = {
    created_at: string;
    customer_placement_id: null | string;
    feature: null | string;
    is_sandbox: boolean;
    items: LedgerItem[];
    metadata: null | Record<string, string>;
    operation: null | string;
    profile_id: string;
    reference_id: null | string;
    store: null | string;
    store_transaction_id: null | string;
    transaction_id: string;
    transaction_type: string;
};

/** A cursor page: there is no page count, only where the next page starts. */
export type CursorPagination = {
    has_more: boolean;
    next_cursor: null | string;
};

export type LedgerPage = {
    data: LedgerRow[];
    meta: {
        pagination: CursorPagination;
        /** The profile list names the profile it read. */
        profile_id?: string | undefined;
        /** The query that the server applied, its time zone included. */
        query: Record<string, unknown>;
    };
};

export type ExpiringAmount = {
    amount: number;
    expires_at: string;
};

export type Balance = {
    available: number;
    balance: number;
    code: string;
    expiry: {
        expired: number;
        expiring: ExpiringAmount[];
        expiring_later: number;
        non_expiring: number;
    };
    held: number;
    name: string;
};

export type Balances = {
    data: Balance[];
    meta: { profile_id: string };
    response_created_at: string;
};

/**
 * The filters and the page of a ledger read. The server owns every value list and the period rule, so a value
 * is sent as given; a next page needs the same filters and time zone, because the cursor is bound to them.
 */
export type LedgerQuery = {
    currencyCode?: string | undefined;
    cursor?: string | undefined;
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
    feature?: string | undefined;
    operation?: string | undefined;
    pageSize?: number | undefined;
    sandbox?: boolean | undefined;
    timezone?: string | undefined;
};

export const ledgerQuery = (query: LedgerQuery): QueryParams => ({
    'filter[currency_code]': query.currencyCode,
    'filter[date_from]': query.dateFrom,
    'filter[date_to]': query.dateTo,
    'filter[feature]': query.feature,
    'filter[is_sandbox]': query.sandbox,
    'filter[operation]': query.operation,
    'page[cursor]': query.cursor,
    'page[size]': query.pageSize,
    'timezone': query.timezone,
});
