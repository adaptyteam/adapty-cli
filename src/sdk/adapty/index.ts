import { systemClock } from '../core/clock.js';
import { createHttp } from '../core/http/index.js';

import { abTests } from './ab-tests/index.js';
import { accessLevels } from './access-levels.js';
import { analytics } from './analytics/index.js';
import { apps } from './apps/index.js';
import { auth } from './auth/index.js';
import { crossAbTests } from './cross-ab-tests/index.js';
import { developerErrorParser } from './errors.js';
import { fallbacks } from './fallbacks.js';
import { feedback } from './feedback/index.js';
import { flows } from './flows.js';
import { fonts } from './fonts/index.js';
import { hypotheses } from './hypotheses/index.js';
import { migrations } from './migrations/index.js';
import { paywalls } from './paywalls.js';
import { placements } from './placements.js';
import { productGroups } from './product-groups/index.js';
import { productOffers } from './product-offers/index.js';
import { productPrices } from './product-prices/index.js';
import { products } from './products/index.js';
import { profiles } from './profiles/index.js';
import { refundSaver } from './refund-saver/index.js';
import { retentionMessaging } from './retention-messaging/index.js';
import { segments } from './segments.js';
import { stores } from './stores/index.js';
import { virtualCurrencies } from './virtual-currencies/index.js';

import type { AbTestsApi } from './ab-tests/index.js';
import type { AccessLevelsApi } from './access-levels.js';
import type { AnalyticsApi } from './analytics/index.js';
import type { AppsApi } from './apps/index.js';
import type { AuthApi } from './auth/index.js';
import type { CrossAbTestsApi } from './cross-ab-tests/index.js';
import type { FallbacksApi } from './fallbacks.js';
import type { FeedbackApi } from './feedback/index.js';
import type { FlowsApi } from './flows.js';
import type { FontsApi } from './fonts/index.js';
import type { HypothesesApi } from './hypotheses/index.js';
import type { MigrationApi } from './migrations/index.js';
import type { PaywallsApi } from './paywalls.js';
import type { PlacementsApi } from './placements.js';
import type { ProductGroupsApi } from './product-groups/index.js';
import type { ProductOffersApi } from './product-offers/index.js';
import type { ProductPricesApi } from './product-prices/index.js';
import type { ProductsApi } from './products/index.js';
import type { ProfilesApi } from './profiles/index.js';
import type { RefundSaverApi } from './refund-saver/index.js';
import type { RetentionMessagingApi } from './retention-messaging/index.js';
import type { SegmentsApi } from './segments.js';
import type { StoresApi } from './stores/index.js';
import type { VirtualCurrenciesApi } from './virtual-currencies/index.js';
import type { Clock } from '../core/clock.js';
import type { RetryAttempt } from '../core/http/index.js';

