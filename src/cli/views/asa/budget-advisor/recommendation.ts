import { attemptUnknown, canDismiss, cardRow, isLiveStatus, planApply, recommendedVariant, unfinishedApply } from '../../../../sdk/asa/index.js';

import { applyCommand, dismissCommand } from './commands.js';
import {
    budgetChange,
    campaignLabel,
    countFork,
    describeManagers,
    followupLines,
    fork,
    ratio,
    receiverCurrency,
    usd,
} from './format.js';
import { attemptText, finishLines } from './writes.js';

import type {
    AdvisorAction,
    AdvisorCampaignRow,
    AdvisorDetail,
    AdvisorRecommendation,
    AdvisorRecommendations,
    AdvisorWhyWeak,
    AdvisorYardstick,
} from '../../../../sdk/asa/index.js';

/** Under a `cpa` target the advisor counts installs where it counts paying users elsewhere. */
const EARLY_MIN_COUNT = 10;
const EARLY_MIN_SPEND_USD = 100;

const yardstickOf = (recommendation: AdvisorRecommendation): AdvisorYardstick['metric'] =>
    cardRow(recommendation.card, recommendation.campaign_external_id)?.yardstick?.metric ?? 'average';

/** The lines of one recommendation in a list: what it changes and what it is expected to bring. */
export const recommendationLines = (recommendation: AdvisorRecommendation): string[] => {
    const { card, currency } = recommendation;
    const campaign = campaignLabel(card, recommendation.campaign_external_id);
    const app = cardRow(card, recommendation.campaign_external_id)?.app;
    const confidence = recommendation.confidence === null ? '' : `  confidence ${recommendation.confidence}`;
    const lines = [`${recommendation.recommendation_id}  ${recommendation.kind}  ${recommendation.status}${confidence}`];
    const recommended = recommendedVariant(recommendation);

    if (recommendation.kind === 'move') {
        const receiver = campaignLabel(card, recommendation.receiver_campaign_external_id);

        lines.push(`  From: ${campaign}: ${recommendation.daily_budget} -> ${recommended?.daily_budget ?? '?'} ${currency}`);

        lines.push(`  To: ${receiver}: ${recommendation.receiver_daily_budget ?? '?'} -> `
            + `${recommended?.receiver_daily_budget ?? '?'} ${receiverCurrency(recommendation)}`);
    } else {
        lines.push(`  Campaign: ${campaign}${app === undefined ? '' : `, app ${app}`}`);
    }

    if (recommendation.kind === 'add') {
        lines.push(`  Daily budget: ${recommendation.daily_budget} ${currency}`);

        for (const variant of recommendation.variants) {
            const mark = variant === recommended ? ', recommended' : '';
            const change = budgetChange(recommendation.daily_budget, variant.daily_budget);

            lines.push(`    ${variant.variant_id}: ${variant.daily_budget} ${currency} (${change}${mark}), `
                + `revenue ${fork(variant.revenue_month_usd)} a month`);
        }
    }

    if (recommendation.kind === 'move' && recommended !== undefined) {
        lines.push(`  Revenue: ${fork(recommended.revenue_month_usd)} a month`);
    }

    if (recommendation.kind === 'check') {
        lines.push('  Advice only: check the keywords and bids of this campaign');
    }

    if (recommendation.kind === 'early') {
        const verdict = card.early?.[0]?.verdict;

        lines.push(`  Advice only: too early to judge${verdict === undefined ? '' : ` (verdict: ${verdict})`}`);
    }

    if (recommendation.not_applicable_reason === 'cross_currency') {
        lines.push(`  Not applicable here: the two campaigns budget in different currencies (${currency} and `
            + `${receiverCurrency(recommendation)}); change both budgets in Apple Ads`);
    }

    return lines;
};

/** The list view: the recommendations, or why there are none. */
export const renderRecommendations = (filtered: boolean) => (result: AdvisorRecommendations): string => {
    if (result.data.length === 0) {
        return filtered
            ? 'No live recommendations match these filters.'
            : 'No live recommendations. See the state: adapty asa budget-advisor summary';
    }

    const blocks = result.data.map(recommendation => recommendationLines(recommendation).join('\n'));

    return [
        blocks.join('\n---\n'),
        '',
        `Shown: ${result.data.length}. Reasons and follow-ups: adapty asa budget-advisor get <recommendation-id>`,
    ].join('\n');
};

const weakCountries = (why: AdvisorWhyWeak): string[] => why.countries.map((country) => {
    const gap = country.gap_usd === null ? '' : `, ${usd(country.gap_usd)} below the average`;

    return `  - ${country.country}: ${usd(country.spend_usd)} spent, ROAS ${ratio(country.roas_predicted)}${gap}`;
});

