export type AsaAccessSource = 'allowlist' | 'legacy' | 'none' | 'payg' | 'trial';

export type AsaAppleCredentialsStatus = 'active' | 'expired' | 'invalid' | 'unset';

export type AsaKeywordMatchType = 'BROAD' | 'EXACT';

export type AsaKeywordStatus = 'ACTIVE' | 'PAUSED';

export type AsaStatus = 'ENABLED' | 'PAUSED';

export type AsaNegativeKeywordScope = 'AD_GROUP' | 'ALL_CAMPAIGN_AD_GROUPS' | 'CAMPAIGN';

export type AsaMoney = {
    amount: string;
    currency: string;
};

export type AsaMetricsDTO = {
    avg_cpm: string;
    avg_cpt: string;
    impressions: number;
    ipm: string;
    local_spend: string;
    tap_install_cpi: string;
    tap_install_rate: string;
    tap_installs: number;
    tap_new_downloads: number;
    tap_redownloads: number;
    taps: number;
    total_avg_cpi: string;
    total_install_rate: string;
    total_installs: number;
    total_new_downloads: number;
    total_redownloads: number;
    ttr: string;
    view_installs: number;
    view_new_downloads: number;
    view_redownloads: number;
};

export type AsaMetricsWarning = {
    code: 'aggregated_across_countries' | 'search_match_excluded';
    message: string;
};

export type AsaMetricsResponse = {
    data: Record<string, unknown>[];
    meta: {
        max_valid_day?: number;
        pagination: { count: number; page: number; pages: number };
        units?: Record<string, null | string>;
        warnings?: AsaMetricsWarning[];
    };
};

export type AsaEffectiveLimitsDTO = {
    keywords_read_burst_limit: number;
    keywords_read_limit_per_minute: number;
    max_breakdown_rows_per_page: number;
    metrics_burst_limit: number;
    metrics_inflight_limit: number;
    metrics_limit_per_minute: number;
    read_limit_per_minute: number;
};

export type AsaMeDTO = {
    access_source: AsaAccessSource;
    apple_credentials_status: AsaAppleCredentialsStatus;
    company_id: string;
    limits?: AsaEffectiveLimitsDTO;
};

export type AsaAppleOAuthDTO = {
    auth_url: string;
};

export type AsaAppDTO = {
    adam_id: number;
    bundle_id: null | string;
    campaign_group_ids: string[];
    country_or_region_codes: string[];
    developer_name: null | string;
    internal_id: string;
    last_synced_at: string;
    name: string;
};

export type AsaLocInvoiceDetails = {
    billing_contact_email: null | string;
    buyer_email: null | string;
    buyer_name: null | string;
    client_name: null | string;
    order_number: null | string;
};

export type AsaCampaignGroupDTO = {
    currency: string;
    internal_id: string;
    last_synced_at: string;
    org_id: number;
    org_name: string;
    parent_org_id: number;
    payment_model: null | string;
    time_zone: string;
};

export type AsaCampaignDTO = {
    ad_channel_type: string;
    adam_id: number;
    app_id: string;
    bidding_strategy: null | string;
    billing_event: string;
    budget_amount: AsaMoney | null;
    campaign_group_id: string;
    campaign_id: number;
    campaign_type: null | string;
    creation_time: null | string;
    countries_or_regions: string[];
    daily_budget_amount: AsaMoney | null;
    end_time: null | string;
    internal_id: string;
    modification_time: null | string;
    loc_invoice_details: AsaLocInvoiceDetails | null;
    name: string;
    org_id: number;
    payment_model: null | string;
    serving_state_reasons: null | string[];
    serving_status: null | string;
    start_time: null | string;
    status: AsaStatus;
    supply_sources: string[];
    target_cpa: AsaMoney | null;
    time_zone: null | string;
};

export type AsaAdGroupDTO = {
    ad_group_id: number;
    app_id: string;
    automated_keywords_opt_in: boolean | null;
    automated_keywords_required: boolean | null;
    bidding_strategy: null | string;
    campaign_group_id: string;
    campaign_external_id: number;
    campaign_id: string;
    cpa_goal: AsaMoney | null;
    default_bid_amount: AsaMoney;
    end_time: null | string;
    internal_id: string;
    name: string;
    payment_model: null | string;
    pricing_model: null | string;
    serving_state_reasons: null | string[];
    serving_status: null | string;
    start_time: null | string;
    status: AsaStatus | null;
    target_cpa: AsaMoney | null;
};

export type AsaKeywordDTO = {
    ad_group_external_id: number;
    ad_group_id: string;
    ad_group_serving_status: null | string;
    ad_group_status: AsaStatus | null;
    app_id: string;
    bid_amount: AsaMoney;
    campaign_external_id: number;
    campaign_group_id: string;
    campaign_id: string;
    campaign_serving_status: null | string;
    campaign_status: AsaStatus | null;
    countries: string[];
    creation_time: null | string;
    effective_status: null | string;
    internal_id: string;
    keyword_id: number;
    match_type: AsaKeywordMatchType;
    status: AsaKeywordStatus | null;
    text: string;
};