export { abTestStates, abTestTypes, stopContent } from './ab-tests/index.js';
export {
    finishedRateConversions,
    periodTypes,
    periodUnits,
    revenueBases,
    validateChart,
    validateCohort,
    validateConversion,
    validateFilterValues,
    validateFunnel,
    validateLtv,
    validateRetention,
} from './analytics/index.js';
export { platforms } from './apps/index.js';
export { offerPushStores, offerTypes } from './product-offers/index.js';
export { decideSave, isFailed, isPending, isSynced, storePrices, storesWritten } from './product-prices/index.js';
export { productPeriods, productStores, pushStores } from './products/index.js';
export { appStorePreferences, customPreferences, playStorePreferences, refundStores } from './refund-saver/index.js';
export { catalogPeriods, checkoutTemplates } from './stores/index.js';
export { developerErrorParser } from './errors.js';
export { sentiments } from './feedback/index.js';
export { predictReasons, probabilityReasons, pValueReasons, validateMetricsInput } from './metrics.js';
export { NO_ANSWER, toFactFilters } from './flow-funnel.js';
export {
    addLayoutRequest,
    deleteLayoutRequest,
    draftWriteRequest,
    layoutDevices,
    layoutPlatforms,
    layoutSizes,
    validateNewLayout,
} from './flow-draft.js';
export { findDraft, hasPublishedHistory, versionDate, versionPublication } from './flow-versions.js';
export { isMissingFlowConfig, isNeverPublished, requireWritableConfig } from './flows.js';
export { fontReferences, isFontReferenceIssue, refreshFlowFonts } from './flow-fonts.js';
export {
    ambiguousFamilies,
    faceRef,
    familiesOfFile,
    FontAnswerError,
    fontConflict,
    uploadChoices,
    validateUpdateFontFace,
} from './fonts/index.js';
export {
    dashboardOnlyActions,
    withHypothesisIds,
} from './hypotheses/index.js';
export type { ListAbTestsParams } from './ab-test-list.js';
export type {
    AbMetricsNode,
    AbTestDetail,
    AbTestMetricsDetail,
    AbTestMetricsRow,
    AbTestMetricsRows,
    AbTestMetricsTotal,
    AbTestPlacement,
    AbTestsApi,
    AbTestSummary,
    AbTestType,
    AbTestWriteInput,
    FlowArm,
    FlowArmView,
    PaywallArm,
    PaywallArmView,
    StartAbTestInput,
    StopAbTestInput,
} from './ab-tests/index.js';
export type { AccessLevel, AccessLevelList, AccessLevelsApi } from './access-levels.js';
export type {
    AnalyticsFilter,
    AnalyticsSegment,
    CatalogChart,
    CatalogOperation,
    CatalogOption,
    CatalogResponse,
    CatalogSegmentation,
    ChartInput,
    ChartResponse,
    CohortInput,
    CohortResponse,
    ConversionInput,
    ConversionResponse,
    FilterValue,
    FilterValuesInput,
    FilterValuesResponse,
    FunnelInput,
    FunnelResponse,
    LtvInput,
    LtvResponse,
    PeriodUnit,
    RetentionInput,
    RetentionResponse,
} from './analytics/index.js';
export type { AppDetail, AppsApi, AppSummary, CreateAppInput, UpdateAppInput } from './apps/index.js';
export type { AuthApi, IssuedToken } from './auth/index.js';
export type {
    CrossAbTestDetail,
    CrossAbTestFlow,
    CrossAbTestPaywall,
    CrossAbTestsApi,
    CrossAbTestSummary,
    CrossAbTestVariant,
} from './cross-ab-tests/index.js';
export type { Deletion } from './deletion.js';
export type { FallbackInput, FallbackPlatform, FallbacksApi } from './fallbacks.js';
export type { FeedbackApi, SendFeedbackInput, Sentiment } from './feedback/index.js';
export type {
    AnswerOptionReport,
    AnswerQuestionReport,
    AnswersBaseline,
    CatalogQuestion,
    FlowAnswersAnswer,
    FlowAnswersCatalogAnswer,
    FlowAnswersInput,
    FlowAnswersReport,
} from './flow-answers.js';
export type {
    AnswerFilter,
    FlowFunnel,
    FlowFunnelAnswer,
    FlowFunnelInput,
    FlowFunnelScreen,
    FlowFunnelSegment,
    FlowFunnelSplit,
    FlowFunnelStep,
    FlowOutcome,
} from './flow-funnel.js';
export type { RenderCapacity, RenderOrder, RenderPlatform, RenderResult } from './flow-renders.js';
export type {
    Flow,
    FlowConfig,
    FlowCopyChecklistItem,
    FlowCopyToApp,
    FlowRemoteConfig,
    FlowsApi,
    WriteFlowConfigInput,
} from './flows.js';
export type {
    FlowDraft,
    FlowDraftLayout,
    FlowDraftValidation,
    FlowDraftWrite,
    FlowDraftWriteRequest,
    NewLayoutInput,
} from './flow-draft.js';
export type { FlowFontRefresh, FontReferenceIssue } from './flow-fonts.js';
export type {
    AmbiguousFontFamily,
    FontConflict,
    FontConflictRefusal,
    FontFace,
    FontFaceRef,
    FontFamily,
    FontFamilyList,
    FontFamilyUsage,
    FontFamilyWriteResult,
    FontFile,
    FontsApi,
    FontUploadResult,
    FontUploadResultKind,
    FontWarning,
    LocatedFontFace,
    ReplaceFontFileInput,
    UpdateFontFaceInput,
    UploadChoice,
    UploadDecision,
} from './fonts/index.js';
export type {
    FlowVersionDetail,
    FlowVersionPreview,
    FlowVersionRow,
    FlowVersionState,
    ListFlowVersionsParams,
    RestoreFlowVersionInput,
} from './flow-versions.js';
export type {
    AcceptHypothesisInput,
    CreatedHypotheses,
    CreateHypothesesInput,
    HypothesesApi,
    Hypothesis,
    HypothesisCreateBody,
    HypothesisRows,
    HypothesisSummary,
    ListHypothesesParams,
    ProductFill,
} from './hypotheses/index.js';
export type { Paywall, PaywallsApi } from './paywalls.js';
export type {
    FilterValueNode,
    FilterValues,
    FlowMetricsRow,
    FlowMetricsRows,
    Metrics,
    MetricsInput,
    MetricsNode,
    MetricsTree,
    PaywallMetrics,
    PaywallMetricsNode,
    PaywallMetricsRows,
    PaywallMetricsTree,
    PlacementMetricsRows,
    PredictReason,
    ProbabilityReason,
    PValueReason,
} from './metrics.js';
export type {
    Action,
    ActionKind,
    AvailableFlow,
    CreateMigrationInput,
    Envelope,
    Issue,
    JsonSchema,
    Migration,
    MigrationApi,
    MigrationList,
    MigrationState,
    Progress,
    ResourceRef,
    Step,
    StepStatus,
    WizardError,
} from './migrations/index.js';
export type {
    CreateProductOfferInput,
    OfferPushError,
    OfferPushInput,
    OfferPushPreview,
    OfferPushResult,
    OfferType,
    PricePointRegion,
    PricePoints,
    PricePointsRequest,
    ProductOffer,
    ProductOffersApi,
    StoreOffer,
    UpdateProductOfferInput,
} from './product-offers/index.js';
export type { CreatedProductGroup, CreateProductGroupInput, ProductGroup } from './product-groups/index.js';
export type {
    PreviewPricesInput,
    PriceDifferenceRow,
    PricePreview,
    PriceRow,
    PriceRowError,
    PriceRowInput,
    PriceWriteRow,
    SaveDecision,
    StorePrice,
} from './product-prices/index.js';
export type {
    CreateProductInput,
    Product,
    ProductPeriod,
    ProductStore,
    PushProductInput,
    PushStore,
    StoreProduct,
    StoreProductList,
    UpdateProductInput,
} from './products/index.js';
export type {
    GetProfileOptions,
    ListProfilesOptions,
    ProfileAccessLevel,
    ProfileAccessLevels,
    ProfileAnswer,
    ProfileAttribution,
    ProfileCustomAttribute,
    ProfileDetail,
    ProfileDevice,
    ProfileEvent,
    ProfileList,
    ProfileListItem,
    ProfilesApi,
    ProfileSubscription,
    ProfileSubscriptionCommitment,
    SearchProfilesOptions,
} from './profiles/index.js';
export type {
    RefundMetrics,
    RefundPeriodInput,
    RefundRequest,
    RefundSaverPreferences,
    RefundSaverProfileSettings,
    RefundSaverReadiness,
    RefundSaverState,
    RefundSaverStores,
    RefundSaverSwitch,
    UpdateProfileSettingsInput,
    UpdateRefundSaverInput,
} from './refund-saver/index.js';
export type {
    ApiKeyInput,
    AppStoreCatalogItem,
    AppStoreConnection,
    AppStoreSettingsInput,
    AppStoreTestNotification,
    AppStoreWriteAnswer,
    CatalogIntro,
    CatalogItem,
    CatalogPeriod,
    CatalogPrice,
    CheckoutSettingsInput,
    CheckoutTemplate,
    FunnelfoxBillingCatalogItem,
    FunnelfoxBillingCheckoutSettings,
    FunnelfoxBillingConnection,
    GoogleKeyInput,
    PlayStoreCatalogItem,
    PlayStoreConnection,
    PlayStoreTestNotification,
    StoreCatalog,
    StoreCheck,
    StoreCheckResult,
    StoreConnectionStatus,
    StoreKeySetting,
    StoresApi,
    TestNotificationStatus,
    WrittenSetting,
} from './stores/index.js';
export type { PageParams, Paginated, Pagination } from './pagination.js';
export type { PlacementsApi } from './placements.js';
export type { SegmentsApi } from './segments.js';
export type {
    Adjustment,
    AdjustmentInput,
    Balance,
    Balances,
    CreateVirtualCurrencyInput,
    GrantExpires,
    GrantRule,
    LedgerPage,
    LedgerQuery,
    LedgerRow,
    MappingItem,
    ProfileAddress,
    UpdateVirtualCurrencyInput,
    UpsertedMappings,
    VirtualCurrenciesApi,
    VirtualCurrency,
    VirtualCurrencyDetail,
    VirtualCurrencyList,
    VirtualCurrencyMapping,
} from './virtual-currencies/index.js';

