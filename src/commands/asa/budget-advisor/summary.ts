import { Command } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';
import { advisorFork, advisorUsd } from '../../../lib/asa-flags.js';

import type {
    AsaBudgetAdvisorCompanyApp,
    AsaBudgetAdvisorState,
    AsaBudgetAdvisorSummaryDTO,
    AsaBudgetAdvisorTarget,
} from '../../../lib/asa-schemas.js';

const STATE_NOTES: Record<AsaBudgetAdvisorState, string> = {
    no_adapty_revenue: 'no Adapty revenue for these campaigns in the period, so the advisor cannot judge them',
    no_recommendations: 'no live recommendations: each one was applied, dismissed or closed',
    not_enough_data: 'not enough data in the period to judge the campaigns yet',
    ready: 'recommendations are ready: adapty asa budget-advisor list',
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

export default class AsaBudgetAdvisorSummary extends Command {
    static override description
        = 'Show the latest daily summary of the budget advisor for the company: the period, the monthly revenue it expects from its advice, the live recommendations by kind and status, each app, and the client targets; writes nothing';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-advisor summary',
        '<%= config.bin %> asa budget-advisor summary --json',
    ];

    async run(): Promise<AsaBudgetAdvisorSummaryDTO> {
        await this.parse(AsaBudgetAdvisorSummary);

        const client = await createAsaClient(this);
        const summary = await client.post<AsaBudgetAdvisorSummaryDTO>('/budget-advisor/summary');
        const log = this.log.bind(this);
        const { headline, period } = summary;

        log(`Company: ${summary.company.title ?? summary.company.id}`);
        log(`Period: ${period.start} to ${period.end}, data as of ${period.data_as_of}; computed at ${summary.computed_at ?? 'unknown'}`);
        log(`State: ${summary.state}, ${STATE_NOTES[summary.state]}`);
        log('');
        log(`Expected revenue a month (USD, predicted 180-day revenue): ${advisorFork(headline.revenue_uplift_month_usd)}`);
        log(`  Raises: ${plural(headline.from_add.campaigns, 'campaign')}, ${advisorFork(headline.from_add)}; extra spend ${advisorFork(headline.from_add.extra_spend_month_usd)} a month`);
        log(`  Moves: ${plural(headline.from_move.campaigns, 'campaign')}, ${advisorFork(headline.from_move)}`);
        log(`  To check: ${plural(headline.check.campaigns, 'campaign')} that spent ${advisorUsd(headline.check.spend_30d_usd)} in 30 days`);

        const installs = headline.installs_uplift_month;

        if (installs !== null && installs !== undefined) {
            log(`  Installs a month from advice judged by cost per install: ${Math.round(installs.mid)} (${Math.round(installs.low)}-${Math.round(installs.high)})`);
        }

        log('');
        log(`Live recommendations: ${this.counts(summary)}`);

        if (summary.company.apps.length > 0) {
            log('Apps:');

            for (const app of summary.company.apps) {
                log(`  ${this.appLine(app)}`);
            }
        }

        const targets = summary.targets ?? [];

        if (targets.length > 0) {
            log('Targets:');

            for (const target of targets) {
                log(`  ${this.targetLine(target)}`);
            }
        }

        const unavailable = summary.budget_history.unavailable_campaign_groups;

        if (unavailable.length > 0) {
            this.warn(
                `Apple did not give the budget history of ${plural(unavailable.length, 'campaign group')} (${unavailable.join(', ')}): advice there may miss recent budget changes.`,
            );
        }

        return summary;
    }

    private appLine(app: AsaBudgetAdvisorCompanyApp): string {
        const counts = app.counts === null || app.counts === undefined
            ? ''
            : `; add ${app.counts.add}, move ${app.counts.move}, check ${app.counts.check}, early ${app.counts.early}`;

        return `${app.name} (${app.adam_id}): ${advisorUsd(app.spend_30d_usd)} spent in 30 days${counts}`;
    }

    private counts(summary: AsaBudgetAdvisorSummaryDTO): string {
        const byKind = new Map<string, string[]>();

        for (const { count, kind, status } of summary.counts) {
            byKind.set(kind, [...(byKind.get(kind) ?? []), `${count} ${status}`]);
        }

        if (byKind.size === 0) {
            return 'none';
        }

        return [...byKind.entries()].map(([kind, parts]) => `${kind} ${parts.join(', ')}`).join('; ');
    }

    private targetLine(target: AsaBudgetAdvisorTarget): string {
        const scopes: Record<AsaBudgetAdvisorTarget['level'], string> = {
            app: `app ${target.adam_id}`,
            app_country: `app ${target.adam_id} in ${target.country_or_region}`,
            campaign: `campaign ${target.campaign_id}`,
            company: 'the whole company',
            country: `${target.country_or_region}`,
        };

        const value = target.unit === 'USD' ? `${target.value} USD` : target.value;

        return `${scopes[target.level]}: ${target.metric} ${value}`;
    }
}
