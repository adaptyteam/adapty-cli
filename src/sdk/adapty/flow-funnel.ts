import type { AnalyticsFilter } from './analytics/query.js';
import type { CatalogQuestion } from './flow-answers.js';

/**
 * The screen funnel of a flow: the input of a `get`, its request body, and the answer as the
 * server sends it. `flows.ts` keeps the paths; the time zone header comes from `metrics.ts`, as
 * the funnel and the metrics routes read it the same way.
 *
 * The answer passes through exactly as it arrives, in snake_case — it is the dashboard's Funnel
 * tab, so what `--json` prints is what the tab reads. A rate is a percent with 2 decimals and
 * `null` where it does not apply; `null` is never 0.
 */

/**
 * One question to filter by: its `fact_key`, as the answers catalog gives it (never built by hand), and the
 * answers to keep: option ids, `true` / `false` for a toggle, a number as text (`34`, `12.5`).
 */
export type AnswerFilter = {
    factKey: string;
    values: readonly string[];
};

/**
 * What the users of a group bought, as the answers report counts it (also on each segment of a split funnel):
 * `trials` new trials, `purchases` initial purchases net of refunds, `revenue` their gross revenue in USD, all of
 * the version; `trial_profiles` / `purchasers` the users with at least one; the conversions are those over
 * `profiles` in percent. A rate and the ARPU are null when `profiles` is 0.
 */
export type FlowOutcome = {
    arpu: null | number;
    profiles: number;
    purchase_conversion: null | number;
    purchasers: number;
    purchases: number;
    revenue: number;
    trial_conversion: null | number;
    trial_profiles: number;
    trials: number;
};

/**
 * What a `get` takes. The server owns the values (`date_type`, the filter keys and values), so none
 * is checked here. There is no `based_on`, no granularity and no compared period: the funnel has
 * neither.
 */
export type FlowFunnelInput = {
    /**
     * Keep the users whose latest answer to each of these questions is one of its values: AND across questions,
     * OR within one. A question given twice keeps all its values. Without any, the body has no `fact_filters`.
     */
    answers?: readonly AnswerFilter[] | undefined;
    /** First day of the period, inclusive. */
    dateFrom: string;
    /** Last day of the period, inclusive. */
    dateTo: string;
    dateType: string;
    /** Key (as `dimension`) and values, as `values` lists them; a key given twice keeps all values. */
    filters?: readonly AnalyticsFilter[] | undefined;
    /** Without one, the server reads the published version. */
    flowVersionId?: string | undefined;
    /**
     * The `fact_key` of a choice or toggle question: the funnel once more for each of its answers. Without
     * one, the body has no `group_by_fact` and the answer no segments.
     */
    splitByAnswer?: string | undefined;
    /** IANA name, sent as `Adapty-Tz`. */
    timezone?: string | undefined;
};

/** One `fact_filters` entry as the server reads it. */
export type FactFilterRequest = {
    fact_key: string;
    values: string[];
};

type FlowFunnelRequest = {
    date_type: string;
    fact_filters?: FactFilterRequest[];
    filters: Record<string, string[]>;
    flow_version_id?: string;
    group_by_fact?: string;
};

/**
 * The answer filters in the order the user gave the questions, one entry per question: a question given twice
 * keeps every value once, as `--filter` does with a key, because the server refuses a repeated `fact_key`.
 * Entry `i` is what a refusal under `fact_filters.<i>.fact_key` names.
 */
export const toFactFilters = (answers: readonly AnswerFilter[] | undefined): FactFilterRequest[] => {
    const byKey = new Map<string, string[]>();

    for (const { factKey, values } of answers ?? []) {
        const kept = byKey.get(factKey) ?? [];

        byKey.set(factKey, [...new Set([...kept, ...values])]);
    }

    return [...byKey].map(([factKey, values]) => ({ fact_key: factKey, values }));
};

/**
 * The funnel body. The keys of the answer filters and the split are there only when given: without them the
 * request is the one the funnel always sent.
 */
