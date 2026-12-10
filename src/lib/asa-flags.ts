import { Flags } from '@oclif/core';

import { CPT_BID_TYPES, KEYWORD_MATCH_TYPES, NEGATE_TYPES } from './asa-keyword-action.js';
import { describeListedError } from './errors.js';
import { isValidUuid } from './flags.js';

import type { QueryParams } from './api-client.js';
import type {
    AsaBudgetAdvisorActionLeg,
    AsaBudgetAdvisorCard,
    AsaBudgetAdvisorFollowup,
    AsaBudgetAdvisorFollowupWindow,
    AsaBudgetAdvisorFork,
    AsaBudgetAdvisorManager,
    AsaBudgetAdvisorRecommendationDTO,
    AsaBudgetAdvisorVariant,
    AsaLocInvoiceDetails,
    AsaMoney,
    AsaMutationError,
} from './asa-schemas.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_REGEX = /^\d+(\.\d{1,6})?$/;
const DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;
const MS_PER_DAY = 86_400_000;
const FEED_DEFAULT_WINDOW_DAYS = 7;
const FEED_MAX_OFFSET = 10_000;

export const MAX_BULK_ITEMS = 100;
export const MAX_BY_DAYS = 16;
export const ASA_METRIC_ENTITIES = ['ad', 'ad-group', 'campaign', 'keyword'];
export const ASA_GROUP_BY_DIMENSIONS = ['country', 'day', 'month', 'quarter', 'week', 'year'];

export const asaPaginationFlags = {
    'page': Flags.integer({
        default: 1,
        description: 'Page number',
        min: 1,
    }),
    'page-size': Flags.integer({
        default: 100,
        description: 'Items per page (max 1000); prefer one big page over a pagination loop',
        max: 1000,
        min: 1,
    }),
};

export const byDaysFlag = {
    'by-days': Flags.integer({
        description: 'Renewal window in days for cohort metrics, repeatable; omit for the dashboard defaults',
        multiple: true,
    }),
};

// eslint-disable-next-line @typescript-eslint/require-await -- FIXME if you see this
export async function parseDate(input: string): Promise<string> {
    if (!DATE_REGEX.test(input)) {
        throw new Error('Dates must be written as YYYY-MM-DD.');
    }

    return input;
}

