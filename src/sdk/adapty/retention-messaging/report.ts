import { validateDayRange } from '../../core/dates.js';
import { ApiError } from '../../core/errors.js';
import { defaultShouldRetry } from '../../core/http/index.js';

import type { RetentionMode } from './model.js';
import type { Issue } from '../../core/errors.js';
import type { QueryParams, ShouldRetry } from '../../core/http/index.js';

/** The report of the messages for a period: its input, its request and its answer. */

export const retentionReportBreakdowns = ['message', 'product', 'country', 'date'] as const;
export type RetentionReportBreakdown = (typeof retentionReportBreakdowns)[number];

export type RetentionReportInput = {
    /** UTC days, both inclusive. How far back they can go is the server's rule. */
    dateFrom: string;
    dateTo: string;
    /** None: one total row. */
    groupBy?: readonly RetentionReportBreakdown[] | undefined;
    messageId?: string | undefined;
    mode: RetentionMode;
};

/**
 * A field of a breakdown that was not chosen is absent. Null in a chosen one: a message with no shows has no
 * date, product or country, and a product can have no name in Adapty.
 */
export type RetentionReportRow = {
    churned: number;
    country?: null | string;
    date?: null | string;
    /** Shows older than 24 hours, the divisor of `save_rate`. */
    matured: number;
    message_id?: string;
    message_name?: string;
    message_started_at?: null | string;
    message_status?: string;
    message_type?: string;
    pending: number;
    plan_switch_product_id?: string[];
    product_id?: null | string;
    product_name?: null | string;
    promo_offer_id?: string[];
    retained: number;
    /** In percent; null when no outcome is known yet. */
    retention_rate: null | number;
    /** In percent; null when no show is older than 24 hours. */
    save_rate: null | number;
    saved_revenue: number;
    saved_users: number;
    shown: number;
};

export type RetentionReport = {
    data: RetentionReportRow[];
    meta: {
        app_id: string;
        calculated_at: string;
        date_from: string;
        date_to: string;
        group_by: RetentionReportBreakdown[];
        message_id: null | string;
        mode: RetentionMode;
    };
};

export const validateRetentionReport = (input: RetentionReportInput): Issue[] =>
    validateDayRange(input.dateFrom, input.dateTo, { from: 'dateFrom', to: 'dateTo' });

export const toReportQuery = (input: RetentionReportInput): QueryParams => ({
    date_from: input.dateFrom,
    date_to: input.dateTo,
    group_by: input.groupBy === undefined || input.groupBy.length === 0 ? undefined : input.groupBy.join(','),
    message_id: input.messageId,
    mode: input.mode,
});

/** The rule of every read, except a 504: the server stopped a report that is too long, and a repeat is as long. */
export const shouldRetryReport: ShouldRetry = (error, attempt) =>
    (error instanceof ApiError && error.status === 504 ? false : defaultShouldRetry(error, attempt));

const isReport = (body: unknown): body is RetentionReport => {
    const { data, meta } = (body ?? {}) as { data?: unknown; meta?: null | Partial<Record<string, unknown>> };

    return Array.isArray(data) && Array.isArray(meta?.group_by)
        && typeof meta.app_id === 'string' && typeof meta.calculated_at === 'string';
};

/** A success without the rows, or without the `meta` fields that a CSV needs, is an error, never an empty report. */
export const readReport = (body: unknown): RetentionReport => {
    if (!isReport(body)) {
        throw new ApiError({
            code: 'malformed_response',
            details: body,
            message: 'The Developer API answered with a success status but not with a retention message report, '
                + 'so the answer was cut short or came from something in between. Nothing was read.',
            status: 200,
        });
    }

    return body;
};
