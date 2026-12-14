import { ApiError } from '../../core/errors.js';

type Fields = Record<string, unknown>;

/** The path of the first field that does not fit, or undefined when the value fits. */
type Check = (value: unknown, path: string) => string | undefined;

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

const leaf = (test: (value: unknown) => boolean): Check => (value, path) => (test(value) ? undefined : path);

const str = leaf(value => typeof value === 'string');
const num = leaf(value => typeof value === 'number' && Number.isFinite(value));
const bool = leaf(value => typeof value === 'boolean');
const record = leaf(isRecord);

const nullable = (check: Check): Check => (value, path) => (value === null ? undefined : check(value, path));

/** A field the service may leave out, or send as null (`?: T | null` in the model). */
const maybe = (check: Check): Check => (value, path) =>
    (value === undefined || value === null ? undefined : check(value, path));

/** A field the service may leave out, never null (`?: T` in the model). */
const optional = (check: Check): Check => (value, path) => (value === undefined ? undefined : check(value, path));

const list = (check: Check): Check => (value, path) => {
    if (!Array.isArray(value)) {
        return path;
    }

    for (const [index, item] of value.entries()) {
        const bad = check(item, `${path}[${index}]`);

        if (bad !== undefined) {
            return bad;
        }
    }

    return undefined;
};

const shape = (fields: Record<string, Check>): Check => (value, path) => {
    if (!isRecord(value)) {
        return path;
    }

    for (const [name, check] of Object.entries(fields)) {
        const bad = check(value[name], path === '' ? name : `${path}.${name}`);

        if (bad !== undefined) {
            return bad;
        }
    }

    return undefined;
};

/*
 * The answers as the service's DTOs give them (`model.ts`): every field a view reads, with the type it reads it as,
 * so an answer either prints in full or is refused in both the human view and --json. Fields that carry status words
 * (kind, status, outcome) are any string: a word the service adds later prints as it comes.
 */

const forkFields = { high: num, low: num, mid: num };
const fork = shape(forkFields);

const yardstick = shape({ index: nullable(num), metric: str, scope: nullable(str), source: str, value: nullable(num) });

const campaignRow = shape({
    active_days: num,
    adam_id: str,
    app: str,
    benchmark: str,
    benchmark_source: maybe(str),
    bidding: str,
    budget_use_7d: nullable(num),
    capped_days_30: num,
    capped_days_7: num,
    countries: list(str),
    cpa_usd: maybe(num),
    cpp_usd: nullable(num),
    currency: str,
    daily_budget: num,
    hold_reason: nullable(str),
    id: str,
    installs: maybe(num),
    name: str,
    paid: num,
    paid_expected: num,
    roas_actual: nullable(num),
    roas_index: nullable(num),
    roas_predicted: num,
    spend_30d_usd: num,
    type: str,
    yardstick: maybe(yardstick),
    zone: str,
});

const whyWeak = shape({
    countries: list(shape({ country: str, gap_usd: nullable(num), roas_predicted: num, spend_usd: num })),
    countries_total: num,
    type: str,
});

const card = shape({
    add: optional(list(shape({
        campaign_id: str,
        confidence: str,
        early_next_step: bool,
        reasons: list(str),
        recommended_step: num,
        steps: list(record),
    }))),
    campaigns: list(campaignRow),
    check: optional(list(shape({
        campaign_id: str,
        gap_month_usd: nullable(num),
        suggested_daily_budget: maybe(num),
        why: whyWeak,
    }))),
    early: optional(list(shape({
        campaign_id: str,
        paid: num,
        paid_at_benchmark: nullable(num),
        paid_expected: num,
        trials: num,
        trials_open: num,
        verdict: str,
    }))),
    move: optional(list(shape({
        campaign_id: str,
        gap_month_usd: nullable(num),
        installs_month: maybe(fork),
        lost_month_usd: num,
        move_usd_day: num,
        new_daily_budget: num,
        revenue_month_usd: fork,
        to_campaign_id: str,
        to_new_daily_budget: num,
        why: whyWeak,
    }))),
});

const variant = shape({
    daily_budget: str,
    extra_spend_month_usd: maybe(fork),
    receiver_daily_budget: maybe(str),
    revenue_month_usd: fork,
    variant_id: str,
});

const recommendation = shape({
    adam_id: num,
    campaign_external_id: num,
    campaign_group_internal_id: str,
    campaign_internal_id: str,
    card,
    closed_reason: nullable(str),
    confidence: nullable(str),
    currency: str,
    daily_budget: str,
    expires_at: nullable(str),
    is_applicable: bool,
    kind: str,
    not_applicable_reason: nullable(str),
    receiver_campaign_external_id: nullable(num),
    receiver_campaign_internal_id: nullable(str),
    receiver_daily_budget: nullable(str),
    recommendation_id: str,
    refreshed_at: nullable(str),
    resolved_at: nullable(str),
    status: str,
    variants: list(variant),
});

