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