/**
 * The gap of a weak campaign in words. Under a `cpa` target it is the spend above what its installs are worth at the
 * target. Otherwise, under a `cpp` or `roas` target too, it is the payback below the average ROAS of the app or the
 * company the campaign is compared with: the server measures it against that average, not against the target.
 */
const gapText = (gap: null | number, metric: AdvisorYardstick['metric']): string | undefined => {
    if (gap === null) {
        return undefined;
    }

    return metric === 'cpa'
        ? `it spent ${usd(gap)} a month more than its installs are worth at the target cost per install`
        : `${usd(gap)} a month below the average`;
};

/** Why an early campaign is early: under a `cpa` target, too few installs or too little spend. */
const earlyReason = (installs: number, row: AdvisorCampaignRow | undefined): string => {
    const reasons: string[] = [];

    if (installs < EARLY_MIN_COUNT) {
        reasons.push(`fewer than ${EARLY_MIN_COUNT} installs`);
    }

    if (row !== undefined && row.spend_30d_usd < EARLY_MIN_SPEND_USD) {
        reasons.push(`less than ${usd(EARLY_MIN_SPEND_USD)} spent (${usd(row.spend_30d_usd)})`);
    }

    return reasons.length > 0
        ? reasons.join(' and ')
        : `fewer than ${EARLY_MIN_COUNT} installs or less than ${usd(EARLY_MIN_SPEND_USD)} spent`;
};

const whyLines = (detail: AdvisorDetail): string[] => {
    const { recommendation } = detail;
    const { card } = recommendation;
    const metric = yardstickOf(recommendation);
    const cpa = metric === 'cpa' ? 'judged by a cost-per-install target, ' : '';
    const [add] = card.add ?? [];
    const [move] = card.move ?? [];
    const [check] = card.check ?? [];
    const [early] = card.early ?? [];

    if (add !== undefined) {
        return ['Why:', ...add.reasons.map(reason => `  - ${reason}`)];
    }

    if (move !== undefined) {
        const receiver = campaignLabel(card, move.to_campaign_id);
        const gap = gapText(move.gap_month_usd, metric);
        const installs = move.installs_month;

        return [
            `Why: ${cpa}a weak campaign (${move.why.type}); ${usd(move.move_usd_day)} a day goes to ${receiver}, `
            + `the donor loses ${usd(move.lost_month_usd)} of revenue a month${gap === undefined ? '' : `; ${gap}`}`,
            ...weakCountries(move.why),
            ...(installs === null || installs === undefined
                ? []
                : [`Installs a month: ${countFork(installs)} more (the receiver's extra installs less the donor's)`]),
        ];
    }

    if (check !== undefined) {
        const gap = gapText(check.gap_month_usd, metric);
        const suggested = check.suggested_daily_budget;
        const templates = (detail.rule_templates ?? []).length;

        return [
            `Why: ${cpa}a weak campaign (${check.why.type}) and no campaign of the app to move its money to`
            + (gap === undefined ? '' : `; ${gap}`),
            ...weakCountries(check.why),
            ...(suggested === null || suggested === undefined
                ? []
                : [`Suggested daily budget: ${suggested} ${recommendation.currency}`]),
            ...(templates > 0
                ? [`Keyword rule templates: ${templates}; each item of rule_templates in --json is a body for asa automations create --file`]
                : []),
        ];
    }

    if (early !== undefined && metric === 'cpa') {
        const row = cardRow(card, recommendation.campaign_external_id);

        return [
            `Why: ${cpa}too early: ${earlyReason(early.paid, row)}; installs ${early.paid} (expected `
            + `${ratio(early.paid_expected)}, at the average ${ratio(early.paid_at_benchmark)}); verdict ${early.verdict}`,
        ];
    }

    if (early !== undefined) {
        return [
            `Why: fewer than ${EARLY_MIN_COUNT} paying users; trials ${early.trials} (${early.trials_open} open), paid ${early.paid}, `
            + `expected ${ratio(early.paid_expected)}, at the average ${ratio(early.paid_at_benchmark)}; verdict ${early.verdict}`,
        ];
    }

    return [];
};

