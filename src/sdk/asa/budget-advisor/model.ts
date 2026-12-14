/**
 * The budget advisor as the service sends it (`budget-advisor/0.1`). Daily budgets and variants are strings with two
 * decimals in the campaign's currency; the figures of the screen (`*_usd`, the forks) are USD numbers.
 */

export const advisorKinds = ['add', 'move', 'check', 'early'] as const;
export const advisorConfidences = ['high', 'medium', 'low'] as const;
/** The statuses of advice that is still alive; closed advice is read from the journal. */
export const advisorLiveStatuses = ['open', 'applying', 'partial'] as const;

export type AdvisorKind = (typeof advisorKinds)[number];
export type AdvisorConfidence = (typeof advisorConfidences)[number];
export type AdvisorStatus = 'applied' | 'dismissed' | 'expired' | (typeof advisorLiveStatuses)[number];
export type AdvisorVariantId = 'custom' | 'move' | 'step_20' | 'step_40';
export type AdvisorState = 'no_adapty_revenue' | 'no_recommendations' | 'not_enough_data' | 'ready';

export const isLiveStatus = (status: AdvisorStatus): boolean =>
    (advisorLiveStatuses as readonly string[]).includes(status);

/** A money estimate: the middle and its range. */
export type AdvisorFork = { high: number; low: number; mid: number };

export type AdvisorHeadline = {
    check: { campaigns: number; spend_30d_usd: number };
    from_add: AdvisorFork & { campaigns: number; extra_spend_month_usd: AdvisorFork };
    from_move: AdvisorFork & { campaigns: number };
    installs_uplift_month?: AdvisorFork | null;
    revenue_uplift_month_usd: AdvisorFork;
};

/**
 * What a campaign is judged against: the average of its side (`average`), or a client target. Under a `cpa` target
 * installs stand in for paying users: the `paid` figures of an `early` block count installs, and the gap of a
 * `move` or `check` is the spend above the installs at the target.
 */
export type AdvisorYardstick = {
    index: null | number;
    metric: 'average' | 'cpa' | 'cpp' | 'roas';
    scope: null | string;
    source: string;
    value: null | number;
};

export type AdvisorCampaignRow = {
    active_days: number;
    adam_id: string;
    app: string;
    benchmark: 'brand' | 'nonbrand';
    benchmark_source?: 'app' | 'company' | null;
    bidding: string;
    budget_use_7d: null | number;
    capped_days_30: number;
    capped_days_7: number;
    countries: string[];
    cpa_usd?: null | number;
    cpp_usd: null | number;
    currency: string;
    daily_budget: number;
    hold_reason: null | string;
    /** The Apple campaign id, as a string. */
    id: string;
    installs?: null | number;
    name: string;
    paid: number;
    paid_expected: number;
    roas_actual: null | number;
    roas_index: null | number;
    roas_predicted: number;
    spend_30d_usd: number;
    type: string;
    yardstick?: AdvisorYardstick | null;
    zone: string;
};

export type AdvisorCompanyApp = {
    adam_id: string;
    counts?: { add: number; check: number; early: number; move: number } | null;
    headline?: AdvisorHeadline | null;
    name: string;
    spend_30d_usd: number;
};

export type AdvisorTarget = {
    adam_id: null | number;
    campaign_id: null | number;
    country_or_region: null | string;
    level: 'app' | 'app_country' | 'campaign' | 'company' | 'country';
    metric: 'cpa' | 'cpp' | 'roas';
    set_at: string;
    set_via: string;
    unit: 'ratio' | 'USD';
    value: string;
};

export type AdvisorSummary = {
    benchmarks: Record<string, unknown> | null;
    budget_history: { days: number; source: string; unavailable_campaign_groups: string[] };
    campaigns: AdvisorCampaignRow[];
    company: { apps: AdvisorCompanyApp[]; id: string; title: null | string };
    computed_at: null | string;
    counts: { count: number; kind: AdvisorKind; status: AdvisorStatus }[];
    headline: AdvisorHeadline;
    past_raises: Record<string, unknown>;
    period: { data_as_of: string; end: string; start: string };
    schema: string;
    state: AdvisorState;
    targets?: AdvisorTarget[];
};