export type AsaSearchTermDTO = {
    ad_group_external_id: null | number;
    ad_group_id: string;
    app_id: string;
    campaign_external_id: null | number;
    campaign_group_id: string;
    campaign_id: string;
    country_or_region: string;
    exact_keyword_overlap: boolean;
    impression_midpoint_all: null | string;
    impression_midpoint_first: null | string;
    impression_share_all: null | string;
    impression_share_first: null | string;
    is_negated: boolean;
    keyword_id: null | string;
    match_type: AsaKeywordMatchType | null;
    metrics: AsaMetricsDTO;
    rank_all: null | number;
    rank_first: null | number;
    search_popularity: null | number;
    source: null | string;
    text: null | string;
};

export type AsaLowVolumeSearchTermDTO = {
    ad_account_id: number;
    app_name: null | string;
    avg_cpt: null | string;
    campaign_group_id: string;
    country_or_region: string;
    currency: null | string;
    impressions: number;
    local_spend: string;
    low_volume_impressions_pct: null | string;
    matched_campaign_ids: string[];
    search_term: string;
    tap_install_cpi: null | string;
    tap_install_rate: null | string;
    tap_installs: number;
    taps: number;
    targeting_status: 'keyword' | 'negative' | 'new';
    ttr: null | string;
    weeks: number;
};

export type AsaNegativeKeywordDTO = {
    ad_group_id: null | string;
    ad_group_name: null | string;
    campaign_id: string;
    campaign_name: null | string;
    internal_id: string;
    last_synced_at: string;
    match_type: AsaKeywordMatchType;
    status: AsaKeywordStatus;
    text: string;
};

export type AsaCreativeDTO = {
    adam_id: number;
    app_id: string;
    campaign_group_id: string;
    creative_id: number;
    internal_id: string;
    name: string;
    org_id: number;
    product_page_id: null | string;
    state: string;
    state_reasons: string[];
    type: string;
};

export type AsaProductPageDTO = {
    adam_id: number;
    app_id: string;
    deep_link: null | string;
    external_id: number;
    internal_id: string;
    language_codes: string[];
    languages: string[];
    last_synced_at: string;
    name: string;
    state: string;
};

export type AsaAdDTO = {
    ad_group_id: string;
    ad_group_name: null | string;
    ad_id: number;
    app_id: null | string;
    campaign_group_id: string;
    campaign_id: string;
    creation_time: null | string;
    creative_id: null | string;
    creative_type: string;
    internal_id: string;
    last_synced_at: string;
    name: string;
    product_page_id: null | string;
    product_page_name: null | string;
    serving_state_reasons: string[];
    serving_status: string;
    status: AsaStatus;
};

export type AsaAutomationDTO = {
    actions: unknown[];
    apply_to: unknown[];
    conditions: unknown[];
    created_at: string;
    date_last_run: null | string;
    date_next_run: null | string;
    id: string;
    name: string;
    operate_with: string;
    rba_type: string;
    run_frequency: Record<string, unknown>;
    status: number;
    updated_at: string;
};

export type AsaAutomationRunDTO = {
    [key: string]: unknown;
    id?: string;
};

export type AsaAutomationRunEnqueuedDTO = {
    automation_id: string;
    dry_run: boolean;
    run_id: null | string;
};

export type AsaProductPageSyncDTO = {
    accepted_at: string;
    message: string;
    org_targets: number;
    replayed: boolean;
    state: string;
    sync_id: string;
};

export type AsaCompetitorTopAppDTO = {
    adamId: number;
    avgSov: string;
    countries: string[];
    iconUrl: null | string;
    name: null | string;
    termsCount: number;
};

export type AsaCompetitorContestedTermDTO = {
    competitorCount: number;
    maxSov: string;
    term: string;
};

export type AsaCompetitorsSummaryTotalDTO = {
    competitorsCount: number;
    countriesAsaCount: number;
    countriesWithAsaTerms: number;
    mostContestedTerms: AsaCompetitorContestedTermDTO[];
    topAppsByPerformance: AsaCompetitorTopAppDTO[];
    totalUniqueTerms: number;
};

export type AsaCompetitorAppTermsDTO = {
    adamId: number;
    countries: Record<string, { sov: string; term: string }[]>;
    iconUrl: null | string;
    name: null | string;
};

export type AsaCompetitorsSummaryDTO = {
    byApps: AsaCompetitorAppTermsDTO[];
    total: AsaCompetitorsSummaryTotalDTO;
};

export type AsaMutationError = {
    apple_error_code?: null | string;
    apple_error_message?: null | string;
    entity_type?: string;
    input_ref?: null | number;
    operation?: string;
    retryable?: boolean;
    validation_error_code?: string;
    validation_error_message?: string;
};

