import { cardRow } from '../../../../sdk/asa/index.js';

import type {
    AdvisorCard,
    AdvisorDetail,
    AdvisorFollowup,
    AdvisorFollowupWindow,
    AdvisorFork,
    AdvisorLeg,
    AdvisorManager,
    AdvisorRecommendation,
} from '../../../../sdk/asa/index.js';

const MS_PER_DAY = 86_400_000;

/** A whole-dollar USD figure of the advisor screen. */
export const usd = (value: number | string): string => `$${Math.round(Number(value)).toLocaleString('en-US')}`;

/** A money fork: the middle estimate first, then the range. */
export const fork = (value: AdvisorFork): string => `${usd(value.mid)} (${usd(value.low)}-${usd(value.high)})`;

/** A count fork, e.g. installs. */
export const countFork = (value: AdvisorFork): string =>
    `${Math.round(value.mid)} (${Math.round(value.low)}-${Math.round(value.high)})`;

export const ratio = (value: null | number | undefined): string => (value === null || value === undefined ? 'n/a' : value.toFixed(2));

/** The signed percent change between two budgets, e.g. "+20%". */
export const budgetChange = (before: number | string, after: number | string): string => {
    const from = Number(before);

    if (!Number.isFinite(from) || from === 0) {
        return 'n/a';
    }

    const percent = Math.round((Number(after) / from - 1) * 100);

    return `${percent >= 0 ? '+' : ''}${percent}%`;
};

/** A campaign of a card by its Apple id: "Name (Apple id)", or the bare id when the card does not carry it. */
export const campaignLabel = (card: AdvisorCard | undefined, externalId: null | number | string): string => {
    if (externalId === null) {
        return 'unknown campaign';
    }

    const row = cardRow(card, externalId);

    return row === undefined ? `campaign ${externalId}` : `${row.name} (${externalId})`;
};

/**
 * The currency of a move's receiver: its own card row's. The recommendation's `currency` is the donor's, and a move
 * between currencies is exactly the one a person makes by hand in Apple Ads.
 */
export const receiverCurrency = (recommendation: AdvisorRecommendation): string =>
    cardRow(recommendation.card, recommendation.receiver_campaign_external_id)?.currency ?? recommendation.currency;

/** A campaign of an apply or a follow-up by its internal id: named when it is the advice's or its receiver. */
export const legLabel = (recommendation: AdvisorRecommendation | undefined, internalId: string): string => {
    if (recommendation?.campaign_internal_id === internalId) {
        return campaignLabel(recommendation.card, recommendation.campaign_external_id);
    }

    if (recommendation?.receiver_campaign_internal_id === internalId) {
        return campaignLabel(recommendation.card, recommendation.receiver_campaign_external_id);
    }

    return `campaign ${internalId}`;
};

const OUTCOMES: Record<string, string> = {
    applied: 'applied',
    not_sent: 'not sent',
    refused: 'refused by Apple',
    unknown: 'unknown: Apple\'s answer was lost, the next apply reads the budget at Apple',
};

/** One budget change of an apply: the campaign, its role, the budgets and how Apple took it. */
export const describeLeg = (recommendation: AdvisorRecommendation | undefined, leg: AdvisorLeg): string => {
    const outcome = leg.outcome === null || leg.outcome === undefined ? 'pending' : (OUTCOMES[leg.outcome] ?? leg.outcome);
    const error = leg.error_code ? ` (${leg.error_code})` : '';

    return `${legLabel(recommendation, leg.campaign_internal_id)}, ${leg.role}: `
        + `${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}, ${outcome}${error}`;
};

// Keyed by string: a manager kind the server adds later prints as it comes
const MANAGERS: Record<string, string> = {
    ab_test: 'a CPP A/B test',
    automation_lock: 'another automation',
    budget_autopilot: 'the budget autopilot',
    rule: 'a budget rule',
};

/** What else changes the budgets of a recommendation, by name where the server gives one. */
export const describeManagers = (managers: readonly AdvisorManager[]): string => managers
    .map(manager => `${MANAGERS[manager.kind] ?? manager.kind}${manager.name ? ` "${manager.name}"` : ''}`)
    .join(', ');

const windowDays = (window: AdvisorFollowupWindow): number =>
    Math.round((Date.parse(`${window.end}T00:00:00Z`) - Date.parse(`${window.start}T00:00:00Z`)) / MS_PER_DAY) + 1;

const windowLine = (label: string, window: AdvisorFollowupWindow, currency: string): string => {
    const days = windowDays(window);
    const perDay = (Number(window.spend) / days).toFixed(2);

    return `${label} (${window.start} to ${window.end}, ${days} days): spend ${window.spend} ${currency} (${perDay} a day), `
        + `installs ${window.installs}, paid ${window.paid}, revenue ${usd(window.revenue_usd)}, capped days ${window.capped_days}`;
};

/** A day-3 or day-7 follow-up: each campaign's week before the anchor day next to the days after it. */
export const followupLines = (
    horizon: string,
    followup: AdvisorFollowup | null | undefined,
    card?: AdvisorCard,
): string[] => {
    if (followup === null || followup === undefined) {
        return [`${horizon}: not written yet`];
    }

    const applied = followup.is_applied ? 'applied' : 'not applied';
    const lines = [`${horizon} (${applied}, counted from ${followup.anchor_date}):`];

    for (const leg of followup.legs) {
        lines.push(`  ${campaignLabel(card, leg.campaign_external_id)}, ${leg.role}: `
            + `budget ${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}`);

        lines.push(`    ${windowLine('Before', leg.baseline, leg.currency)}`);
        lines.push(`    ${windowLine('After', leg.after, leg.currency)}`);
    }

    return lines;
};

/**
 * Whether the service counts day 3 and day 7 results of a recommendation once it is closed: raises and moves it can
 * apply. A move between currencies is never applied here, and its results are never written, so none is promised.
 */
export const hasResults = (recommendation: AdvisorRecommendation): boolean =>
    (recommendation.kind === 'add' || recommendation.kind === 'move') && recommendation.not_applicable_reason === null;

/** The results of `hasResults`, or why a raise or move has none. */
export const resultLines = (detail: AdvisorDetail): string[] => {
    const { recommendation } = detail;

    if (hasResults(recommendation)) {
        return [
            ...followupLines('Day 3', detail.followup_3d, recommendation.card),
            ...followupLines('Day 7', detail.followup_7d, recommendation.card),
        ];
    }

    return recommendation.kind === 'move'
        ? ['Day 3 and day 7: not counted for a move between campaigns in different currencies']
        : [];
};