export type AdvisorWeakCountry = {
    country: string;
    gap_usd: null | number;
    roas_predicted: number;
    spend_usd: number;
};

/** Why a campaign is weak: the countries that pull its payback down most (none under a `cpa` target), its type. */
export type AdvisorWhyWeak = {
    countries: AdvisorWeakCountry[];
    countries_total: number;
    type: string;
};

export type AdvisorAddBlock = {
    campaign_id: string;
    confidence: AdvisorConfidence;
    early_next_step: boolean;
    reasons: string[];
    recommended_step: number;
    steps: Record<string, unknown>[];
};

export type AdvisorMoveBlock = {
    campaign_id: string;
    /** USD a month: below the yardstick's payback, or under a `cpa` target the spend above the installs at it. */
    gap_month_usd: null | number;
    /** `cpa` only: the receiver's extra installs less the donor's. */
    installs_month?: AdvisorFork | null;
    lost_month_usd: number;
    move_usd_day: number;
    new_daily_budget: number;
    revenue_month_usd: AdvisorFork;
    to_campaign_id: string;
    to_new_daily_budget: number;
    why: AdvisorWhyWeak;
};

export type AdvisorCheckBlock = {
    campaign_id: string;
    /** As in a move. */
    gap_month_usd: null | number;
    /** `cpa` only: 80% of the 7-day average daily spend, in the campaign currency; null when that is no cut. */
    suggested_daily_budget?: null | number;
    why: AdvisorWhyWeak;
};

export type AdvisorEarlyBlock = {
    campaign_id: string;
    /** Paying users; installs under a `cpa` target, like the two expectations below. */
    paid: number;
    paid_at_benchmark: null | number;
    paid_expected: number;
    trials: number;
    trials_open: number;
    verdict: 'average' | 'strong' | 'too_little_data' | 'weak';
};

/** The screen narrowed to the advice: its campaign rows (a move's receiver too) and its block. */
export type AdvisorCard = {
    add?: AdvisorAddBlock[];
    campaigns: AdvisorCampaignRow[];
    check?: AdvisorCheckBlock[];
    early?: AdvisorEarlyBlock[];
    move?: AdvisorMoveBlock[];
};

export type AdvisorVariant = {
    /** The campaign's new budget; for a move, the donor's. */
    daily_budget: string;
    extra_spend_month_usd?: AdvisorFork | null;
    /** A move only: the receiver's new budget, in the receiver's currency. */
    receiver_daily_budget?: null | string;
    revenue_month_usd: AdvisorFork;
    variant_id: AdvisorVariantId;
};

export type AdvisorRecommendation = {
    adam_id: number;
    campaign_external_id: number;
    campaign_group_internal_id: string;
    campaign_internal_id: string;
    card: AdvisorCard;
    closed_reason: null | string;
    confidence: AdvisorConfidence | null;
    /** The currency of the campaign of the advice; a move's receiver has its own on its card row. */
    currency: string;
    daily_budget: string;
    expires_at: null | string;
    is_applicable: boolean;
    kind: AdvisorKind;
    not_applicable_reason: 'advice_only' | 'cross_currency' | null;
    receiver_campaign_external_id: null | number;
    receiver_campaign_internal_id: null | string;
    receiver_daily_budget: null | string;
    recommendation_id: string;
    /** The version of the card: a write names it, and advice issued again since is refused. */
    refreshed_at: null | string;
    resolved_at: null | string;
    status: AdvisorStatus;
    variants: AdvisorVariant[];
};

export type AdvisorRecommendations = {
    data: AdvisorRecommendation[];
};

/** `unknown`: sent with Apple's answer lost, or left by an apply that died; the next apply reads where it is. */
export type AdvisorLegOutcome = 'applied' | 'not_sent' | 'refused' | 'unknown';

export type AdvisorLeg = {
    campaign_internal_id: string;
    currency: string;
    daily_budget_after: string;
    daily_budget_before: string;
    error_code?: null | string;
    outcome?: AdvisorLegOutcome | null;
    role: 'donor' | 'receiver';
};

export type AdvisorRule = {
    ends_on: string;
    role: 'ladder' | 'revert' | 'season_return';
    rule_id: string;
};