export type AsaCampaignMutationDTO = {
    campaign: AsaCampaignMutationEntity | null;
    errors: AsaMutationError[];
};

export type AsaCampaignMutationEntity = {
    campaign_group_id: string;
    campaign_id: number;
    internal_id: string;
    loc_invoice_details: AsaLocInvoiceDetails | null;
    name: string;
    payment_model: null | string;
    serving_state_reasons: null | string[];
    serving_status: null | string;
    status: AsaStatus;
};

export type AsaAdGroupMutationDTO = {
    ad_group: null | Record<string, unknown>;
    errors: AsaMutationError[];
};

export type AsaAdMutationDTO = {
    ad: AsaAdDTO | null;
    errors: AsaMutationError[];
};

export type AsaKeywordMutationDTO = {
    errors: AsaMutationError[];
    is_validation_failure: boolean;
    keywords: Record<string, unknown>[];
};

export type AsaNegativeKeywordMutationDTO = {
    errors: AsaMutationError[];
    is_validation_failure: boolean;
    negative_keywords: Record<string, unknown>[];
};

export type AsaAutomationMutationDTO = {
    automation: AsaAutomationDTO | null;
};

export type AsaBulkOperationStatus = 'failed' | 'partial' | 'pending' | 'running' | 'success';

export type AsaBulkOperationAcceptedDTO = {
    operation_id: string;
};

export type AsaBulkOperationCountsDTO = {
    applied: number;
    failed: number;
    pending: number;
    total: number;
};

export type AsaBulkOperationObjectDTO = {
    apple_error_code: null | string;
    apple_error_message: null | string;
    entity_kind: string;
    external_id: null | number;
    item_ref: string;
    status: string;
    step_type: string;
};

export type AsaBulkOperationStateDTO = {
    counts: AsaBulkOperationCountsDTO;
    created_at: string;
    finished_at: null | string;
    objects: AsaBulkOperationObjectDTO[];
    operation_id: string;
    pipelines: Record<string, unknown>[];
    started_at: null | string;
    status: AsaBulkOperationStatus;
};

export type AsaBulkOperationListItemDTO = {
    app_id: string;
    created_at: string;
    error: null | string;
    finished_at: null | string;
    operation_id: string;
    started_at: null | string;
    status: AsaBulkOperationStatus;
};

export type AsaBulkOperationListDTO = {
    items: AsaBulkOperationListItemDTO[];
    limit: number;
    offset: number;
    total: number;
};

export type AsaTemplateIssueDTO = {
    column: null | string;
    message: string;
    row: null | number;
    sheet: null | string;
};

export type AsaBulkConvertResultDTO = {
    errors: AsaTemplateIssueDTO[];
    request: null | Record<string, unknown>;
    warnings: AsaTemplateIssueDTO[];
};

export type AsaKeywordCategory = 'competitor_brand' | 'generic' | 'my_brand' | 'other_brand';

export type AsaPreparationProgress = 'failed' | 'in_progress' | 'not_started' | 'ready';

export type AsaPreparationDetailDTO = {
    next_attempt_at: null | string;
    reason: 'building' | 'error' | 'no_data' | 'not_found' | 'queued' | 'waiting_quota';
};

export type AsaPreparationGroupDTO = {
    detail: AsaPreparationDetailDTO | null;
    status: AsaPreparationProgress;
};

export type AsaAppRefDTO = {
    adam_id: number;
    icon_url: null | string;
    name: null | string;
};

export type AsaCompetitorProgressDTO = AsaAppRefDTO & {
    status: AsaPreparationProgress;
};

export type AsaKeywordPreparationDTO = {
    brand: AsaPreparationGroupDTO;
    competitor: AsaPreparationGroupDTO;
    competitors: AsaCompetitorProgressDTO[];
    decision: AsaPreparationGroupDTO;
    detail: AsaPreparationDetailDTO | null;
    generic: AsaPreparationGroupDTO;
    status: AsaPreparationProgress;
};

export type AsaKeywordSuggestionDTO = {
    category: AsaKeywordCategory;
    competitors: AsaAppRefDTO[];
    country: string;
    decision: { confidence: number; score: number } | null;
    existing_status: 'active' | 'paused' | null;
    organic_rank: null | number;
    popularity: null | number;
    relevance: null | number;
    text: string;
};

export type AsaKeywordSuggestionSummaryDTO = {
    by_category: Partial<Record<AsaKeywordCategory, number>>;
    hidden_existing: number;
    total: number;
    with_decision: number;
};

export type AsaKeywordSuggestionsDTO = {
    competitors?: AsaCompetitorProgressDTO[];
    keywords: AsaKeywordSuggestionDTO[];
    meta: { pagination: { count: number; page: number; pages: number } } | null;
    preparation: AsaKeywordPreparationDTO;
    summary: AsaKeywordSuggestionSummaryDTO;
};