const factsLine = (row: AdvisorCampaignRow): string => {
    const budgetUse = row.budget_use_7d === null ? 'n/a' : `${Math.round(row.budget_use_7d * 100)}%`;
    const hold = row.hold_reason === null ? '' : `; held: ${row.hold_reason}`;

    const judged = row.yardstick?.metric === 'cpa'
        ? `installs ${row.installs ?? 'n/a'}, cost per install ${row.cpa_usd === null || row.cpa_usd === undefined ? 'n/a' : `$${row.cpa_usd.toFixed(2)}`} `
        + `(index ${ratio(row.yardstick.index)} against the target)`
        : `ROAS ${ratio(row.roas_predicted)} predicted (index ${ratio(row.roas_index)}), paid ${row.paid} (expected ${ratio(row.paid_expected)})`;

    return `${row.name} (${row.id}), ${row.app}, ${row.type}, zone ${row.zone}: ${usd(row.spend_30d_usd)} spent in 30 days, `
        + `${judged}, budget ${row.daily_budget} ${row.currency}, capped ${row.capped_days_7} of the last 7 days, budget use ${budgetUse}${hold}`;
};

const actionLine = (action: AdvisorAction): string => {
    const variant = action.variant === null ? '' : `, variant ${action.variant}`;
    const reason = action.reason === null ? '' : `, reason ${action.reason}`;

    return `${action.action_type} ${action.status} via ${action.via} at ${action.created_at ?? 'n/a'}${variant}${reason}`;
};

/** The next commands for live advice; each names the version of the card shown above it. */
const hintLines = (detail: AdvisorDetail): string[] => {
    const { recommendation } = detail;

    if (!isLiveStatus(recommendation.status)) {
        return [];
    }

    const id = recommendation.recommendation_id;

    if (attemptUnknown(detail)) {
        return ['', `An apply is unfinished, but the service did not name it: apply and dismiss wait until it does. Read it `
            + `again in a minute: adapty asa budget-advisor get ${id}`];
    }

    const decision = planApply(detail, { confirmed: false, insurance: false, repeat: false, seasonReturn: false });

    // Without --yes: run, it shows the change and asks. An unfinished apply is named: the server finishes that one, at
    // its own budgets, which may not be the recommended ones above
    const continues = 'plan' in decision ? decision.plan.continues : undefined;

    const recommended = recommendedVariant(recommendation);

    const recommendedAfter = (role: string) => (role === 'donor' || recommendation.kind === 'add'
        ? recommended?.daily_budget
        : recommended?.receiver_daily_budget);

    const differs = 'plan' in decision && decision.plan.legs.some(leg => leg.after !== recommendedAfter(leg.role));

    const finish = 'plan' in decision && continues !== undefined
        ? [`Unfinished apply ${attemptText(continues)}; the apply command below finishes it at its own budgets`
            + `${differs ? ', not at the recommended ones above' : ''}:`, ...finishLines(recommendation, decision.plan)]
        : [];

    const apply = 'plan' in decision
        ? [`Apply: ${applyCommand(id, decision.plan.amount, recommendation.refreshed_at, { resume: continues?.action_id })}`]
        : [];

    // A dismissal of a half-done apply ends it for good, so its command names that apply too
    const abandon = unfinishedApply(detail)?.action.action_id;
    const dismiss = `Dismiss: ${dismissCommand(id, '<reason>', recommendation.refreshed_at, { abandon })}`;

    return ['', ...finish, ...apply, ...(canDismiss(recommendation.status) ? [dismiss] : [])];
};

/** The view of `get`: what the advice changes, why, the campaigns, what else manages them, and what came of it. */
export const renderDetail = (detail: AdvisorDetail): string => {
    const { recommendation } = detail;
    const { card } = recommendation;
    const closed = recommendation.resolved_at !== null || recommendation.closed_reason !== null;
    const reason = recommendation.closed_reason === null ? '' : ` (${recommendation.closed_reason})`;

    return [
        ...recommendationLines(recommendation),
        ...whyLines(detail),
        ...card.campaigns.map(row => factsLine(row)),
        `Managed by: ${detail.managed_by.length === 0 ? 'nothing else' : describeManagers(detail.managed_by)}`,
        ...(detail.last_action ? [`Last action: ${actionLine(detail.last_action)}`] : []),
        ...(recommendation.kind === 'add' || recommendation.kind === 'move'
            ? [...followupLines('Day 3', detail.followup_3d, card), ...followupLines('Day 7', detail.followup_7d, card)]
            : []),
        `Refreshed at: ${recommendation.refreshed_at ?? 'n/a'}; expires at: ${recommendation.expires_at ?? 'n/a'}`,
        ...(closed ? [`Closed: ${recommendation.resolved_at ?? 'n/a'}${reason}`] : []),
        ...hintLines(detail),
    ].join('\n');
};