export type AdvisorFollowupWindow = {
    capped_days: number;
    end: string;
    installs: number;
    paid: number;
    revenue_usd: string;
    spend: string;
    start: string;
};

export type AdvisorFollowupLeg = {
    after: AdvisorFollowupWindow;
    baseline: AdvisorFollowupWindow;
    campaign_external_id: number;
    campaign_internal_id: string;
    currency: string;
    daily_budget_after: string;
    daily_budget_before: string;
    role: 'donor' | 'receiver';
};

export type AdvisorFollowup = {
    anchor_date: string;
    horizon: 'day_3' | 'day_7';
    is_applied: boolean;
    legs: AdvisorFollowupLeg[];
};

/** One journal row: an apply, a dismissal, or the end of the rules of an apply. */
export type AdvisorAction = {
    action_id: string;
    action_type: 'apply' | 'dismiss' | 'human_takeover' | 'rules_closed';
    actor_account_id: null | string;
    actor_cli_key: null | string;
    campaign_internal_id: string;
    comment: null | string;
    created_at: null | string;
    error_code: null | string;
    finished_at: null | string;
    /** Recorded once the apply ends applied with its rules: an unfinished apply reads false whatever it asked. */
    has_insurance: boolean;
    has_season_return: boolean;
    kind: AdvisorKind;
    legs: AdvisorLeg[];
    reason: null | string;
    receiver_campaign_internal_id: null | string;
    recommendation_id: string;
    rules: AdvisorRule[];
    status: 'applied' | 'applying' | 'dismissed' | 'failed' | 'partial';
    variant: AdvisorVariantId | null;
    via: 'cli' | 'dashboard' | 'system';
};

/** Something else that changes the budget of a campaign of the advice: apply is refused while there is one. */
export type AdvisorManager = {
    campaign_internal_id: string;
    kind: 'ab_test' | 'automation_lock' | 'budget_autopilot' | 'rule';
    name?: null | string;
    rule_id?: null | string;
};

export type AdvisorDetail = {
    followup_3d?: AdvisorFollowup | null;
    followup_7d?: AdvisorFollowup | null;
    last_action?: AdvisorAction | null;
    managed_by: AdvisorManager[];
    recommendation: AdvisorRecommendation;
    /** A `check` only: keyword rule bodies a person may create with `automations create`. */
    rule_templates?: Record<string, unknown>[];
};

/** A rule an apply would create with the budget, as the server's preview names it. */
export type AdvisorPreviewRule = {
    /** The rule-engine body the rule is created from. */
    automation: Record<string, unknown>;
    ends_on: string;
    /** What the rule does, in words, as it is named in Apple Ads automations. */
    name: string;
    role: AdvisorRule['role'];
};

/**
 * What an apply with the same body would set now, worked out by the server with the apply's own code: nothing is
 * written. The apply works it out again when it runs, and refuses a card that changed in between.
 */
export type AdvisorApplyPreview = {
    /**
     * The budgets the apply sends, in sending order; a leg an unfinished apply applied or left unknown keeps its
     * outcome.
     */
    legs: AdvisorLeg[];
    rules: AdvisorPreviewRule[];
    /** Why an asked rule set would not be created: `not_the_author`, `run_time_passed`, `run_denied`. */
    rules_skipped: null | string;
    /** The unfinished apply the apply would finish. */
    unfinished_action_id: null | string;
    variant: AdvisorVariantId;
    warnings: string[];
};

export type AdvisorApplyResult = {
    action: AdvisorAction;
    errors: { campaign_internal_id: string; error_code: null | string }[];
    /** `partial` (HTTP 207): the donor of a move has its new budget, the receiver not. */
    outcome: 'applied' | 'partial' | 'refused';
    recommendation: AdvisorRecommendation;
    rules?: { reason?: null | string; rule_ids: string[]; status: 'created' | 'failed' } | null;
    warnings: 'above_step_max'[];
};

/** The row of a campaign of the card, by its Apple id. */
export const cardRow = (
    card: AdvisorCard | undefined,
    externalId: null | number | string,
): AdvisorCampaignRow | undefined =>
    (externalId === null ? undefined : card?.campaigns.find(row => row.id === String(externalId)));