export type AsaChangeHistoryEntityRefDTO = {
    detail_id: string;
    entity_id: string;
    entity_name: null | string;
};

export type AsaChangeHistoryEventDTO = {
    campaign_group_id: string;
    changes_count: number;
    entities: AsaChangeHistoryEntityRefDTO[];
    entity_type: string;
    event_time: string;
    event_type: string;
    modified_by: null | string;
    transaction_id: string;
    user_type: string;
};

export type AsaFieldChangeDTO = {
    field: string;
    new_values: string[];
    old_values: string[];
};

export type AsaChangeHistoryDetailDTO = {
    campaign_group_id: string;
    changes: AsaFieldChangeDTO[];
    detail_id: string;
    entity_id: string;
    entity_metadata: Record<string, unknown>;
    entity_type: string;
    event_time: string;
    event_type: string;
    modified_by: null | string;
    user_type: string;
};

export type AsaChangeHistoryFieldEventDTO = {
    campaign_group_id: string;
    entity_id: string;
    entity_name: null | string;
    entity_type: string;
    event_time: string;
    event_type: string;
    field: string;
    modified_by: null | string;
    new_values: string[];
    old_values: string[];
    transaction_id: string;
    user_type: string;
};

export type AsaKeywordDuplicateInstanceDTO = {
    bid_amount: AsaMoney;
    cpp_ab_test_id: null | string;
    keyword_external_id: number;
    keyword_internal_id: string;
    linked_ad_group_external_id: number;
    linked_ad_group_internal_id: string;
    linked_ad_group_name: string;
    linked_campaign_external_id: number;
    linked_campaign_internal_id: string;
    linked_campaign_name: string;
    match_type: AsaKeywordMatchType;
};

export type AsaKeywordDuplicateGroupDTO = {
    ad_group_count: number;
    campaign_count: number;
    country: string;
    instances: AsaKeywordDuplicateInstanceDTO[];
    keyword_count: number;
    keyword_text: string;
    level: string;
    match_type: AsaKeywordMatchType | null;
    match_types_present: AsaKeywordMatchType[];
};

export type AsaKeywordDuplicatesDTO = {
    app_id: string;
    duplicates: AsaKeywordDuplicateGroupDTO[];
    mode: string;
    total_affected_keywords: number;
    total_duplicate_groups: number;
    truncated: boolean;
};

export type AsaKeywordAutopilotStatus
    = | 'dormant' | 'human_review' | 'learning' | 'paused' | 'provisional' | 'ramp' | 'working';

export type AsaKeywordAutopilotDecisionSeverity = 'action' | 'alert' | 'info';

export type AsaKeywordAutopilotDecisionDTO = {
    bid_from: null | string;
    bid_to: null | string;
    check_code: string;
    keyword_id: string;
    kind: string;
    occurred_at: string;
    operation_id: null | string;
    payload: Record<string, number>;
    run_kind: string;
    severity: AsaKeywordAutopilotDecisionSeverity;
    status_from: AsaKeywordAutopilotStatus | null;
    status_to: AsaKeywordAutopilotStatus | null;
    text: { client_visible: boolean; decision: string; saw: string; title: string; why: string };
    window: string;
};

export type AsaKeywordAutopilotKeywordDTO = {
    ad_group_internal_id: string;
    adam_id: number;
    apple_bid: null | string;
    apple_status: null | string;
    campaign_internal_id: string;
    cap: null | string;
    country: string;
    currency: null | string;
    disabled_reason: null | string;
    enabled: boolean;
    enrolled_at: string;
    final_target_cpp: null | string;
    internal_id: string;
    last_daily_at: null | string;
    last_decision: AsaKeywordAutopilotDecisionDTO | null;
    last_tick_at: null | string;
    match_type: null | string;
    paused_at: null | string;
    paused_code: null | string;
    retry_eligible_at: null | string;
    source: string;
    status: AsaKeywordAutopilotStatus;
    target_cpp: null | string;
    target_source: 'client' | 'enrollment';
    targeting_keyword_internal_id: string;
    text: null | string;
    tier: null | string;
    updated_at: string;
};

export type AsaKeywordAutopilotEpochDTO = {
    bid: string;
    changed_by: null | string;
    ended_on: string;
    installs: number;
    mature_trials: number;
    matured_paid: number;
    operation_id: null | string;
    spend: string;
    started_on: string;
    taps: number;
    trials: number;
};

export type AsaKeywordAutopilotCardDTO = {
    attempt_no: number;
    cr1_prior: null | number;
    cr2_prior: null | number;
    cr3_country: null | number;
    current_epoch: AsaKeywordAutopilotEpochDTO | null;
    keyword: AsaKeywordAutopilotKeywordDTO;
    maturity_days: null | number;
    recent_decisions: AsaKeywordAutopilotDecisionDTO[];
    stats_from: null | string;
    test_days: null | number;
    test_window_start: null | string;
    window_until: null | string;
};

