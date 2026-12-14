import { TEST_RESOURCE_ID } from './mock-fetch.js';

/**
 * Whole answers of the budget advisor, field for field as the service's DTOs give them: the command tests, the sdk
 * tests and the check that every view either prints an answer or refuses it share them.
 */

export const REC_ID = TEST_RESOURCE_ID;
export const CAMPAIGN_UUID = '770e8400-e29b-41d4-a716-446655440002';
export const RECEIVER_UUID = '880e8400-e29b-41d4-a716-446655440003';
export const GROUP_UUID = '990e8400-e29b-41d4-a716-446655440004';
export const REFRESHED_AT = '2026-12-09T09:31:12.345678Z';

export const FORK = { high: 400, low: 200, mid: 300 };

export const ROW = {
    active_days: 30,
    adam_id: '1668337467',
    app: 'Fitness Pro',
    benchmark: 'nonbrand',
    bidding: 'MANUAL',
    budget_use_7d: 0.95,
    capped_days_30: 18,
    capped_days_7: 5,
    countries: ['US'],
    cpp_usd: 24.5,
    currency: 'USD',
    daily_budget: 100,
    hold_reason: null,
    id: '123456789',
    name: 'Generic US',
    paid: 40,
    paid_expected: 42.3,
    roas_actual: 0.9,
    roas_index: 1.31,
    roas_predicted: 1.42,
    spend_30d_usd: 3000,
    type: 'Generic',
    zone: 'add',
};

export const DONOR_ROW = { ...ROW, currency: 'EUR', daily_budget: 80, id: '222', name: 'Weak DE', zone: 'move' };
export const RECEIVER_ROW = { ...ROW, currency: 'EUR', id: '333', name: 'Strong DE', zone: 'add' };

export const ADD = {
    adam_id: 1668337467,
    campaign_external_id: 123456789,
    campaign_group_internal_id: GROUP_UUID,
    campaign_internal_id: CAMPAIGN_UUID,
    card: {
        add: [{
            campaign_id: '123456789',
            confidence: 'high',
            early_next_step: false,
            reasons: ['capped 5 of 7 days', 'ROAS 1.31x your non-brand average'],
            recommended_step: 0.2,
            steps: [],
        }],
        campaigns: [ROW],
        check: [],
        early: [],
        move: [],
    },
    closed_reason: null,
    confidence: 'high',
    currency: 'USD',
    daily_budget: '100.00',
    expires_at: '2026-12-11T09:31:12Z',
    is_applicable: true,
    kind: 'add',
    not_applicable_reason: null,
    receiver_campaign_external_id: null,
    receiver_campaign_internal_id: null,
    receiver_daily_budget: null,
    recommendation_id: REC_ID,
    refreshed_at: REFRESHED_AT,
    resolved_at: null,
    status: 'open',
    variants: [
        { daily_budget: '120.00', extra_spend_month_usd: { high: 800, low: 400, mid: 600 }, revenue_month_usd: FORK, variant_id: 'step_20' },
        { daily_budget: '140.00', extra_spend_month_usd: { high: 1600, low: 800, mid: 1200 }, revenue_month_usd: { high: 700, low: 350, mid: 520 }, variant_id: 'step_40' },
    ],
};

export const MOVE = {
    ...ADD,
    adam_id: 1668337467,
    campaign_external_id: 222,
    card: {
        add: [],
        campaigns: [DONOR_ROW, RECEIVER_ROW],
        check: [],
        early: [],
        move: [{
            campaign_id: '222',
            gap_month_usd: 900,
            lost_month_usd: 60,
            move_usd_day: 20,
            new_daily_budget: 64,
            revenue_month_usd: { high: 200, low: 100, mid: 150 },
            to_campaign_id: '333',
            to_new_daily_budget: 120,
            why: { countries: [{ country: 'DE', gap_usd: 300, roas_predicted: 0.31, spend_usd: 900 }], countries_total: 1, type: 'Generic' },
        }],
    },
    confidence: null,
    currency: 'EUR',
    daily_budget: '80.00',
    kind: 'move',
    receiver_campaign_external_id: 333,
    receiver_campaign_internal_id: RECEIVER_UUID,
    receiver_daily_budget: '100.00',
    variants: [{ daily_budget: '64.00', receiver_daily_budget: '120.00', revenue_month_usd: { high: 200, low: 100, mid: 150 }, variant_id: 'move' }],
};

export const CHECK = {
    ...ADD,
    card: {
        add: [],
        campaigns: [ROW],
        check: [{
            campaign_id: '123456789',
            gap_month_usd: 450,
            why: { countries: [{ country: 'US', gap_usd: 120, roas_predicted: 0.4, spend_usd: 600 }], countries_total: 1, type: 'Generic' },
        }],
        early: [],
        move: [],
    },
    confidence: null,
    is_applicable: false,
    kind: 'check',
    not_applicable_reason: 'advice_only',
    variants: [],
};

const followupWindow = (start: string, end: string, spend: string) => ({
    capped_days: 2,
    end,
    installs: 50,
    paid: 4,
    revenue_usd: '210.40',
    spend,
    start,
});

export const FOLLOWUP_3D = {
    anchor_date: '2026-12-01',
    horizon: 'day_3',
    is_applied: true,
    legs: [{
        after: followupWindow('2026-12-02', '2026-12-04', '330.00'),
        baseline: followupWindow('2026-11-24', '2026-11-30', '700.00'),
        campaign_external_id: 123456789,
        campaign_internal_id: CAMPAIGN_UUID,
        currency: 'USD',
        daily_budget_after: '120.00',
        daily_budget_before: '100.00',
        role: 'receiver',
    }],
};

