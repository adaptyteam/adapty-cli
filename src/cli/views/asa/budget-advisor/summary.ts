import { countFork, fork, usd } from './format.js';

import type { AdvisorCompanyApp, AdvisorState, AdvisorSummary, AdvisorTarget } from '../../../../sdk/asa/index.js';

const STATE_NOTES: Record<AdvisorState, string> = {
    no_adapty_revenue: 'no Adapty revenue for these campaigns in the period, so the advisor cannot judge them',
    no_recommendations: 'no live recommendations: each one was applied, dismissed or closed',
    not_enough_data: 'not enough data in the period to judge the campaigns yet',
    ready: 'recommendations are ready: adapty asa budget-advisor list',
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

const appLine = (app: AdvisorCompanyApp): string => {
    const counts = app.counts === null || app.counts === undefined
        ? ''
        : `; add ${app.counts.add}, move ${app.counts.move}, check ${app.counts.check}, early ${app.counts.early}`;

    return `${app.name} (${app.adam_id}): ${usd(app.spend_30d_usd)} spent in 30 days${counts}`;
};

const countsLine = (summary: AdvisorSummary): string => {
    const byKind = new Map<string, string[]>();

    for (const { count, kind, status } of summary.counts) {
        byKind.set(kind, [...(byKind.get(kind) ?? []), `${count} ${status}`]);
    }

    if (byKind.size === 0) {
        return 'none';
    }

    return [...byKind.entries()].map(([kind, parts]) => `${kind} ${parts.join(', ')}`).join('; ');
};

const targetLine = (target: AdvisorTarget): string => {
    const scopes: Record<AdvisorTarget['level'], string> = {
        app: `app ${target.adam_id}`,
        app_country: `app ${target.adam_id} in ${target.country_or_region}`,
        campaign: `campaign ${target.campaign_id}`,
        company: 'the whole company',
        country: `${target.country_or_region}`,
    };

    return `${scopes[target.level]}: ${target.metric} ${target.unit === 'USD' ? `${target.value} USD` : target.value}`;
};

/** The view of `summary`: the period, what the advice is expected to bring, the live advice, the apps and targets. */
export const renderSummary = (summary: AdvisorSummary): string => {
    const { headline, period } = summary;
    const installs = headline.installs_uplift_month;
    const targets = summary.targets ?? [];

    return [
        `Company: ${summary.company.title ?? summary.company.id}`,
        `Period: ${period.start} to ${period.end}, data as of ${period.data_as_of}; computed at ${summary.computed_at ?? 'unknown'}`,
        `State: ${summary.state}, ${STATE_NOTES[summary.state]}`,
        '',
        `Expected revenue a month (USD, predicted 180-day revenue): ${fork(headline.revenue_uplift_month_usd)}`,
        `  Raises: ${plural(headline.from_add.campaigns, 'campaign')}, ${fork(headline.from_add)}; `
        + `extra spend ${fork(headline.from_add.extra_spend_month_usd)} a month`,
        `  Moves: ${plural(headline.from_move.campaigns, 'campaign')}, ${fork(headline.from_move)}`,
        `  To check: ${plural(headline.check.campaigns, 'campaign')} that spent ${usd(headline.check.spend_30d_usd)} in 30 days`,
        ...(installs === null || installs === undefined
            ? []
            : [`  Installs a month from advice judged by cost per install: ${countFork(installs)}`]),
        '',
        `Live recommendations: ${countsLine(summary)}`,
        ...(summary.company.apps.length > 0 ? ['Apps:', ...summary.company.apps.map(app => `  ${appLine(app)}`)] : []),
        ...(targets.length > 0 ? ['Targets:', ...targets.map(target => `  ${targetLine(target)}`)] : []),
    ].join('\n');
};

/** Campaign groups whose budget history Apple did not give: the advice there may miss recent changes. */
export const unavailableHistoryWarning = (summary: AdvisorSummary): string | undefined => {
    const unavailable = summary.budget_history.unavailable_campaign_groups;

    return unavailable.length === 0
        ? undefined
        : `Apple did not give the budget history of ${plural(unavailable.length, 'campaign group')} (${unavailable.join(', ')}): `
            + 'advice there may miss recent budget changes.';
};