export type AsaKeywordAutopilotEnrollmentDTO = {
    ad_group_internal_id: string;
    adam_id: number;
    asa_company_id: string;
    campaign_internal_id: string;
    cap: null | string;
    country: string;
    cr1_prior: null | number;
    cr2_prior: null | number;
    cr3_country: null | number;
    currency: null | string;
    disabled_reason: null | string;
    enabled: boolean;
    internal_id: string;
    maturity_days: null | number;
    source: string;
    status: AsaKeywordAutopilotStatus;
    target_cpp: null | string;
    targeting_keyword_internal_id: string;
    test_days: null | number;
    tier: null | string;
};

export type AsaKeywordAutopilotDecisionFeedDTO = {
    has_more: boolean;
    items: AsaKeywordAutopilotDecisionDTO[];
    limit: number;
    offset: number;
};

export type AsaKeywordAutopilotReportDayDTO = {
    bid: string;
    cpt: null | string;
    day: string;
    direct_paid: number;
    expected_cpp: null | string;
    impressions: number;
    installs: number;
    spend: string;
    taps: number;
    trials: number;
};

export type AsaKeywordAutopilotReportKeywordDTO = {
    apple: {
        bid: null | string;
        bid_currency: null | string;
        data_fresh_through: null | string;
        deleted: boolean | null;
        external_id: null | number;
        match_type: null | string;
        status: null | string;
        text: null | string;
    };
    cohort_daily: { day: string; mature_trials: number; matured_paid: number }[];
    daily: AsaKeywordAutopilotReportDayDTO[];
    decisions: AsaKeywordAutopilotDecisionDTO[];
    epochs: AsaKeywordAutopilotEpochDTO[];
    outcome: {
        bid: null | string;
        decisions: number;
        last_decision_at: null | string;
        paused_code: null | string;
        status: AsaKeywordAutopilotStatus;
        tier: null | string;
        window_installs: number;
        window_matured_paid: number;
        window_spend: string;
        window_taps: number;
        window_trials: number;
    };
    state: {
        ad_group_internal_id: string;
        adam_id: number;
        attempt_no: number;
        campaign_internal_id: string;
        cap: null | string;
        confirmed_bid: null | string;
        country: string;
        cr1_prior: null | number;
        cr2_prior: null | number;
        cr3_country: null | number;
        currency: null | string;
        disabled_reason: null | string;
        enabled: boolean;
        enrolled_at: string;
        enrolled_by: null | string;
        internal_id: string;
        last_daily_at: null | string;
        last_tick_at: null | string;
        maturity_days: null | number;
        paused_at: null | string;
        paused_code: null | string;
        source: string;
        stats_from: null | string;
        status: AsaKeywordAutopilotStatus;
        target_cpp: null | string;
        targeting_keyword_internal_id: string;
        test_days: null | number;
        test_window_start: null | string;
        tier: null | string;
        window_until: null | string;
    };
};

export type AsaKeywordAutopilotReportDTO = {
    company: Record<string, unknown>;
    keywords: AsaKeywordAutopilotReportKeywordDTO[];
};

export type AsaKeywordAutopilotUnenrolledDTO = {
    keyword_id: string;
    unenrolled: true;
};

export type AsaBudgetAutopilotMode = 'dry_run' | 'live';

export type AsaAutopilotAppModeDTO = {
    adam_id: number;
    mode: AsaBudgetAutopilotMode;
    updated_at: null | string;
    updated_by: null | string;
};

export type AsaKeywordAutopilotSettingsDTO = {
    apps: AsaAutopilotAppModeDTO[];
    dry_run: boolean;
    effective_enabled: boolean;
    enabled: boolean;
    live_available: boolean;
    mode: AsaBudgetAutopilotMode;
    settings_updated_at: null | string;
    settings_updated_by: null | string;
};

export type AsaBudgetAutopilotStatusDTO = {
    apps: AsaAutopilotAppModeDTO[];
    dry_run: boolean;
    effective_enabled: boolean;
    enabled: boolean;
    enrolled: boolean;
    excluded_campaigns: number;
    fronts_summary: Record<string, unknown> | null;
    last_run: Record<string, unknown> | null;
    live_available: boolean;
    mode: AsaBudgetAutopilotMode;
    next_guard_check_at: null | string;
    next_run_at: null | string;
    open_decisions: { planned: number; retry_wait: number; sending: number };
    settings_updated_at: null | string;
    settings_updated_by: null | string;
    spend_guard_alert: Record<string, unknown> | null;
};

export type AsaBudgetAutopilotFrontDTO = {
    adam_id: number;
    campaign_group_id: null | string;
    campaign_group_name: null | string;
    campaign_id: string;
    campaign_name: null | string;
    country_or_region: null | string;
    cpp: null | string;
    currency: null | string;
    daily_budget: null | string;
    data_fresh_through: null | string;
    epoch_started_at: null | string;
    excluded: Record<string, unknown> | null;
    front_type: string;
    monthly_budget: null | string;
    payers: null | number;
    pending_change: Record<string, unknown> | null;
    shrink_state: string;
    skip_kind: null | string;
    spend: null | string;
    status: null | string;
    target_cpp: null | string;
    test_estimate: Record<string, unknown> | null;
};

