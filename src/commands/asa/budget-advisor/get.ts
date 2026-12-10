import { Args, Command } from '@oclif/core';

import { createAsaClient, fetchBudgetAdvisorRecommendation } from '../../../lib/asa-client.js';
import {
    advisorCampaignLabel,
    advisorUsd,
    BUDGET_ADVISOR_LIVE_STATUSES,
    describeAdvisorFollowup,
    describeAdvisorManagers,
    describeAdvisorRecommendation,
} from '../../../lib/asa-flags.js';
import { isValidUuid } from '../../../lib/flags.js';

import type {
    AsaBudgetAdvisorActionDTO,
    AsaBudgetAdvisorCampaignRow,
    AsaBudgetAdvisorRecommendationDetailDTO,
    AsaBudgetAdvisorRecommendationDTO,
    AsaBudgetAdvisorWhyWeak,
} from '../../../lib/asa-schemas.js';

const ratio = (value: null | number | undefined): string => (value === null || value === undefined ? 'n/a' : value.toFixed(2));

export default class AsaBudgetAdvisorGet extends Command {
    static override args = {
        recommendation_id: Args.string({ description: 'Recommendation ID (UUID from asa budget-advisor list)', required: true }),
    };

    static override description
        = 'Show one budget advisor recommendation: what it changes, why, what each variant is expected to bring, what else manages the budget, its last apply or dismissal and the results on day 3 and day 7; writes nothing';

    static override enableJsonFlag = true;
    static override examples = ['<%= config.bin %> asa budget-advisor get UUID'];

    async run(): Promise<AsaBudgetAdvisorRecommendationDetailDTO> {
        const { args } = await this.parse(AsaBudgetAdvisorGet);

        if (!isValidUuid(args.recommendation_id)) {
            this.error('Invalid recommendation ID format. Run `adapty asa budget-advisor list` to find it.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const detail = await fetchBudgetAdvisorRecommendation(client, args.recommendation_id);
        const { recommendation } = detail;
        const { card } = recommendation;
        const log = this.log.bind(this);

        for (const line of describeAdvisorRecommendation(recommendation)) {
            log(line);
        }

        for (const line of this.why(recommendation, detail)) {
            log(line);
        }

        for (const row of card.campaigns) {
            log(this.facts(row));
        }

        log(`Managed by: ${this.managers(detail)}`);

        if (detail.last_action) {
            log(`Last action: ${this.action(detail.last_action)}`);
        }

        if (recommendation.kind === 'add' || recommendation.kind === 'move') {
            for (const line of [
                ...describeAdvisorFollowup('Day 3', detail.followup_3d, card),
                ...describeAdvisorFollowup('Day 7', detail.followup_7d, card),
            ]) {
                log(line);
            }
        }

        log(`Refreshed at: ${recommendation.refreshed_at ?? 'n/a'}; expires at: ${recommendation.expires_at ?? 'n/a'}`);

        if (recommendation.resolved_at !== null || recommendation.closed_reason !== null) {
            log(`Closed: ${recommendation.resolved_at ?? 'n/a'}${recommendation.closed_reason === null ? '' : ` (${recommendation.closed_reason})`}`);
        }

        if (BUDGET_ADVISOR_LIVE_STATUSES.includes(recommendation.status)) {
            log('');

            if (recommendation.is_applicable) {
                log(`Apply: adapty asa budget-advisor apply ${recommendation.recommendation_id}`);
            }

            log(`Dismiss: adapty asa budget-advisor dismiss ${recommendation.recommendation_id} --reason <reason>`);
        }

        return detail;
    }

    private action(action: AsaBudgetAdvisorActionDTO): string {
        const variant = action.variant === null ? '' : `, variant ${action.variant}`;
        const reason = action.reason === null ? '' : `, reason ${action.reason}`;

        return `${action.action_type} ${action.status} via ${action.via} at ${action.created_at ?? 'n/a'}${variant}${reason}`;
    }

    private facts(row: AsaBudgetAdvisorCampaignRow): string {
        const budgetUse = row.budget_use_7d === null ? 'n/a' : `${Math.round(row.budget_use_7d * 100)}%`;
        const hold = row.hold_reason === null ? '' : `; held: ${row.hold_reason}`;

        return `${row.name} (${row.id}), ${row.app}, ${row.type}, zone ${row.zone}: `
            + `${advisorUsd(row.spend_30d_usd)} spent in 30 days, ROAS ${ratio(row.roas_predicted)} predicted (index ${ratio(row.roas_index)}), `
            + `paid ${row.paid} (expected ${ratio(row.paid_expected)}), budget ${row.daily_budget} ${row.currency}, `
            + `capped ${row.capped_days_7} of the last 7 days, budget use ${budgetUse}${hold}`;
    }

    private managers(detail: AsaBudgetAdvisorRecommendationDetailDTO): string {
        if (detail.managed_by.length === 0) {
            return 'nothing else';
        }

        return describeAdvisorManagers(detail.managed_by);
    }

    private weak(why: AsaBudgetAdvisorWhyWeak): string[] {
        return why.countries.map((country) => {
            const gap = country.gap_usd === null ? '' : `, ${advisorUsd(country.gap_usd)} below the average`;

            return `  - ${country.country}: ${advisorUsd(country.spend_usd)} spent, ROAS ${ratio(country.roas_predicted)}${gap}`;
        });
    }

    private why(
        recommendation: AsaBudgetAdvisorRecommendationDTO,
        detail: AsaBudgetAdvisorRecommendationDetailDTO,
    ): string[] {
        const { card } = recommendation;
        const [add] = card.add ?? [];
        const [move] = card.move ?? [];
        const [check] = card.check ?? [];
        const [early] = card.early ?? [];

        if (add !== undefined) {
            return ['Why:', ...add.reasons.map(reason => `  - ${reason}`)];
        }

        if (move !== undefined) {
            const receiver = advisorCampaignLabel(card, move.to_campaign_id);
            const gap = move.gap_month_usd === null ? '' : `; ${advisorUsd(move.gap_month_usd)} a month below the average`;

            return [
                `Why: a weak campaign (${move.why.type}); ${advisorUsd(move.move_usd_day)} a day goes to ${receiver}, `
                + `the donor loses ${advisorUsd(move.lost_month_usd)} of revenue a month${gap}`,
                ...this.weak(move.why),
            ];
        }

        if (check !== undefined) {
            const gap = check.gap_month_usd === null ? '' : `, ${advisorUsd(check.gap_month_usd)} a month below the average`;

            const suggested = check.suggested_daily_budget === null || check.suggested_daily_budget === undefined
                ? []
                : [`Suggested daily budget: ${check.suggested_daily_budget} ${recommendation.currency}`];

            const templates = (detail.rule_templates ?? []).length;

            return [
                `Why: a weak campaign (${check.why.type}) and no campaign of the app to move its money to${gap}`,
                ...this.weak(check.why),
                ...suggested,
                ...(templates > 0 ? [`Keyword rule templates: ${templates}; each item of rule_templates in --json is a body for asa automations create --file`] : []),
            ];
        }

        if (early !== undefined) {
            return [
                `Why: fewer than 10 paying users; trials ${early.trials} (${early.trials_open} open), paid ${early.paid}, `
                + `expected ${ratio(early.paid_expected)}, at the average ${ratio(early.paid_at_benchmark)}; verdict ${early.verdict}`,
            ];
        }

        return [];
    }
}