/** Exported because the adapter compares the resolved URL with it and warns when they differ. */
export const DEFAULT_ADAPTY_API_URL = 'https://api-admin.adapty.io/api/v1/developer';

/**
 * Narrower than HttpOptions on purpose: the transport seams (parseError, shouldRetry, the retry
 * policy, trailingSlash) are product knowledge, and two adapters overriding them would read the
 * same answers differently. What is left is what a consumer really owns.
 */
export type AdaptyOptions = {
    baseUrl?: string | undefined;
    clock?: Clock | undefined;
    fetch?: typeof globalThis.fetch | undefined;
    /** Whether a person is watching the caller, for the server's audit trail. */
    interactive?: boolean | undefined;
    onRetry?: ((info: RetryAttempt) => void) | undefined;
    signal?: AbortSignal | undefined;
    /** Without a token only auth is usable — that is how login builds the sdk. */
    token?: string | undefined;
    /** Comes from the adapter, so server logs can tell the CLI from an MCP server. */
    userAgent?: string | undefined;
};

export type Adapty = {
    abTests: AbTestsApi;
    accessLevels: AccessLevelsApi;
    analytics: AnalyticsApi;
    apps: AppsApi;
    auth: AuthApi;
    crossAbTests: CrossAbTestsApi;
    fallbacks: FallbacksApi;
    feedback: FeedbackApi;
    flows: FlowsApi;
    fonts: FontsApi;
    hypotheses: HypothesesApi;
    migrations: MigrationApi;
    paywalls: PaywallsApi;
    placements: PlacementsApi;
    productGroups: ProductGroupsApi;
    productOffers: ProductOffersApi;
    productPrices: ProductPricesApi;
    products: ProductsApi;
    profiles: ProfilesApi;
    refundSaver: RefundSaverApi;
    retentionMessaging: RetentionMessagingApi;
    segments: SegmentsApi;
    stores: StoresApi;
    virtualCurrencies: VirtualCurrenciesApi;
};

