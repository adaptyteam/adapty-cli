import { toGroupingRequest, toQueryRequest, validateComparableQuery } from './query.js';

import type { AnalyticsData, AnalyticsMeta, AnalyticsResponse, AnalyticsSegment, PeriodUnit } from './model.js';
import type { ComparableQueryInput, GroupingInput, GroupingRequest, QueryRequest } from './query.js';
import type { Issue } from '../../core/errors.js';

/** A conversion id as the catalog lists it; the backend knows which ids exist and never maps one id to another pair. */
export type ConversionId = string;

/**
 * The conversions whose `value` counts only the X rows whose period has ended: `value_to_finished` of `value_from`,
 * with the unfinished rows apart. They are the renewal conversions (`paid-2period` to `4period-5period`) and
 * `trial-paid`. Every other conversion is `value_to` of `value_from`.
 */
export const finishedRateConversions: ReadonlySet<ConversionId> = new Set([
    '2period-3period',
    '3period-4period',
    '4period-5period',
    'paid-2period',
    'trial-paid',
]);

export type ConversionInput = ComparableQueryInput & GroupingInput & {
    conversionId: ConversionId;
};

type ConversionRequest = GroupingRequest & QueryRequest & {
    conversion_id: ConversionId;
};

/**
 * `value` is the conversion in percent: `value_to` of `value_from`. For the renewal conversions (`paid-2period` to
 * `4period-5period`) and `trial-paid` it is `value_to_finished` of `value_from`: `value_from` counts the X rows whose
 * period has ended, `value_to_finished` those of them that converted. `value_to` counts the conversions over all X
 * rows, finished or not, also over the `value_from_unfinished` rows that have not ended yet, so it can be more than
 * `value_to_finished`. For every other conversion `value_to_finished` equals `value_to`. An older backend gives no
 * `value_to_finished`: its `value` is `value_to` of `value_from`.
 */
export type ConversionPoint = {
    has_unfinished: boolean;
    value: number;
    value_from: number;
    value_from_unfinished: number;
    value_to: number;
    value_to_finished?: number;
    x: string;
};

/**
 * `value` is the conversion in percent, made as for a point from the counts of the segment itself: for the renewal
 * conversions and `trial-paid` it is `value_to_finished` of `value_from`. A segment has no `value_from_unfinished`:
 * its unfinished count is the sum of `value_from_unfinished` over its points. `value_from`, `value_to` and
 * `value_to_finished` are 0, not null, in a compared period with no rows (an older backend can still give null).
 */
export type ConversionSegment = AnalyticsSegment & {
    value: number;
    value_from: null | number;
    value_to: null | number;
    value_to_finished?: null | number;
    values: ConversionPoint[];
};

/**
 * `value` is the conversion of the whole answer, made as for a segment from its own counts: for the renewal
 * conversions and `trial-paid` it is `value_to_finished` of `value_from`.
 */
export type ConversionData = AnalyticsData<ConversionSegment> & {
    /**
     * The counts of the compared period itself; 0, not null, when the compared period has no rows (an older backend
     * can still give null). Its `value` is made as `data.value`, from its own `value_to_finished` and `value_from`.
     */
    compare: null | {
        segments: ConversionSegment[];
        value: number;
        value_from: null | number;
        value_to: null | number;
        value_to_finished?: null | number;
    };
    value: number;
    value_from: number;
    value_to: number;
    value_to_finished?: number;
};

export type ConversionMeta = AnalyticsMeta<{
    conversion_id: ConversionId;
    period_unit: PeriodUnit;
    segmentation: null | string;
}> & {
    /** A window with data, given when the asked window has none. */
    recommended_period: null | {
        date_from: string;
        date_to: string;
        period_unit: string;
    };
};

export type ConversionResponse = AnalyticsResponse<ConversionData, ConversionMeta>;

export const validateConversion = (input: ConversionInput): Issue[] => validateComparableQuery(input);

export const toConversionRequest = (input: ConversionInput): ConversionRequest => ({
    conversion_id: input.conversionId,
    ...toQueryRequest(input),
    ...toGroupingRequest(input),
});
