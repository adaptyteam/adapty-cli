// Hand-picked DTOs from the Adapty Developer API OpenAPI schema. Kept in
// lockstep with the server-side `portal.developer_api_context.domains.data_transfer_objects.resource_data.*` types.
//
// To refresh after a backend change, fetch the spec with:
//   curl -H 'Referer: /api/v1/developer/' http://localhost:8000/api/v1/swagger/schema/
// and update the affected definitions here.

export type ProductPeriod
    = | 'annual'
        | 'consumable'
        | 'lifetime'
        | 'monthly'
        | 'nonsubscriptions'
        | 'semiannual'
        | 'trimonthly'
        | 'two_months'
        | 'uncategorised'
        | 'weekly';

export type VendorProductDTO = {
    base_plan_id: null | string;
    id: null | string;
    product_id: null | string;
};

export type AppSummaryDTO = {
    id: string;
    sdk_key: null | string;
    title: string;
};

export type AppDetailDTO = {
    apple_bundle_id: null | string;
    google_bundle_id: null | string;
    id: string;
    platforms: string[];
    sdk_key: null | string;
    secret_key: null | string;
    title: string;
};

export type AppCreateRequestDTO = {
    apple_bundle_id?: null | string;
    google_bundle_id?: null | string;
    title: string;
};

export type AppUpdateRequestDTO = {
    apple_bundle_id?: null | string;
    google_bundle_id?: null | string;
    title?: null | string;
};

export type AccessLevelDTO = {
    id: string;
    sdk_id: string;
    title: null | string;
};

export type AccessLevelCreateRequestDTO = {
    sdk_id: string;
    title?: null | string;
};

export type AccessLevelUpdateRequestDTO = {
    title?: null | string;
};

export type ProductDTO = {
    access_level_id: string;
    id: string;
    offers_count: number;
    period: ProductPeriod;
    title: string;
    vendor_products: Record<string, VendorProductDTO>;
};

/** A product on a paywall, with the offer and the billing plan it is sold under. */
export type PaywallProductDTO = {
    billing_plan_id: null | string;
    fallback_offer_id: null | string;
    flow_product_id: null | string;
    offer_id: null | string;
    product_id: string;
};

/**
 * Read-only: `legacy_builder` when the paywall is set to use a legacy Paywall Builder, else `custom`. It follows the
 * builder setting, not a saved layout, and names no builder version.
 */
export type PaywallKind = 'custom' | 'legacy_builder';

/** One item of a paywall list: the list answer has no remote configs. */
export type PaywallSummaryDTO = {
    id: string;
    readonly kind: PaywallKind;
    /** One label or null. */
    label?: null | string;
    products: PaywallProductDTO[];
    title: string;
};

export type PaywallRemoteConfigDTO = {
    /** A JSON string. */
    data: string;
    locale: string;
};

export type PaywallDTO = {
    builder_screenshot_id: null | number;
    id: string;
    readonly kind: PaywallKind;
    /** One label or null, stored in lowercase. */
    label?: null | string;
    products: PaywallProductDTO[];
    remote_configs: PaywallRemoteConfigDTO[];
    screenshot_id: null | number;
    title: string;
    use_paywall_builder_v4: boolean;
    web_purchase_url: null | string;
};

/**
 * The update body: every field is required, and `null` is a value where the type says so. `kind` is not part of
 * it; a file from `get --json` still has it, and the server ignores it.
 */
export type PaywallWriteRequestDTO = Omit<PaywallDTO, 'id' | 'kind'>;

/** The create body: the fields after `products` are optional, and the API fills in `false`, `null` and `[]`. */
export type PaywallCreateRequestDTO = Partial<PaywallWriteRequestDTO> & Pick<PaywallWriteRequestDTO, 'products' | 'title'>;

/** Flow lifecycle status. Values come from the server-side `FlowStatus` enum (e.g. draft, dirty, published). */
export type FlowStatus = string;

export type FlowDTO = {
    id: string;
    /** One label or null, stored in lowercase. */
    label?: null | string;
    name: string;
    /** The live version; null when the flow was never published. */
    published_flow_version_id?: null | string;
    /** Optional: the flows-update (rename) response leaves status out. Read it from flows get. */
    status?: FlowStatus;
    updated_at: string;
};

export type FlowRemoteConfigDTO = {
    data: string;
    locale: string;
};

export type FlowConfigDTO = {
    config: Record<string, unknown>;
    /** Human message for a failed publication (raw passthrough from the flow version). */
    publication_error?: null | string;

    /** Publication lifecycle of the flow version: transforming|transformed|uploading|uploaded|published|failed. */
    publication_status?: string;
    remote_configs: FlowRemoteConfigDTO[];
    status: FlowStatus;

    /** Raw transform failure: a JSON issues payload or a summary string. Parse with `parseFlowPublicationError`. */
    transform_error?: null | string;
    // eslint-disable-next-line @stylistic/max-len -- FIXME if you see this
    /** Millisecond timestamp of the last content change; the value `expected_updated_at` is compared against on write. */
    updated_at: number;
};

/** `label`: a key that is not sent keeps the stored label, and null removes it. */
export type FlowWriteRequestDTO = {
    label?: null | string;
    name: string;
};

export type FlowConfigWriteRequestDTO = {
    config: Record<string, unknown>;
    /** Optimistic lock: the `updated_at` from a prior config read. Omit for last-write-wins. */
    expected_updated_at?: null | number;
    remote_configs: FlowRemoteConfigDTO[];
};