/**
 * Who is calling, on every request of both clients: `User-Agent` says which program, section 3's
 * `X-Adapty-Interactive` says whether a person is watching it. Both are claims a client makes about
 * itself, so the server may log them and choose a format by them, never grant anything on them.
 */
const callerHeaders = (options: AdaptyOptions): Record<string, string> | undefined => {
    const headers: Record<string, string> = {};

    if (options.userAgent !== undefined) {
        headers['user-agent'] = options.userAgent;
    }

    // Sent as `false` too: "nobody was watching" is the half of the audit trail that matters.
    if (options.interactive !== undefined) {
        headers['x-adapty-interactive'] = String(options.interactive);
    }

    return Object.keys(headers).length === 0 ? undefined : headers;
};

/** The assembly point of the developer API: one transport, resources on top of it. */
export const createAdapty = (options: AdaptyOptions = {}): Adapty => {
    const transport = {
        baseUrl: options.baseUrl ?? DEFAULT_ADAPTY_API_URL,
        clock: options.clock,
        fetch: options.fetch,
        headers: callerHeaders(options),
        onRetry: options.onRetry,
        parseError: developerErrorParser,
        signal: options.signal,
        token: options.token,
    };

    const http = createHttp(transport);

    // Same host, same token, another service: /migrations is proxied through to the Wizard
    // Service, which is not Django and answers 404 to the trailing slash the rest of this API
    // requires. One client per convention, so neither resource has to remember the other's.
    const wizard = createHttp({ ...transport, trailingSlash: false });

    return {
        abTests: abTests(http),
        accessLevels: accessLevels(http),
        analytics: analytics(http),
        apps: apps(http),
        auth: auth(http),
        crossAbTests: crossAbTests(http),
        fallbacks: fallbacks(http),
        feedback: feedback(http),
        flows: flows(http, options.clock ?? systemClock),
        fonts: fonts(http),
        hypotheses: hypotheses(http),
        // The clock is a dependency here too, not only in the transport: `waitFor` sleeps
        // between polls, and a test must be able to do that instantly.
        migrations: migrations(wizard, options.clock ?? systemClock),
        paywalls: paywalls(http),
        placements: placements(http),
        productGroups: productGroups(http),
        productOffers: productOffers(http),
        productPrices: productPrices(http, options.clock ?? systemClock),
        products: products(http),
        profiles: profiles(http),
        refundSaver: refundSaver(http),
        retentionMessaging: retentionMessaging(http),
        segments: segments(http),
        stores: stores(http),
        virtualCurrencies: virtualCurrencies(http),
    };
};