export function isRealDay(day: string): boolean {
    const parsed = new Date(`${day}T00:00:00Z`);

    return DATE_REGEX.test(day) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export const periodFlags = {
    'date-from': Flags.string({
        description: 'Start of the reporting period (YYYY-MM-DD), defaults to today',
        parse: parseDate,
    }),
    'date-to': Flags.string({
        description: 'End of the reporting period (YYYY-MM-DD), defaults to today',
        parse: parseDate,
    }),
};

// eslint-disable-next-line @typescript-eslint/require-await -- FIXME if you see this
async function parseId(input: string): Promise<string> {
    if (!isValidUuid(input)) {
        throw new Error('Ids are the UUIDs printed by the matching list command.');
    }

    return input;
}

function idFilter(entity: string) {
    return Flags.string({ description: `Keep only rows in this ${entity}; repeatable`, multiple: true, parse: parseId });
}

const searchFilter = { search: Flags.string({ description: 'Case-insensitive substring match on the name' }) };

export const assetScopeFlags = {
    'app': idFilter('app'),
    'campaign-group': idFilter('campaign group'),
};

export const orgScopeFlags = { ...assetScopeFlags, ...searchFilter };

export const campaignScopeFlags = { ...orgScopeFlags, campaign: idFilter('campaign') };

export const adGroupScopeFlags = { ...campaignScopeFlags, 'ad-group': idFilter('ad group') };

export const adScopeFlags = {
    'ad-group': idFilter('ad group'),
    'campaign': idFilter('campaign'),
    'campaign-group': idFilter('campaign group'),
    ...searchFilter,
};

export const metricsScopeFlags = {
    'ad-group': idFilter('ad group'),
    'app': idFilter('app'),
    'campaign': idFilter('campaign'),
};

export function metricsScopeBody(flags: {
    'ad-group'?: string[] | undefined;
    'app'?: string[] | undefined;
    'campaign'?: string[] | undefined;
}) {
    return {
        ...(flags['ad-group'] === undefined ? {} : { ad_group_id: flags['ad-group'] }),
        ...(flags.app === undefined ? {} : { app_id: flags.app }),
        ...(flags.campaign === undefined ? {} : { campaign_id: flags.campaign }),
    };
}

export const statusFilter = (options: string[]) => ({
    status: Flags.string({ description: 'Keep only rows in this state', options }),
});

type ScopeFlags = {
    'ad-group'?: string[] | undefined;
    'app'?: string[] | undefined;
    'campaign'?: string[] | undefined;
    'campaign-group'?: string[] | undefined;
    'live-only'?: boolean | undefined;
    'overlap-only'?: boolean | undefined;
    'search'?: string | undefined;
    'status'?: string | undefined;
};

export function scopeParams(flags: ScopeFlags): QueryParams {
    return {
        ad_group_id: flags['ad-group'],
        app_id: flags.app,
        campaign_group_id: flags['campaign-group'],
        campaign_id: flags.campaign,
        live_only: flags['live-only'] ? 'true' : undefined,
        overlap_only: flags['overlap-only'] ? 'true' : undefined,
        search: flags.search,
        status: flags.status,
    };
}

export const scheduleFlags = {
    'end-time': Flags.string({ description: 'Schedule end (YYYY-MM-DD)', parse: parseDate }),
    'start-time': Flags.string({ description: 'Schedule start (YYYY-MM-DD), defaults to today', parse: parseDate }),
};

export const pricingModelFlag = {
    'pricing-model': Flags.string({
        default: 'CPC',
        description: 'Pricing model; Apple requires one on every ad group',
        options: ['CPC', 'CPM'],
    }),
};

export function startOfDayUtc(date: string | undefined): string | undefined {
    return date === undefined ? undefined : `${date}T00:00:00Z`;
}

export function todayUtc(): string {
    return new Date().toISOString().slice(0, 10);
}

export function periodParams(flags: {
    'date-from'?: string | undefined;
    'date-to'?: string | undefined;
}): Record<string, string> {
    const params: Record<string, string> = {};

    if (flags['date-from']) {
        params.date_from = flags['date-from'];
    }

    if (flags['date-to']) {
        params.date_to = flags['date-to'];
    }

    return params;
}

// eslint-disable-next-line @typescript-eslint/require-await -- FIXME if you see this
async function parseMoney(input: string): Promise<string> {
    if (!MONEY_REGEX.test(input)) {
        throw new Error('Amounts must be plain numbers, e.g. 50 or 12.50.');
    }

    return input;
}

export function moneyFlag(description: string, opts: { required?: boolean } = {}) {
    return Flags.string({
        description: `${description} (amount, e.g. 50 or 12.50)`,
        parse: parseMoney,
        ...(opts.required === undefined ? {} : { required: opts.required }),
    });
}

export const CAMPAIGN_TYPES = ['Brand', 'Competitor', 'Custom', 'Discovery', 'Generic', 'Max Conversions'];

export const campaignTypeFlag = Flags.string({
    description:
    'Adapty label that tells the autopilot the role of the campaign; it is not sent to Apple and is not the Apple ad channel type',
    options: CAMPAIGN_TYPES,
});

export const currencyFlag = {
    currency: Flags.string({
        description:
      'Currency code for the amounts in this call; omit to use the currency of the campaign group (the server rejects a mismatch)',
    }),
};

// Params of the add-as-keyword-to action, shared by `automations create` and `automations update`.
// The API picks the params variant by shape, so which of these apply depends on the rule's
// operate_with: --negate/--no-negate/--skip-enable-duplicates are search-term only,
// --pause-original is targeting-keyword only. See lib/asa-keyword-action.ts.
export const addKeywordActionFlags = {
    'cpt-bid': Flags.string({
        description:
      'cpt_bid.value: the bid itself with --cpt-bid-type set_to, or a percent markup on the entity bid with '
      + 'search_term_current_cpt / keyword_current_bid; not accepted with ad_group_default_bid',
        parse: parseMoney,
    }),
    'cpt-bid-type': Flags.string({
        description: 'Where the bid of the created keyword comes from; the API has no default',
        options: CPT_BID_TYPES,
    }),
    'match-type': Flags.string({
        description: 'Match type of the created keyword; the API has no default',
        options: KEYWORD_MATCH_TYPES,
    }),
    'negate': Flags.string({
        description: 'Also add the search term as a negative keyword at this level (search-term rules)',
        exclusive: ['no-negate'],
        options: NEGATE_TYPES,
    }),
    'no-negate': Flags.boolean({
        description: 'Leave no negative keyword behind (search-term rules)',
        exclusive: ['negate'],
    }),
    'pause-original': Flags.boolean({
        allowNo: true,
        description: 'Pause the source keyword in its own ad group (targeting-keyword rules)',
    }),
    'skip-enable-duplicates': Flags.boolean({
        allowNo: true,
        description: 'Skip a keyword that already exists in the target ad group instead of enabling it (search-term rules)',
    }),
    'target-ad-group': Flags.string({
        description: 'Ad group the keyword is added to (UUID), repeatable; a rule without one does nothing',
        multiple: true,
        parse: parseId,
    }),
};

async function parsePositiveDecimal(input: string): Promise<string> {
    await parseMoney(input);

    if (!/[1-9]/.test(input)) {
        throw new Error('Amounts must be positive, e.g. 50 or 12.50.');
    }

    return input;
}

export function positiveDecimalFlag(description: string, opts: { required?: boolean } = {}) {
    return Flags.string({
        description: `${description} (positive number, e.g. 50 or 12.50)`,
        parse: parsePositiveDecimal,
        ...(opts.required === undefined ? {} : { required: opts.required }),
    });
}

export const feedWindowFlags = {
    'date-from': Flags.string({
        description:
      'Start of the window: YYYY-MM-DD (start of that UTC day) or an ISO 8601 datetime with Z or a UTC offset; '
      + `defaults to ${FEED_DEFAULT_WINDOW_DAYS} days before --date-to`,
    }),
    'date-to': Flags.string({
        description:
      'End of the window: YYYY-MM-DD (covers that whole UTC day) or an ISO 8601 datetime with Z or a UTC offset; '
      + 'defaults to now',
    }),
};

export function feedPageFlags(defaultLimit: number, maxLimit: number) {
    return {
        limit: Flags.integer({
            default: defaultLimit,
            description: `Decisions per call (max ${maxLimit})`,
            max: maxLimit,
            min: 1,
        }),
        offset: Flags.integer({ default: 0, description: 'Decisions to skip (max 10000)', max: FEED_MAX_OFFSET, min: 0 }),
    };
}

export function feedPageParams(flags: { limit: number; offset: number }): Record<string, string> {
    return { limit: String(flags.limit), offset: String(flags.offset) };
}

/** `pinnedDateTo`: the resolved end of a window whose --date-to was defaulted, so the next page matches. */
export function logNextOffset(
    feed: { has_more: boolean; limit: number; offset: number },
    log: (msg: string) => void,
    pinnedDateTo?: string,
): void {
    if (!feed.has_more) {
        return;
    }

    const next = feed.offset + feed.limit;

    log('');

    if (next > FEED_MAX_OFFSET) {
        log(`More decisions follow, but --offset cannot go past ${FEED_MAX_OFFSET}: narrow the window with --date-from / --date-to.`);
    } else if (pinnedDateTo === undefined) {
        log(`More decisions follow: use --offset ${next} for the next page.`);
    } else {
        log(`More decisions follow: use --date-to ${pinnedDateTo} --offset ${next} for the next page.`);
    }
}

function wireInstant(ms: number): string {
    return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

function windowBound(input: string, isEnd: boolean): { ms: number; wire: string } {
    const isDate = DATE_REGEX.test(input);
    const day = input.slice(0, 10);

    if (
        !(isDate || DATETIME_REGEX.test(input))
        || !isRealDay(day)
        || Number.isNaN(Date.parse(input))
    ) {
        throw new Error(`Invalid window bound "${input}": use YYYY-MM-DD or an ISO 8601 datetime with Z or a UTC offset.`);
    }

    if (!isDate) {
        return { ms: Date.parse(input), wire: input };
    }

    // The server's date_to is exclusive, so a date as the end means the start of the next UTC day
    const ms = Date.parse(`${input}T00:00:00Z`) + (isEnd ? MS_PER_DAY : 0);

    return { ms, wire: wireInstant(ms) };
}

/** The date_from/date_to of a decision feed from the window flags; `now` is a parameter, not the clock. */
export function resolveFeedWindow(
    flags: { 'date-from'?: string | undefined; 'date-to'?: string | undefined },
    now: Date,
): { date_from: string; date_to: string } {
    const dateTo = flags['date-to'];
    const isToDefaulted = dateTo === undefined;

    const to = dateTo === undefined
        ? { ms: now.getTime(), wire: wireInstant(now.getTime()) }
        : windowBound(dateTo, true);

    const defaultFromMs = to.ms - FEED_DEFAULT_WINDOW_DAYS * MS_PER_DAY;

    const from = flags['date-from'] === undefined
        ? { ms: defaultFromMs, wire: wireInstant(defaultFromMs) }
        : windowBound(flags['date-from'], false);

    if (from.ms >= to.ms) {
        throw new Error(
            isToDefaulted
                ? '--date-from must be earlier than --date-to, which defaults to now.'
                : '--date-from must be earlier than --date-to.',
        );
    }

    return { date_from: from.wire, date_to: to.wire };
}

// Root `origin` of POST /keywords/ and POST /bulk-operations/: the server records it for every keyword
// the call creates (asa_targeting_keyword_origin). It cannot tell the source itself, so the caller
// says it, and only for keywords taken from the Keyword Suggester (`asa keywords recommend`).
export const KEYWORD_ORIGINS = ['keyword_suggester'];

export const keywordOriginFlag = {
    origin: Flags.string({
        description: 'Only if every keyword in this call was taken as is from `asa keywords recommend`. If unsure, omit it.',
        options: KEYWORD_ORIGINS,
    }),
};

export const idempotencyFlags = {
    'idempotency-key': Flags.string({
        description:
      'Idempotency key for this write; re-running with the same key replays the stored result instead of applying twice',
    }),
};

export function money(amount: string | undefined, currency: string): AsaMoney | undefined {
    return amount === undefined ? undefined : { amount, currency };
}

const INVOICE_FIELDS = {
    'invoice-advertiser': 'client_name',
    'invoice-billing-email': 'billing_contact_email',
    'invoice-contact-email': 'buyer_email',
    'invoice-contact-name': 'buyer_name',
    'invoice-order-number': 'order_number',
} as const;

type InvoiceFlagName = keyof typeof INVOICE_FIELDS;

const INVOICE_PREFIX = 'Invoicing Options (line-of-credit orgs, see payment_model in asa orgs list)';

function invoiceFlag(what: string) {
    return Flags.string({ description: `${INVOICE_PREFIX}: ${what}` });
}

export const invoiceFlags = {
    'invoice-advertiser': invoiceFlag('advertiser name'),
    'invoice-billing-email': invoiceFlag('billing contact email'),
    'invoice-contact-email': invoiceFlag('buyer contact email'),
    'invoice-contact-name': invoiceFlag('buyer contact name'),
    'invoice-order-number': invoiceFlag('order number'),
};

export function locInvoiceDetails(
    flags: Partial<Record<InvoiceFlagName, string | undefined>>,
): Record<keyof AsaLocInvoiceDetails, string> | undefined {
    const names = Object.keys(INVOICE_FIELDS) as InvoiceFlagName[];
    const missing = names.filter(name => flags[name] === undefined);

    if (missing.length === names.length) {
        return undefined;
    }

    if (missing.length > 0) {
        throw new Error(`Invoicing Options need all five flags; missing: ${missing.map(name => `--${name}`).join(', ')}`);
    }

    return Object.fromEntries(names.map(name => [INVOICE_FIELDS[name], flags[name]])) as Record<
        keyof AsaLocInvoiceDetails,
        string
    >;
}

const SERVING_HINTS: Record<string, (campaignId: string) => string> = {
    AUTOMATED_KEYWORDS_REQUIRED_AD_GROUP_MISSING: campaignId =>
        `Max Conversions campaign needs an automated ad group: adapty asa ad-groups create --campaign ${campaignId} --name "Automated Max Conv" --automated`,
    MISSING_BO_OR_INVOICING_FIELDS: campaignId =>
        `This organization bills by line of credit — add Invoicing Options: adapty asa campaigns update ${campaignId} --invoice-advertiser ... --invoice-order-number ... --invoice-contact-name ... --invoice-contact-email ... --invoice-billing-email ...`,
    PAUSED_BY_USER: campaignId =>
        `Campaign is paused — to serve, enable it: adapty asa campaigns update ${campaignId} --status ENABLED; its ad groups and keywords must be enabled too: adapty asa ad-groups update ... --status ENABLED, adapty asa keywords update ... --status ACTIVE`,
};

export function reportServingState(
    campaign: null | { internal_id: string; serving_state_reasons?: null | string[]; serving_status?: null | string },
    warn: (msg: string) => void,
): void {
    if (campaign?.serving_status !== 'NOT_RUNNING' || !campaign.serving_state_reasons?.length) {
        return;
    }

    const reasons = campaign.serving_state_reasons;

    for (const reason of reasons) {
        const hint = SERVING_HINTS[reason];

        if (hint) {
            warn(hint(campaign.internal_id));
        }
    }

    const other = reasons.filter(reason => !SERVING_HINTS[reason]);

    if (other.length > 0) {
        warn(`Not serving: ${other.join(', ')}`);
    }
}

type BulkOutcome = {
    applied: unknown[];
    errors: AsaMutationError[];
    isValidationFailure: boolean;
    kind: string;
};

export function reportBulkOutcome(
    { applied, errors, isValidationFailure, kind }: BulkOutcome,
    log: (msg: string) => void,
): void {
    if (isValidationFailure) {
        log(`Nothing was applied: the batch failed validation before Apple was called.`);
    } else {
        log(`${applied.length} ${kind} applied, ${errors.length} rejected.`);
    }

    for (const error of errors) {
        log(`  ${describeListedError(error).text}`);
    }
}

export type AsaSegmentSource = 'ad-group' | 'campaign' | 'keyword';

export const asaSegmentSourceFlags = {
    'ad-group': idFilter('ad group'),
    'campaign': idFilter('campaign'),
    'keyword': idFilter('keyword'),
};

export type AsaSegmentSourceFlags = {
    'ad-group'?: string[] | undefined;
    'campaign'?: string[] | undefined;
    'keyword'?: string[] | undefined;
};

/**
 * One source kind per segment, as in the Ads Manager modal. Keywords are looked up inside one ad group, so
 * `--keyword` borrows `--ad-group` as its scope instead of competing with it.
 */
export type AsaSegmentSelection = { ids: string[]; scopeAdGroup: string | undefined; source: AsaSegmentSource };

export function resolveAsaSegmentSource(flags: AsaSegmentSourceFlags): AsaSegmentSelection {
    const keywords = flags.keyword ?? [];
    const adGroups = flags['ad-group'] ?? [];
    const campaigns = flags.campaign ?? [];

    if (keywords.length > 0) {
        const [scopeAdGroup] = adGroups;

        if (campaigns.length > 0 || adGroups.length !== 1 || scopeAdGroup === undefined) {
            throw new Error('--keyword takes exactly one --ad-group as the lookup scope and no --campaign.');
        }

        return { ids: [...new Set(keywords)], scopeAdGroup, source: 'keyword' };
    }

    if (campaigns.length > 0 && adGroups.length > 0) {
        throw new Error('Pass either --campaign or --ad-group, not both: a segment is built from one kind of entity.');
    }

    if (campaigns.length > 0) {
        return { ids: [...new Set(campaigns)], scopeAdGroup: undefined, source: 'campaign' };
    }

    if (adGroups.length > 0) {
        return { ids: [...new Set(adGroups)], scopeAdGroup: undefined, source: 'ad-group' };
    }

    throw new Error('Pass at least one --campaign, --ad-group or --keyword.');
}

export const ASA_SEGMENT_FIELD: Record<AsaSegmentSource, string> = {
    'ad-group': 'ad_group',
    'campaign': 'campaign',
    // The portal calls a keyword attribution "creative"
    'keyword': 'creative',
};

export type AsaSegmentEntity = { id: string; name: string };

const ASA_TITLE_MAX = 120;
const ASA_DESCRIPTION_MAX = 240;
const ASA_PREVIEW_COUNT = 3;

const ASA_SOURCE_WORDS: Record<AsaSegmentSource, { one: string; many: string; title: string }> = {
    'ad-group': { many: 'ad groups', one: 'ad group', title: 'Ad group' },
    'campaign': { many: 'campaigns', one: 'campaign', title: 'Campaign' },
    'keyword': { many: 'keywords', one: 'keyword', title: 'Keyword' },
};

function truncate(text: string, max: number): string {
    if (text.length <= max) {
        return text;
    }

    return max <= 3 ? text.slice(0, max) : `${text.slice(0, max - 3)}...`;
}

function withRest(preview: string, rest: number): string {
    return rest > 0 ? `${preview} +${rest}...` : preview;
}

/** The dashboard's own title and description for an Ads Manager segment, so it recognises the segment as its own. */
export function buildAsaSegmentNaming(
    source: AsaSegmentSource,
    entities: AsaSegmentEntity[],
): { description: string; title: string } {
    const words = ASA_SOURCE_WORDS[source];

    if (entities.length === 1) {
        const [entity] = entities as [AsaSegmentEntity];

        return {
            description: truncate(`Created from Apple Search Ads ${words.one} "${entity.name}".\n\nID: ${entity.id}`, ASA_DESCRIPTION_MAX),
            title: truncate(`[ASA] ${words.title}: ${entity.name}`, ASA_TITLE_MAX),
        };
    }

    const shown = entities.slice(0, ASA_PREVIEW_COUNT);
    const rest = entities.length - shown.length;
    const names = withRest(shown.map(entity => entity.name).join(', '), rest);
    const ids = withRest(shown.map(entity => entity.id).join(', '), rest);

    return {
        description: truncate(
            `Created from Apple Search Ads ${words.many} (${entities.length}).\n\nPreview: ${names}\n\nIDs: ${ids}`,
            ASA_DESCRIPTION_MAX,
        ),
        title: truncate(`[ASA] ${entities.length} ${words.many}: ${names}`, ASA_TITLE_MAX),
    };
}

// ── Budget advisor ──────────────────────────────────────────────────────────

export const BUDGET_ADVISOR_KINDS = ['add', 'move', 'check', 'early'];
export const BUDGET_ADVISOR_LIVE_STATUSES = ['open', 'applying', 'partial'];
export const BUDGET_ADVISOR_CONFIDENCES = ['high', 'medium', 'low'];
export const BUDGET_ADVISOR_VARIANTS = ['step_20', 'step_40', 'move'];
export const BUDGET_ADVISOR_DISMISS_REASONS = ['disagree', 'no_budget', 'handled_elsewhere', 'other'];
export const BUDGET_ADVISOR_ACTION_TYPES = ['apply', 'dismiss', 'human_takeover', 'rules_closed'];

const ADVISOR_BUDGET_REGEX = /^\d+(\.\d{1,2})?$/;

/** A daily budget the advisor applies: a positive amount with at most two decimals, as the server stores it. */
// eslint-disable-next-line @typescript-eslint/require-await -- oclif parse functions are async
export async function parseAdvisorBudget(input: string): Promise<string> {
    if (!ADVISOR_BUDGET_REGEX.test(input) || !/[1-9]/.test(input)) {
        throw new Error('The daily budget must be a positive amount with at most two decimals, e.g. 120 or 120.50.');
    }

    return input;
}

/** A whole-dollar USD figure of the advisor screen. */
export function advisorUsd(value: number | string): string {
    return `$${Math.round(Number(value)).toLocaleString('en-US')}`;
}

/** A money fork of the advisor: the middle estimate first, then the range. */
export function advisorFork(fork: AsaBudgetAdvisorFork): string {
    return `${advisorUsd(fork.mid)} (${advisorUsd(fork.low)}-${advisorUsd(fork.high)})`;
}

/** The signed percent change between two budgets, e.g. "+20%". */
export function advisorBudgetChange(before: number | string, after: number | string): string {
    const from = Number(before);

    if (!Number.isFinite(from) || from === 0) {
        return 'n/a';
    }

    const percent = Math.round((Number(after) / from - 1) * 100);

    return `${percent >= 0 ? '+' : ''}${percent}%`;
}

/** A campaign of a card by its Apple ID: "Name (Apple ID)", or the bare ID when the card does not carry it. */
export function advisorCampaignLabel(
    card: AsaBudgetAdvisorCard | undefined,
    externalId: null | number | string,
): string {
    if (externalId === null) {
        return 'unknown campaign';
    }

    const row = card?.campaigns.find(campaign => campaign.id === String(externalId));

    return row === undefined ? `campaign ${externalId}` : `${row.name} (${externalId})`;
}

/** A campaign of an apply or a follow-up by its internal ID: named when it is the recommendation's or its receiver. */
export function advisorLegLabel(
    recommendation: AsaBudgetAdvisorRecommendationDTO | undefined,
    internalId: string,
): string {
    if (recommendation?.campaign_internal_id === internalId) {
        return advisorCampaignLabel(recommendation.card, recommendation.campaign_external_id);
    }

    if (recommendation?.receiver_campaign_internal_id === internalId) {
        return advisorCampaignLabel(recommendation.card, recommendation.receiver_campaign_external_id);
    }

    return `campaign ${internalId}`;
}

/** One budget change of an apply: the campaign, its role, the budgets and how Apple took it. */
export function describeAdvisorLeg(
    recommendation: AsaBudgetAdvisorRecommendationDTO | undefined,
    leg: AsaBudgetAdvisorActionLeg,
): string {
    const outcome = leg.outcome ?? 'pending';
    const error = leg.error_code ? ` (${leg.error_code})` : '';
    const label = advisorLegLabel(recommendation, leg.campaign_internal_id);

    const budgets = `${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}`;

    return `${label}, ${leg.role}: ${budgets}, ${outcome}${error}`;
}

// Keyed by string: a manager kind the server adds later prints as it comes
const ADVISOR_MANAGERS: Record<string, string> = {
    ab_test: 'a CPP A/B test',
    automation_lock: 'another automation',
    budget_autopilot: 'the budget autopilot',
    rule: 'a budget rule',
};

/** What else changes the budgets of a recommendation, by name where the server gives one. */
export function describeAdvisorManagers(managers: AsaBudgetAdvisorManager[]): string {
    return managers
        .map(manager => `${ADVISOR_MANAGERS[manager.kind] ?? manager.kind}${manager.name ? ` "${manager.name}"` : ''}`)
        .join(', ');
}

/** The variant the advice recommends: the recommended step of a raise, the one variant of a move. */
export function recommendedAdvisorVariant(
    recommendation: AsaBudgetAdvisorRecommendationDTO,
): AsaBudgetAdvisorVariant | undefined {
    const step = recommendation.card.add?.[0]?.recommended_step;

    if (recommendation.kind === 'add' && step !== undefined) {
        const variant = recommendation.variants.find(item => item.variant_id === `step_${Math.round(step * 100)}`);

        if (variant !== undefined) {
            return variant;
        }
    }

    return recommendation.variants.length === 1 ? recommendation.variants[0] : undefined;
}

/** The lines of one recommendation in a list: what it changes and what it is expected to bring. */
export function describeAdvisorRecommendation(recommendation: AsaBudgetAdvisorRecommendationDTO): string[] {
    const { card, currency } = recommendation;
    const campaign = advisorCampaignLabel(card, recommendation.campaign_external_id);
    const app = card.campaigns.find(row => row.id === String(recommendation.campaign_external_id))?.app;
    const confidence = recommendation.confidence === null ? '' : `  confidence ${recommendation.confidence}`;
    const lines = [`${recommendation.recommendation_id}  ${recommendation.kind}  ${recommendation.status}${confidence}`];
    const recommended = recommendedAdvisorVariant(recommendation);

    if (recommendation.kind === 'move') {
        const receiver = advisorCampaignLabel(card, recommendation.receiver_campaign_external_id);
        lines.push(`  From: ${campaign}: ${recommendation.daily_budget} -> ${recommended?.daily_budget ?? '?'} ${currency}`);
        lines.push(`  To: ${receiver}: ${recommendation.receiver_daily_budget ?? '?'} -> ${recommended?.receiver_daily_budget ?? '?'} ${currency}`);
    } else {
        lines.push(`  Campaign: ${campaign}${app === undefined ? '' : `, app ${app}`}`);
    }

    if (recommendation.kind === 'add') {
        lines.push(`  Daily budget: ${recommendation.daily_budget} ${currency}`);

        for (const variant of recommendation.variants) {
            const mark = variant === recommended ? ', recommended' : '';
            const change = advisorBudgetChange(recommendation.daily_budget, variant.daily_budget);
            lines.push(`    ${variant.variant_id}: ${variant.daily_budget} ${currency} (${change}${mark}), revenue ${advisorFork(variant.revenue_month_usd)} a month`);
        }
    }

    if (recommendation.kind === 'move' && recommended !== undefined) {
        lines.push(`  Revenue: ${advisorFork(recommended.revenue_month_usd)} a month`);
    }

    if (recommendation.kind === 'check') {
        lines.push('  Advice only: check the keywords and bids of this campaign');
    }

    if (recommendation.kind === 'early') {
        const verdict = card.early?.[0]?.verdict;
        lines.push(`  Advice only: too early to judge${verdict === undefined ? '' : ` (verdict: ${verdict})`}`);
    }

    if (recommendation.not_applicable_reason === 'cross_currency') {
        lines.push('  Not applicable here: the two campaigns budget in different currencies; change them in Apple Ads');
    }

    return lines;
}

function windowDays(window: AsaBudgetAdvisorFollowupWindow): number {
    return Math.round((Date.parse(`${window.end}T00:00:00Z`) - Date.parse(`${window.start}T00:00:00Z`)) / MS_PER_DAY) + 1;
}

function describeFollowupWindow(label: string, window: AsaBudgetAdvisorFollowupWindow, currency: string): string {
    const days = windowDays(window);
    const perDay = (Number(window.spend) / days).toFixed(2);

    return `${label} (${window.start} to ${window.end}, ${days} days): spend ${window.spend} ${currency} (${perDay} a day), `
        + `installs ${window.installs}, paid ${window.paid}, revenue ${advisorUsd(window.revenue_usd)}, capped days ${window.capped_days}`;
}

/** A day-3 or day-7 follow-up: each campaign's week before the anchor day next to the days after it. */
export function describeAdvisorFollowup(
    horizon: string,
    followup: AsaBudgetAdvisorFollowup | null | undefined,
    card?: AsaBudgetAdvisorCard,
): string[] {
    if (followup === null || followup === undefined) {
        return [`${horizon}: not written yet`];
    }

    const applied = followup.is_applied ? 'applied' : 'not applied';
    const lines = [`${horizon} (${applied}, counted from ${followup.anchor_date}):`];

    for (const leg of followup.legs) {
        const campaign = advisorCampaignLabel(card, leg.campaign_external_id);
        lines.push(`  ${campaign}, ${leg.role}: budget ${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}`);
        lines.push(`    ${describeFollowupWindow('Before', leg.baseline, leg.currency)}`);
        lines.push(`    ${describeFollowupWindow('After', leg.after, leg.currency)}`);
    }

    return lines;
}