export type FlowConfigValidateRequestDTO = {
    config: Record<string, unknown>;
};

export type FlowConfigIssueDTO = {
    /** Machine code, relayed from the transformer; absent until it reports path-level diagnostics. */
    code?: null | string;
    message: string;
    /** Location of the issue; absent until the transformer reports path-level diagnostics. */
    path?: null | string;
    /** `error` in `issues`, `warning` in `warnings`. */
    severity: string;
};

export type FlowConfigValidationDTO = {
    /** Only the errors that block publishing; empty exactly when `valid` is true. */
    issues: FlowConfigIssueDTO[];
    valid: boolean;
    /**
     * The transformer's warnings, for a config it rejects (on the parts it read before it stopped) as for one it
     * accepts, then the Flow Builder schema findings (`schema_*`). They never change `valid`.
     */
    warnings: FlowConfigIssueDTO[];
};

export type MediaDTO = {
    id: number;
    name: string;
    /** Base64-encoded preview thumbnail; absent when no preview was generated. */
    preview_base64?: null | string;
    /**
     * The bytes of the sent file, before the server re-encodes it; the stored file can be smaller.
     * Absent on a server that does not send it.
     */
    size?: number;
    /** CDN URL to reference from a flow config. */
    url: string;
    /** Advice on an accepted upload, such as a heavy image; absent on a server that does not send it. */
    warnings?: MediaWarningDTO[];
};

export type MediaWarningDTO = {
    code: string;
    message: string;
    title: string;
};

export type SegmentDTO = {
    description: null | string;
    id: string;
    title: string;
};

export type SegmentFilterDTO = {
    field_name: string;
    operator: string;
    segment_filter_id: null | string;
    value_list: unknown[];
};

/** What `segments get`, `create` and `update` return; the list stays `SegmentDTO`. */
export type SegmentDetailDTO = SegmentDTO & {
    created_at: string;
    filters: SegmentFilterDTO[];
    profile_count: number;
    refresh_in_progress: boolean;
    updated_at: string;
};

export type SegmentFilterInput = {
    field_name: string;
    operator: string;
    value_list: unknown[];
};

export type SegmentWriteRequestDTO = {
    description?: string | undefined;
    filters: SegmentFilterInput[];
    title: string;
};

export type PlacementPaywallAudienceEntryDTO = {
    content_type: 'paywall';
    paywall_id: string;
    priority: number;
    segment_ids?: string[];
};

export type PlacementFlowAudienceEntryDTO = {
    content_type: 'flow';
    /** The flow must be `published` (not draft) — the backend returns 400 otherwise. */
    flow_id: string;
    priority: number;
    segment_ids?: string[];
};

/**
 * An audience that runs a regular A/B test: the running content of the audience is the test.
 * `ab_test_title` is read-only: the API ignores it on a write. Writing the same `ab_test_id` back
 * on the same segments keeps the test running; any other id or segment set starts or stops a test.
 */
export type PlacementABTestAudienceEntryDTO = {
    ab_test_id: string;
    ab_test_title?: string;
    content_type: 'ab_test' | 'flow_ab_test';
    priority: number;
    segment_ids?: string[];
};

/**
 * An audience that shows a crossplacement A/B test (`ab_test_id` is the parent test). Read-only:
 * the API ignores these entries on a write and keeps the stored ones.
 */
export type PlacementCrossABTestAudienceEntryDTO = {
    ab_test_id: string;
    ab_test_title?: string;
    content_type: 'cross_ab_test' | 'flow_cross_ab_test';
    priority: number;
    segment_ids?: string[];
};

export type PlacementAudienceEntryDTO
    = | PlacementABTestAudienceEntryDTO
        | PlacementCrossABTestAudienceEntryDTO
        | PlacementFlowAudienceEntryDTO
        | PlacementPaywallAudienceEntryDTO;

export type PlacementSummaryDTO = {
    developer_id: string;
    id: string;
    /**
     * Placement activation state: true = Live, false = Inactive.
     * Optional — the paywall placements list leaves it out.
     */
    is_active?: boolean;
    /**
     * Hidden placements are left out of the dashboard list by default and take no new A/B test; the SDK still
     * returns them. Written by `placements hide` and `placements unhide`, never by a create or an update.
     */
    is_hidden?: boolean;
    title: string;
    /** What the placement shows; null for a placement made without a type. */
    type?: 'flow' | 'onboarding' | 'paywall' | null;
};

export type PlacementDetailDTO = {
    audiences?: PlacementAudienceEntryDTO[];
    developer_id: string;
    id: string;
    /** Placement activation state: true = Live, false = Inactive. */
    is_active: boolean;
    /**
     * Hidden placements are left out of the dashboard list by default and take no new A/B test; the SDK still
     * returns them. Written by `placements hide` and `placements unhide`, never by a create or an update.
     */
    is_hidden?: boolean;
    title: string;
    /** What the placement shows; null for a placement made without a type. */
    type?: 'flow' | 'onboarding' | 'paywall' | null;
};

export type PlacementWriteRequestDTO = {
    audiences: null | PlacementAudienceEntryDTO[];
    developer_id: string;
    /** @deprecated use `audiences` */
    paywall_id: null | string;
    title: string;
};