export type AsaBudgetAutopilotFrontsDTO = {
    items: AsaBudgetAutopilotFrontDTO[];
};

export type AsaBudgetAutopilotClientTargetDTO = {
    adam_id: number;
    country_or_region: string;
    currency: string;
    set_at: string;
    target_cpp: string;
};

export type AsaBudgetAutopilotCandidateRowDTO = {
    adam_id: number;
    client_target_cpp: null | string;
    country_or_region: string;
    cpp: null | string;
    currency: null | string;
    eligible_campaign_count: number;
    eligible_keyword_count: number;
    payers: number;
    spend: string;
    target_cpp: null | string;
    target_cpp_reason: 'c_revised' | 'economics_unavailable' | 'no_exchange_rate' | 'no_funnel' | 'thin_cohort' | null;
};

export type AsaBudgetAutopilotCandidateCampaignDTO = {
    adam_id: number;
    campaign_id: string;
    campaign_name: null | string;
    campaign_type: null | string;
    country_or_region: null | string;
    cpp: null | string;
    currency: null | string;
    daily_budget: null | string;
    eligible: boolean;
    excluded: Record<string, unknown> | null;
    mixed_roles?: boolean;
    mixed_roles_reasons?: ('broad_keywords' | 'search_match')[];
    monthly_budget: null | string;
    payers: null | number;
    skip_kind: null | string;
    spend: null | string;
};

export type AsaBudgetAutopilotCandidatesDTO = {
    campaigns: AsaBudgetAutopilotCandidateCampaignDTO[];
    data_complete_through: string;
    rows: AsaBudgetAutopilotCandidateRowDTO[];
};

export type AsaKeywordAutopilotEligibilityReason
    = | 'already_enrolled' | 'app_not_linked' | 'autopilot_disabled' | 'company_limit_reached' | 'country_required'
        | 'economics_unavailable' | 'maximize_conversions' | 'multi_country' | 'not_found' | 'not_search_results';

export type AsaKeywordAutopilotEligibilityDTO = {
    items: {
        company_connected: null | number;
        company_limit: null | number;
        default_cap: null | string;
        eligible: boolean;
        reason: AsaKeywordAutopilotEligibilityReason | null;
        suggested_start_bid: null | string;
        targeting_keyword_internal_id: string;
    }[];
};

export type AsaKeywordEnrollmentOperationStatus = 'failed' | 'queued' | 'running' | 'succeeded';

export type AsaKeywordEnrollmentOperationSummaryDTO = {
    company_limit: number;
    connected_total: number;
    considered: number;
    enrolled: number;
    ranked_without_spend: number;
    skipped: Record<string, number>;
};

export type AsaKeywordEnrollmentOperationDTO = {
    created_at: string;
    finished_at: null | string;
    operation_id: string;
    scope_id: string;
    scope_type: 'ad_group' | 'campaign';
    started_at: null | string;
    status: AsaKeywordEnrollmentOperationStatus;
    summary: AsaKeywordEnrollmentOperationSummaryDTO | null;
};

type AsaBudgetAutopilotCampaignRef = {
    adam_id: null | number;
    campaign_group_id: null | string;
    campaign_id: string;
    campaign_name: null | string;
    country_or_region: null | string;
};

export type AsaBudgetAutopilotDecisionDTO = {
    adam_id: null | number;
    apply_status: null | string;
    attempt_count: number;
    budget_change: {
        campaign_monthly_from: null | string;
        campaign_monthly_to: null | string;
        currency: null | string;
        receiver_monthly_from: null | string;
        receiver_monthly_to: null | string;
    } | null;
    campaign: AsaBudgetAutopilotCampaignRef | null;
    created_at: string;
    deadline_at: null | string;
    decision_id: string;
    decision_kind: string;
    execution_status: string;
    last_error_code: null | string;
    max_attempts: number;
    mode: AsaBudgetAutopilotMode;
    needs_attention: boolean;
    next_attempt_at: null | string;
    receiver_campaign: AsaBudgetAutopilotCampaignRef | null;
    run_id: null | string;
    run_week: null | string;
    scope: string;
    severity: string;
    spend_guard: Record<string, unknown> | null;
    text: { decision: string; saw: string; title: string; why: string };
};

export type AsaBudgetAutopilotDecisionFeedDTO = {
    has_more: boolean;
    items: AsaBudgetAutopilotDecisionDTO[];
    limit: number;
    offset: number;
};

export type AsaBudgetAutopilotIncludedDTO = {
    campaign_id: string;
    included: true;
};