export const detail = (recommendation: unknown, extra: Record<string, unknown> = {}) => ({
    followup_3d: null,
    followup_7d: null,
    last_action: null,
    managed_by: [],
    recommendation,
    rule_templates: [],
    ...extra,
});

export const ACTION = {
    action_id: '110e8400-e29b-41d4-a716-446655440005',
    action_type: 'apply',
    actor_account_id: null,
    actor_cli_key: 'cli-key',
    campaign_internal_id: CAMPAIGN_UUID,
    comment: null,
    created_at: '2026-12-01T10:00:00Z',
    error_code: null,
    finished_at: '2026-12-01T10:00:03Z',
    has_insurance: false,
    has_season_return: false,
    kind: 'add',
    legs: [{
        campaign_internal_id: CAMPAIGN_UUID,
        currency: 'USD',
        daily_budget_after: '120.00',
        daily_budget_before: '100.00',
        error_code: null,
        outcome: 'applied',
        role: 'receiver',
    }],
    reason: null,
    receiver_campaign_internal_id: null,
    recommendation_id: REC_ID,
    rules: [],
    status: 'applied',
    variant: 'step_20',
    via: 'cli',
};

export const APPLIED = {
    action: ACTION,
    errors: [],
    outcome: 'applied',
    recommendation: { ...ADD, resolved_at: '2026-12-01T10:00:03Z', status: 'applied' },
    rules: null,
    warnings: [],
};

/** A leg of the server's apply preview: a budget the apply sets, with what an unfinished apply already did of it. */
export const previewLeg = (
    campaign: string,
    role: 'donor' | 'receiver',
    currency: string,
    before: string,
    after: string,
    outcome: null | string = null,
) => ({
    campaign_internal_id: campaign,
    currency,
    daily_budget_after: after,
    daily_budget_before: before,
    error_code: null,
    outcome,
    role,
});

/** The server's apply preview: what an apply with the body would set now, nothing written. */
export const preview = (legs: unknown[], extra: Record<string, unknown> = {}) => ({
    legs,
    rules: [],
    rules_skipped: null,
    unfinished_action_id: null,
    variant: 'step_20',
    warnings: [],
    ...extra,
});

export const ADD_PREVIEW = preview([previewLeg(CAMPAIGN_UUID, 'receiver', 'USD', '100.00', '120.00')]);

export const MOVE_PREVIEW = preview(
    [previewLeg(CAMPAIGN_UUID, 'donor', 'EUR', '80.00', '64.00'), previewLeg(RECEIVER_UUID, 'receiver', 'EUR', '100.00', '120.00')],
    { variant: 'move' },
);

const rule = (role: string, name: string) => ({ automation: { name }, ends_on: '2026-12-08', name, role });

/** The insurance of a raise of ADD to 120, as the server names its rules. */
export const INSURANCE_RULES = [
    rule('revert', 'Budget advisor: campaign 123456789, back to 100.00 if ROAS < 45.0%'),
    rule('ladder', 'Budget advisor: campaign 123456789, +20% up to 140.00'),
];

export const SUMMARY = {
    benchmarks: null,
    budget_history: { days: 180, source: 'apple_change_history', unavailable_campaign_groups: [] },
    campaigns: [ROW],
    company: {
        apps: [{ adam_id: '1668337467', counts: { add: 2, check: 1, early: 0, move: 1 }, name: 'Fitness Pro', spend_30d_usd: 12000 }],
        id: '42',
        title: 'Fitness Pro',
    },
    computed_at: '2026-12-09T09:31:12Z',
    counts: [
        { count: 2, kind: 'add', status: 'open' },
        { count: 1, kind: 'move', status: 'partial' },
        { count: 1, kind: 'check', status: 'open' },
    ],
    headline: {
        check: { campaigns: 1, spend_30d_usd: 4200 },
        from_add: {
            campaigns: 2,
            extra_spend_month_usd: { high: 2000, low: 1000, mid: 1500 },
            high: 1200,
            low: 600,
            mid: 900,
        },
        from_move: { campaigns: 1, high: 400, low: 200, mid: 300 },
        revenue_uplift_month_usd: { high: 1600, low: 800, mid: 1200 },
    },
    past_raises: { items: [], raises: 0, since: '2026-06-12', spend_grew: 0, spend_ratio_median: null },
    period: { data_as_of: '2026-12-09', end: '2026-12-08', start: '2026-11-09' },
    schema: 'budget-advisor/0.1',
    state: 'ready',
    targets: [{
        adam_id: 1668337467,
        campaign_id: null,
        country_or_region: 'US',
        level: 'app_country',
        metric: 'cpp',
        set_at: '2026-12-01T10:00:00Z',
        set_via: 'dashboard',
        unit: 'USD',
        value: '20.00',
    }],
};

/** A raise issued again since REFRESHED_AT: the new card recommends step_40. */
export const REISSUED_AT = '2026-12-10T09:30:00.123456Z';

export const ADD_REISSUED = {
    ...ADD,
    card: { ...ADD.card, add: [{ ...ADD.card.add[0], recommended_step: 0.4 }] },
    refreshed_at: REISSUED_AT,
};

/** Under a client CPA target the advisor counts installs where it counts paying users elsewhere. */
export const CPA_YARDSTICK = { index: 0.62, metric: 'cpa', scope: 'app', source: 'target', value: 2.5 };
export const CPA_ROW = { ...ROW, cpa_usd: 4.03, installs: 31, spend_30d_usd: 125, yardstick: CPA_YARDSTICK, zone: 'early' };

export const JOURNAL_PAGE = (data: unknown[]) => ({
    data,
    meta: { pagination: { count: data.length, page: 1, pages: 1 } },
});