const leg = shape({
    campaign_internal_id: str,
    currency: str,
    daily_budget_after: str,
    daily_budget_before: str,
    error_code: maybe(str),
    outcome: maybe(str),
    role: str,
});

const action = shape({
    action_id: str,
    action_type: str,
    actor_account_id: nullable(str),
    actor_cli_key: nullable(str),
    campaign_internal_id: str,
    comment: nullable(str),
    created_at: nullable(str),
    error_code: nullable(str),
    finished_at: nullable(str),
    has_insurance: bool,
    has_season_return: bool,
    kind: str,
    legs: list(leg),
    reason: nullable(str),
    receiver_campaign_internal_id: nullable(str),
    recommendation_id: str,
    rules: list(shape({ ends_on: str, role: str, rule_id: str })),
    status: str,
    variant: nullable(str),
    via: str,
});

const followupWindow = shape({
    capped_days: num,
    end: str,
    installs: num,
    paid: num,
    revenue_usd: str,
    spend: str,
    start: str,
});

const followup = shape({
    anchor_date: str,
    horizon: str,
    is_applied: bool,
    legs: list(shape({
        after: followupWindow,
        baseline: followupWindow,
        campaign_external_id: num,
        campaign_internal_id: str,
        currency: str,
        daily_budget_after: str,
        daily_budget_before: str,
        role: str,
    })),
});

const headline = shape({
    check: shape({ campaigns: num, spend_30d_usd: num }),
    from_add: shape({ ...forkFields, campaigns: num, extra_spend_month_usd: fork }),
    from_move: shape({ ...forkFields, campaigns: num }),
    installs_uplift_month: maybe(fork),
    revenue_uplift_month_usd: fork,
});

const SHAPES = {
    apply: shape({
        action,
        errors: list(shape({ campaign_internal_id: str, error_code: nullable(str) })),
        outcome: str,
        recommendation,
        rules: maybe(shape({ reason: maybe(str), rule_ids: list(str), status: str })),
        warnings: list(str),
    }),
    detail: shape({
        followup_3d: maybe(followup),
        followup_7d: maybe(followup),
        last_action: maybe(action),
        managed_by: list(shape({ campaign_internal_id: str, kind: str, name: maybe(str), rule_id: maybe(str) })),
        recommendation,
        rule_templates: optional(list(record)),
    }),
    dismiss: recommendation,
    preview: shape({
        legs: list(leg),
        rules: list(shape({ automation: record, ends_on: str, name: str, role: str })),
        rules_skipped: nullable(str),
        unfinished_action_id: nullable(str),
        variant: str,
        warnings: list(str),
    }),
    journal: shape({ data: list(action), meta: shape({ pagination: shape({ count: num, page: num, pages: num }) }) }),
    list: shape({ data: list(recommendation) }),
    summary: shape({
        budget_history: shape({ days: num, source: str, unavailable_campaign_groups: list(str) }),
        campaigns: list(campaignRow),
        company: shape({
            apps: list(shape({
                adam_id: str,
                counts: maybe(shape({ add: num, check: num, early: num, move: num })),
                headline: maybe(headline),
                name: str,
                spend_30d_usd: num,
            })),
            id: str,
            title: nullable(str),
        }),
        computed_at: nullable(str),
        counts: list(shape({ count: num, kind: str, status: str })),
        headline,
        period: shape({ data_as_of: str, end: str, start: str }),
        state: str,
        targets: optional(list(shape({
            adam_id: nullable(num),
            campaign_id: nullable(num),
            country_or_region: nullable(str),
            level: str,
            metric: str,
            unit: str,
            value: str,
        }))),
    }),
};

export type AnswerKind = keyof typeof SHAPES;

const WRITES: ReadonlySet<AnswerKind> = new Set(['apply', 'dismiss']);

/**
 * The transport hands back whatever a success body parsed to: a cut-off JSON or a proxy page arrives as text, and an
 * answer can lack a field. Passed on, a view would print a success it cannot know, or break on the missing field while
 * --json printed it and exited 0. So an answer that does not fit its kind is an error in both, naming the first field
 * that does not fit; for a write it says that the outcome is unknown: the write may have been done.
 */
export const expectAnswer = async <T>(kind: AnswerKind, pending: Promise<unknown>): Promise<T> => {
    const body = await pending;
    const bad = SHAPES[kind](body, '');

    if (bad === undefined) {
        return body as T;
    }

    const outcome = WRITES.has(kind)
        ? 'Whether the change was made is unknown: read the recommendation again before anything else.'
        : 'Nothing was read.';

    const where = bad === '' ? 'it is not a JSON object' : `${bad} is missing or not what the service sends`;

    throw new ApiError({
        code: 'malformed_response',
        details: body,
        message: 'The Apple Search Ads service answered with a success status but not with a whole answer '
            + `(${where}), so it was cut short or came from something in between. ${outcome}`,
        // The transport keeps the status of an error only; a success the answer cannot be read from has none to keep
        status: 200,
    });
};