// Budget advisor (`asa budget-advisor`): the daily stored advice of the company, applied or dismissed by a person.
// Money of the screen (forks, spend_30d_usd, *_usd) is USD; daily budgets and variants are in the campaign currency.

export type AsaBudgetAdvisorKind = 'add' | 'check' | 'early' | 'move';
export type AsaBudgetAdvisorStatus = 'applied' | 'applying' | 'dismissed' | 'expired' | 'open' | 'partial';
export type AsaBudgetAdvisorConfidence = 'high' | 'low' | 'medium';
export type AsaBudgetAdvisorVariantId = 'custom' | 'move' | 'step_20' | 'step_40';
export type AsaBudgetAdvisorState = 'no_adapty_revenue' | 'no_recommendations' | 'not_enough_data' | 'ready';

export type AsaBudgetAdvisorFork = { high: number; low: number; mid: number };

export type AsaBudgetAdvisorHeadline = {
    check: { campaigns: number; spend_30d_usd: number };
    from_add: AsaBudgetAdvisorFork & { campaigns: number; extra_spend_month_usd: AsaBudgetAdvisorFork };
    from_move: AsaBudgetAdvisorFork & { campaigns: number };
    installs_uplift_month?: AsaBudgetAdvisorFork | null;
    revenue_uplift_month_usd: AsaBudgetAdvisorFork;
};

export type AsaBudgetAdvisorYardstick = {
    index: null | number;
    metric: 'average' | 'cpa' | 'cpp' | 'roas';
    scope: null | string;
    source: string;
    value: null | number;
};

export type AsaBudgetAdvisorCampaignRow = {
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
    yardstick?: AsaBudgetAdvisorYardstick | null;
    zone: string;
};

export type AsaBudgetAdvisorCompanyApp = {
    adam_id: string;
    counts?: { add: number; check: number; early: number; move: number } | null;
    headline?: AsaBudgetAdvisorHeadline | null;
    name: string;
    spend_30d_usd: number;
};