export const toFlowFunnelRequest = (input: FlowFunnelInput): FlowFunnelRequest => {
    const filters: Record<string, string[]> = {};

    for (const { dimension, values } of input.filters ?? []) {
        (filters[dimension] ??= []).push(...values);
    }

    filters.date = [input.dateFrom, input.dateTo];

    const body: FlowFunnelRequest = { date_type: input.dateType, filters };

    if (input.flowVersionId !== undefined) {
        body.flow_version_id = input.flowVersionId;
    }

    const factFilters = toFactFilters(input.answers);

    if (factFilters.length > 0) {
        body.fact_filters = factFilters;
    }

    if (input.splitByAnswer !== undefined) {
        body.group_by_fact = input.splitByAnswer;
    }

    return body;
};

export type FlowFunnelSummary = {
    completed: number;
    completion_rate: null | number;
    dropped: number;
    drop_rate: null | number;
    entered: number;
    /** Can be above the sum of the steps: it adds purchases of entered users off their counted path. */
    revenue: null | number;
};

export type FlowFunnelScreen = {
    /** Users who finished the flow on this screen. */
    completed: number;
    completed_share_of_step: null | number;
    completion_rate: null | number;
    /** `null` only on a screen that is the last one for everyone who reached it. */
    drop_off: null | number;
    drop_off_rate: null | number;
    drop_off_share_of_step: null | number;
    is_last_screen: boolean;
    paywall_ids: string[];
    purchases: null | number;
    reached: number;
    revenue: null | number;
    screen_id: string;
    screen_type: string;
    share_of_step: null | number;
    title: string;
    trials: null | number;
};

export type FlowFunnelStep = {
    completed: number;
    completion_rate: null | number;
    /** `null` on step 1. */
    conversion_from_previous: null | number;
    drop_off: null | number;
    drop_off_rate: null | number;
    has_paywall: boolean;
    purchases: null | number;
    reached: number;
    reached_rate: null | number;
    revenue: null | number;
    /** Sorted by `reached`, at least one. */
    screens: FlowFunnelScreen[];
    step_order: number;
    trials: null | number;
};

/** A screen of the version in builder order; the funnel of a period without users lists these. */
export type FlowFunnelVersionScreen = Pick<FlowFunnelScreen, 'paywall_ids' | 'screen_id' | 'screen_type' | 'title'>;

/**
 * The funnel of the users with one answer to the split question. `value` is an option id, `true` / `false` for a
 * toggle, or `__no_answer__` (no answer, or a multi choice emptied), which comes last. A multi choice user is in
 * the segment of each chosen option, so the segments do not add up to the funnel.
 */
export type FlowFunnelSegment = {
    outcome: FlowOutcome;
    steps: FlowFunnelStep[];
    summary: FlowFunnelSummary;
    /** The option's title; null for `__no_answer__`, an option without one and a value the catalog does not have. */
    title: null | string;
    value: string;
};

/** The value of the segment of the users with no answer to the split question. */
export const NO_ANSWER = '__no_answer__';

/** What only a funnel split by an answer has; without `group_by_fact` in the request these keys are absent. */
export type FlowFunnelSplit = {
    fact_segments: FlowFunnelSegment[];
    group_by_fact: string;
    group_by_question: Pick<CatalogQuestion, 'question_id' | 'question_type' | 'screen_caption' | 'title'>;
    /** The purchases and trials of all the (filtered) users. */
    outcome: FlowOutcome;
};

type WholeFlowFunnel = {
    flow_id: string;
    /** The version the funnel is for, also when the request named none. */
    flow_version_id: string;
    steps: FlowFunnelStep[];
    summary: FlowFunnelSummary;
    version: number;
    version_screens: FlowFunnelVersionScreen[];
};

export type FlowFunnel = (FlowFunnelSplit & WholeFlowFunnel) | WholeFlowFunnel;

export type FlowFunnelAnswer = {
    data: FlowFunnel;
    meta: null;
};
