import { Args, Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, fetchBudgetAdvisorRecommendation, noteReplay } from '../../../lib/asa-client.js';
import {
    advisorBudgetChange,
    advisorCampaignLabel,
    BUDGET_ADVISOR_LIVE_STATUSES,
    BUDGET_ADVISOR_VARIANTS,
    describeAdvisorLeg,
    describeAdvisorManagers,
    idempotencyFlags,
    parseAdvisorBudget,
    recommendedAdvisorVariant,
} from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { ApiError } from '../../../lib/errors.js';
import { isValidUuid } from '../../../lib/flags.js';

import type {
    AsaBudgetAdvisorApplyResultDTO,
    AsaBudgetAdvisorRecommendationDetailDTO,
    AsaBudgetAdvisorRecommendationDTO,
} from '../../../lib/asa-schemas.js';

/** What the apply sets: an offered variant, or an own daily budget (for a move, the donor's). */
type Amount = { daily_budget: string } | { variant_id: string };

type RuleFlags = { 'insurance': boolean; 'season-return': boolean };

export default class AsaBudgetAdvisorApply extends Command {
    static override args = {
        recommendation_id: Args.string({ description: 'Recommendation ID (UUID from asa budget-advisor list)', required: true }),
    };

    static override description
        = 'Apply a budget advisor recommendation (add or move): the new daily budget is written to Apple Ads at once. By default the recommended variant; --variant picks another offered one, --daily-budget sets your own amount (for a move, the new budget of the campaign that gives); --insurance or --season-return also creates the advisor rules for a raise';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-advisor apply UUID',
        '<%= config.bin %> asa budget-advisor apply UUID --variant step_40 --insurance',
        '<%= config.bin %> asa budget-advisor apply UUID --daily-budget 135.50',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        'daily-budget': Flags.string({
            description:
                'Your own new daily budget in the campaign currency, at most two decimals (for a move, the new budget of the campaign that gives): a raise stays above the current budget and at most doubles it; a campaign that gives keeps at least half',
            exclusive: ['variant'],
            parse: parseAdvisorBudget,
        }),
        'insurance': Flags.boolean({
            description:
                'With a raise only: also create the insurance rules: on day 7 the budget goes back when the campaign pays back poorly, and a ladder raises it while it keeps hitting the budget (none after a raise of +40% or more)',
            exclusive: ['season-return'],
        }),
        'season-return': Flags.boolean({
            description: 'With a raise made for a season only: also create a rule that sets the budget back on the last day of the season window',
            exclusive: ['insurance'],
        }),
        'variant': Flags.string({
            description: 'An offered variant: step_20 or step_40 for a raise, move for a move; default the recommended one',
            exclusive: ['daily-budget'],
            options: BUDGET_ADVISOR_VARIANTS,
        }),
    };

    async run(): Promise<AsaBudgetAdvisorApplyResultDTO> {
        const { args, flags } = await this.parse(AsaBudgetAdvisorApply);
        const id = args.recommendation_id;

        if (!isValidUuid(id)) {
            this.error('Invalid recommendation ID format. Run `adapty asa budget-advisor list` to find it.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const detail = await fetchBudgetAdvisorRecommendation(client, id);
        const { recommendation } = detail;

        this.checkApplicable(detail, flags);

        const amount = this.amount(detail, flags);

        const body = {
            refreshed_at: recommendation.refreshed_at,
            ...amount,
            ...(flags.insurance ? { insurance: true } : {}),
            ...(flags['season-return'] ? { season_return: true } : {}),
        };

        await confirmMutation(
            this,
            {
                body,
                method: 'POST',
                path: `/budget-advisor/recommendations/${id}/apply/`,
                summary: this.summary(recommendation, amount, flags),
            },
            flags.yes,
        );

        let outcome: { replayed: boolean; result: AsaBudgetAdvisorApplyResultDTO };

        try {
            outcome = await asaWrite<AsaBudgetAdvisorApplyResultDTO>(client, 'post', `/budget-advisor/recommendations/${id}/apply`, {
                body,
                idempotencyKey: flags['idempotency-key'],
            });
        } catch (error) {
            // 400 is Apple's refusal of the first write (or a campaign without a budget yet): nothing was changed
            if (error instanceof ApiError && error.statusCode === 400) {
                error.message = `Refused: ${error.message}. Nothing was changed and the recommendation stays open.`;
            }

            throw error;
        }

        const { replayed, result } = outcome;

        noteReplay(replayed, this.log.bind(this));
        this.report(result, replayed);

        return result;
    }

    /** Stops before the confirmation what the server refuses anyway: closed advice, advice only, other managers. */
    private checkApplicable(detail: AsaBudgetAdvisorRecommendationDetailDTO, flags: RuleFlags): void {
        const { recommendation } = detail;

        if (!BUDGET_ADVISOR_LIVE_STATUSES.includes(recommendation.status)) {
            const reason = recommendation.closed_reason === null ? '' : ` (${recommendation.closed_reason})`;

            this.error(
                `The recommendation is ${recommendation.status}${reason}: there is nothing to apply. Run \`adapty asa budget-advisor list\` for the live ones.`,
                { exit: 1 },
            );
        }

        if (!recommendation.is_applicable) {
            const why = recommendation.not_applicable_reason === 'cross_currency'
                ? 'the two campaigns budget in different currencies; change the budgets in Apple Ads yourself'
                : `a ${recommendation.kind} recommendation is advice only and changes no budget`;

            this.error(`This recommendation cannot be applied: ${why}.`, { exit: 1 });
        }

        if ((flags.insurance || flags['season-return']) && recommendation.kind !== 'add') {
            this.error('--insurance and --season-return go only with a raise (add), not with a move.', { exit: 2 });
        }

        if (detail.managed_by.length > 0) {
            this.error(
                `The budget is also managed by ${describeAdvisorManagers(detail.managed_by)}: the advisor does not apply over it. Stop that first, or dismiss the recommendation with --reason handled_elsewhere.`,
                { exit: 1 },
            );
        }
    }

    private amount(detail: AsaBudgetAdvisorRecommendationDetailDTO, flags: { 'daily-budget'?: string | undefined; 'variant'?: string | undefined }): Amount {
        const { recommendation } = detail;
        const offered = recommendation.variants.map(variant => variant.variant_id).join(', ');

        if (flags['daily-budget'] !== undefined) {
            return { daily_budget: flags['daily-budget'] };
        }

        if (flags.variant !== undefined) {
            if (!recommendation.variants.some(variant => variant.variant_id === flags.variant)) {
                this.error(`This recommendation does not offer ${flags.variant}; it offers ${offered}.`, { exit: 2 });
            }

            return { variant_id: flags.variant };
        }

        const unfinished = this.unfinished(detail);

        if (unfinished !== undefined) {
            this.log('The last apply of this recommendation is unfinished: it is finished at the same budget.');

            return unfinished;
        }

        const recommended = recommendedAdvisorVariant(recommendation);

        if (recommended === undefined) {
            this.error(`Pass --variant (${offered}) or --daily-budget: the recommendation names no single variant.`, { exit: 2 });
        }

        return { variant_id: recommended.variant_id };
    }

    private report(result: AsaBudgetAdvisorApplyResultDTO, replayed: boolean): void {
        const log = this.log.bind(this);
        const { recommendation } = result;

        if (result.outcome === 'applied' && !replayed) {
            log('Applied in Apple Ads.');
        }

        for (const leg of result.action.legs) {
            log(`  ${describeAdvisorLeg(recommendation, leg)}`);
        }

        if (result.outcome === 'partial') {
            this.warn(
                'Half done: the campaign that gives has its new budget, the one that receives does not. Run the same command again (without --idempotency-key) to finish the move; nothing is reverted automatically.',
            );
        }

        if (result.warnings.includes('above_step_max')) {
            this.warn('The raise is above +40%: it is applied, and no ladder rule follows it.');
        }

        if (result.rules?.status === 'created') {
            const until = result.action.rules.map(rule => `${rule.role} until ${rule.ends_on}`).join(', ');
            log(`Rules created: ${until || result.rules.rule_ids.join(', ')}`);
        }

        if (result.rules?.status === 'failed') {
            this.warn(`The rules were not created (${result.rules.reason ?? 'unknown reason'}); the budget stays applied.`);
        }

        if (result.outcome !== 'refused') {
            log(`Results on day 3 and day 7: adapty asa budget-advisor get ${recommendation.recommendation_id}`);
        }
    }

    private summary(recommendation: AsaBudgetAdvisorRecommendationDTO, amount: Amount, flags: RuleFlags): string {
        const { card, currency } = recommendation;
        const campaign = advisorCampaignLabel(card, recommendation.campaign_external_id);
        const variant = 'variant_id' in amount ? recommendation.variants.find(item => item.variant_id === amount.variant_id) : undefined;
        const after = 'daily_budget' in amount ? amount.daily_budget : (variant?.daily_budget ?? '?');

        if (recommendation.kind === 'move') {
            const receiver = advisorCampaignLabel(card, recommendation.receiver_campaign_external_id);

            const receiverBudget = variant?.receiver_daily_budget;

            const receiverAfter = receiverBudget === null || receiverBudget === undefined
                ? 'its budget plus what the first one frees'
                : `${receiverBudget} ${currency}`;

            return `Apply the budget advisor move in Apple Ads: ${campaign} ${recommendation.daily_budget} -> ${after} ${currency}, `
                + `then ${receiver} ${recommendation.receiver_daily_budget ?? '?'} ${currency} -> ${receiverAfter}`;
        }

        let rules = '';

        if (flags.insurance) {
            rules = ', with the insurance rules';
        }

        if (flags['season-return']) {
            rules = ', with the season return rule';
        }

        return `Apply the budget advisor raise in Apple Ads: ${campaign} daily budget ${recommendation.daily_budget} -> ${after} ${currency} `
            + `(${advisorBudgetChange(recommendation.daily_budget, after)})${rules}`;
    }

    /** An unfinished apply is continued only at its own budget: the same variant, or the same own amount. */
    private unfinished(detail: AsaBudgetAdvisorRecommendationDetailDTO): Amount | undefined {
        const { last_action: action, recommendation } = detail;

        if (!['applying', 'partial'].includes(recommendation.status) || action?.action_type !== 'apply' || action.variant === null) {
            return undefined;
        }

        if (action.variant !== 'custom') {
            return { variant_id: action.variant };
        }

        const leg = action.legs.find(item => item.campaign_internal_id === recommendation.campaign_internal_id);

        return leg === undefined ? undefined : { daily_budget: leg.daily_budget_after };
    }
}