export type AsaBudgetAdvisorTarget = {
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

export type AsaBudgetAdvisorSummaryDTO = {
    benchmarks: Record<string, unknown> | null;
    budget_history: { days: number; source: string; unavailable_campaign_groups: string[] };
    campaigns: AsaBudgetAdvisorCampaignRow[];
    company: { apps: AsaBudgetAdvisorCompanyApp[]; id: string; title: null | string };
    computed_at: null | string;
    counts: { count: number; kind: AsaBudgetAdvisorKind; status: AsaBudgetAdvisorStatus }[];
    headline: AsaBudgetAdvisorHeadline;
    past_raises: Record<string, unknown>;
    period: { data_as_of: string; end: string; start: string };
    schema: string;
    state: AsaBudgetAdvisorState;
    targets?: AsaBudgetAdvisorTarget[];
};

export type AsaBudgetAdvisorWeakCountry = {
    country: string;
    gap_usd: null | number;
    roas_predicted: number;
    spend_usd: number;
};

export type AsaBudgetAdvisorWhyWeak = {
    countries: AsaBudgetAdvisorWeakCountry[];
    countries_total: number;
    type: string;
};

export type AsaBudgetAdvisorAddBlock = {
    campaign_id: string;
    confidence: AsaBudgetAdvisorConfidence;
    early_next_step: boolean;
    reasons: string[];
    recommended_step: number;
    steps: Record<string, unknown>[];
};

export type AsaBudgetAdvisorMoveBlock = {
    campaign_id: string;
    gap_month_usd: null | number;
    installs_month?: AsaBudgetAdvisorFork | null;
    lost_month_usd: number;
    move_usd_day: number;
    new_daily_budget: number;
    revenue_month_usd: AsaBudgetAdvisorFork;
    to_campaign_id: string;
    to_new_daily_budget: number;
    why: AsaBudgetAdvisorWhyWeak;
};

export type AsaBudgetAdvisorCheckBlock = {
    campaign_id: string;
    gap_month_usd: null | number;
    suggested_daily_budget?: null | number;
    why: AsaBudgetAdvisorWhyWeak;
};

export type AsaBudgetAdvisorEarlyBlock = {
    campaign_id: string;
    paid: number;
    paid_at_benchmark: null | number;
    paid_expected: number;
    trials: number;
    trials_open: number;
    verdict: 'average' | 'strong' | 'too_little_data' | 'weak';
};

export type AsaBudgetAdvisorCard = {
    add?: AsaBudgetAdvisorAddBlock[];
    campaigns: AsaBudgetAdvisorCampaignRow[];
    check?: AsaBudgetAdvisorCheckBlock[];
    early?: AsaBudgetAdvisorEarlyBlock[];
    move?: AsaBudgetAdvisorMoveBlock[];
};

export type AsaBudgetAdvisorVariant = {
    daily_budget: string;
    extra_spend_month_usd?: AsaBudgetAdvisorFork | null;
    receiver_daily_budget?: null | string;
    revenue_month_usd: AsaBudgetAdvisorFork;
    variant_id: AsaBudgetAdvisorVariantId;
};

export type AsaBudgetAdvisorRecommendationDTO = {
    adam_id: number;
    campaign_external_id: number;
    campaign_group_internal_id: string;
    campaign_internal_id: string;
    card: AsaBudgetAdvisorCard;
    closed_reason: null | string;
    confidence: AsaBudgetAdvisorConfidence | null;
    currency: string;
    daily_budget: string;
    expires_at: null | string;
    is_applicable: boolean;
    kind: AsaBudgetAdvisorKind;
    not_applicable_reason: 'advice_only' | 'cross_currency' | null;
    receiver_campaign_external_id: null | number;
    receiver_campaign_internal_id: null | string;
    receiver_daily_budget: null | string;
    recommendation_id: string;
    refreshed_at: null | string;
    resolved_at: null | string;
    status: AsaBudgetAdvisorStatus;
    variants: AsaBudgetAdvisorVariant[];
};

export type AsaBudgetAdvisorRecommendationsDTO = {
    data: AsaBudgetAdvisorRecommendationDTO[];
};

export type AsaBudgetAdvisorActionLeg = {
    campaign_internal_id: string;
    currency: string;
    daily_budget_after: string;
    daily_budget_before: string;
    error_code?: null | string;
    outcome?: 'applied' | 'not_sent' | 'refused' | 'unknown' | null;
    role: 'donor' | 'receiver';
};

export type AsaBudgetAdvisorActionRule = {
    ends_on: string;
    role: 'ladder' | 'revert' | 'season_return';
    rule_id: string;
};

export type AsaBudgetAdvisorFollowupWindow = {
    capped_days: number;
    end: string;
    installs: number;
    paid: number;
    revenue_usd: string;
    spend: string;
    start: string;
};

export type AsaBudgetAdvisorFollowupLeg = {
    after: AsaBudgetAdvisorFollowupWindow;
    baseline: AsaBudgetAdvisorFollowupWindow;
    campaign_external_id: number;
    campaign_internal_id: string;
    currency: string;
    daily_budget_after: string;
    daily_budget_before: string;
    role: 'donor' | 'receiver';
};

export type AsaBudgetAdvisorFollowup = {
    anchor_date: string;
    horizon: 'day_3' | 'day_7';
    is_applied: boolean;
    legs: AsaBudgetAdvisorFollowupLeg[];
};

export type AsaBudgetAdvisorActionDTO = {
    action_id: string;
    action_type: 'apply' | 'dismiss' | 'human_takeover' | 'rules_closed';
    actor_account_id: null | string;
    actor_cli_key: null | string;
    campaign_internal_id: string;
    comment: null | string;
    created_at: null | string;
    error_code: null | string;
    finished_at: null | string;
    has_insurance: boolean;
    has_season_return: boolean;
    kind: AsaBudgetAdvisorKind;
    legs: AsaBudgetAdvisorActionLeg[];
    reason: null | string;
    receiver_campaign_internal_id: null | string;
    recommendation_id: string;
    rules: AsaBudgetAdvisorActionRule[];
    status: 'applied' | 'applying' | 'dismissed' | 'failed' | 'partial';
    variant: AsaBudgetAdvisorVariantId | null;
    via: 'cli' | 'dashboard' | 'system';
};

export type AsaBudgetAdvisorManager = {
    campaign_internal_id: string;
    kind: 'ab_test' | 'automation_lock' | 'budget_autopilot' | 'rule';
    name?: null | string;
    rule_id?: null | string;
};

export type AsaBudgetAdvisorRecommendationDetailDTO = {
    followup_3d?: AsaBudgetAdvisorFollowup | null;
    followup_7d?: AsaBudgetAdvisorFollowup | null;
    last_action?: AsaBudgetAdvisorActionDTO | null;
    managed_by: AsaBudgetAdvisorManager[];
    recommendation: AsaBudgetAdvisorRecommendationDTO;
    rule_templates?: Record<string, unknown>[];
};

export type AsaBudgetAdvisorApplyResultDTO = {
    action: AsaBudgetAdvisorActionDTO;
    errors: { campaign_internal_id: string; error_code: null | string }[];
    outcome: 'applied' | 'partial' | 'refused';
    recommendation: AsaBudgetAdvisorRecommendationDTO;
    rules?: { reason?: null | string; rule_ids: string[]; status: 'created' | 'failed' } | null;
    warnings: 'above_step_max'[];
};

/** A journal row; `--followups` adds the day-3 and day-7 follow-ups of its recommendation (null until written). */
export type AsaBudgetAdvisorJournalRowDTO = AsaBudgetAdvisorActionDTO & {
    followup_3d?: AsaBudgetAdvisorFollowup | null;
    followup_7d?: AsaBudgetAdvisorFollowup | null;
};
