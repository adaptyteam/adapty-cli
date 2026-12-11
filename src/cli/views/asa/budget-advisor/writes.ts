import { applyCommand, dismissCommand } from './commands.js';
import { budgetChange, campaignLabel, describeLeg, describeManagers, receiverCurrency } from './format.js';

import type {
    AdvisorApplyResult,
    AdvisorDetail,
    AdvisorRecommendation,
    ApplyAmount,
    ApplyDecision,
    ApplyPlan,
    ApplyRefusal,
    CardVersion,
    DismissRefusal,
} from '../../../../sdk/asa/index.js';

export type RuleFlags = { insurance: boolean; seasonReturn: boolean };

/** An amount as a person reads it: the variant and its budget, or the own budget, in the campaign currency. */
export const amountText = (recommendation: AdvisorRecommendation, amount: ApplyAmount): string => {
    if ('daily_budget' in amount) {
        return `${amount.daily_budget} ${recommendation.currency}`;
    }

    const variant = recommendation.variants.find(item => item.variant_id === amount.variant_id);

    return variant === undefined ? amount.variant_id : `${amount.variant_id} (${variant.daily_budget} ${recommendation.currency})`;
};

const rulesText = ({ insurance, seasonReturn }: RuleFlags): string => {
    if (insurance) {
        return ', with the insurance rules';
    }

    return seasonReturn ? ', with the season return rule' : '';
};

/** The change an apply makes, in one line: the summary of its confirmation. */
export const applySummary = (recommendation: AdvisorRecommendation, plan: ApplyPlan, rules: RuleFlags): string => {
    const { card, currency } = recommendation;
    const { amount, continues } = plan;
    const campaign = campaignLabel(card, recommendation.campaign_external_id);
    const variant = 'variant_id' in amount ? recommendation.variants.find(item => item.variant_id === amount.variant_id) : undefined;
    const after = 'daily_budget' in amount ? amount.daily_budget : (variant?.daily_budget ?? '?');

    const prefix = continues === undefined
        ? 'Apply'
        : `Finish the unfinished apply of ${continues.created_at ?? 'an earlier call'} (status ${recommendation.status}) of`;

    // The server finishes an unfinished apply with the rule set that apply asked for, whatever this body asks
    const suffix = continues === undefined ? '' : '; the server finishes it at that budget and with the rules that apply asked for, if any';

    if (recommendation.kind === 'move') {
        const receiver = campaignLabel(card, recommendation.receiver_campaign_external_id);
        const target = variant?.receiver_daily_budget;

        const receiverAfter = target === null || target === undefined
            ? 'its budget plus what the first one frees'
            : `${target} ${receiverCurrency(recommendation)}`;

        return `${prefix} the budget advisor move in Apple Ads: ${campaign} ${recommendation.daily_budget} -> ${after} ${currency}, `
            + `then ${receiver} ${recommendation.receiver_daily_budget ?? '?'} ${receiverCurrency(recommendation)} -> ${receiverAfter}${suffix}`;
    }

    return `${prefix} the budget advisor raise in Apple Ads: ${campaign} daily budget ${recommendation.daily_budget} -> ${after} ${currency} `
        + `(${budgetChange(recommendation.daily_budget, after)})${continues === undefined ? rulesText(rules) : ''}${suffix}`;
};

/** Why an apply stops before anything is sent, in words, with the command that does what can be done. */
export const describeApplyRefusal = (
    detail: AdvisorDetail,
    refusal: ApplyRefusal,
    asked: RuleFlags & { refreshedAt?: CardVersion | undefined; variant?: string | undefined },
): string => {
    const { recommendation } = detail;
    const id = recommendation.recommendation_id;

    switch (refusal.code) {
        case 'budget_advisor_recommendation_not_open_error': {
            if (refusal.reason === 'closed') {
                const reason = recommendation.closed_reason === null ? '' : ` (${recommendation.closed_reason})`;

                return `The recommendation is ${recommendation.status}${reason}: there is nothing to apply. `
                    + 'Run `adapty asa budget-advisor list` for the live ones.';
            }

            return `The recommendation was issued again since the version you confirmed (${asked.refreshedAt ?? 'none'}); `
                + `it is now ${refusal.current ?? 'none'}. Nothing was sent. ${nowText(detail, refusal.now, asked)}`;
        }

        case 'budget_advisor_not_applicable_error': {
            if (refusal.reason === 'variant_not_offered') {
                return `This recommendation does not offer ${asked.variant ?? 'that variant'}; it offers ${refusal.offered.join(', ')}.`;
            }

            return refusal.reason === 'cross_currency'
                ? `This recommendation cannot be applied: the two campaigns budget in different currencies (${recommendation.currency} `
                + `and ${receiverCurrency(recommendation)}); change both budgets in Apple Ads yourself.`
                : `This recommendation cannot be applied: a ${recommendation.kind} recommendation is advice only and changes no budget.`;
        }

        case 'budget_advisor_rules_not_allowed_error': {
            return `--insurance and --season-return go only with a raise (add), not with a ${recommendation.kind}.`;
        }

        case 'budget_advisor_campaign_managed_error': {
            return `The budget is also managed by ${describeManagers(refusal.managers)}: the advisor does not apply over it. `
                + 'Stop that first, or dismiss the recommendation with --reason handled_elsewhere.';
        }

        case 'budget_advisor_apply_unfinished_error': {
            const { action, amount } = refusal.unfinished;
            const started = `The last apply of this recommendation (${action.created_at ?? 'an earlier call'}) is unfinished`;
            const version = asked.refreshedAt === undefined ? recommendation.refreshed_at : asked.refreshedAt;
            const command = applyCommand(id, amount, version);

            return refusal.reason === 'rules'
                ? `${started}: it is finished at ${amountText(recommendation, amount)} with the rules that apply asked for, if any, `
                + `and --insurance or --season-return cannot change them. Run it without them:\n  ${command}`
                : `${started} at ${amountText(recommendation, amount)}: it is finished only at that budget. Run:\n  ${command}`;
        }

        case 'variant_required': {
            return `Pass --variant (${refusal.offered.join(', ')}) or --daily-budget: the recommendation names no single variant.`;
        }
    }
};

/** What an apply of the card as it is now would do, after a refusal of the version the person confirmed. */
const nowText = (detail: AdvisorDetail, now: ApplyDecision, rules: RuleFlags): string => {
    const { recommendation } = detail;

    if ('refusal' in now) {
        return `As it is now: ${describeApplyRefusal(detail, now.refusal, rules)}`;
    }

    const command = applyCommand(recommendation.recommendation_id, now.plan.amount, recommendation.refreshed_at, rules);

    return `As it is now it would do: ${applySummary(recommendation, now.plan, rules)}. To apply that, run:\n  ${command}`;
};

/** The lines of an apply's answer. */
export const applyReport = (result: AdvisorApplyResult, replayed: boolean): string => {
    const { recommendation } = result;
    const until = result.action.rules.map(rule => `${rule.role} until ${rule.ends_on}`).join(', ');

    return [
        ...(replayed ? ['Already applied earlier — showing the stored result.'] : []),
        ...(result.outcome === 'applied' && !replayed ? ['Applied in Apple Ads.'] : []),
        ...result.action.legs.map(leg => `  ${describeLeg(recommendation, leg)}`),
        ...(result.rules?.status === 'created' ? [`Rules created: ${until || result.rules.rule_ids.join(', ')}`] : []),
        ...(result.outcome === 'refused' ? [] : [`Results on day 3 and day 7: adapty asa budget-advisor get ${recommendation.recommendation_id}`]),
    ].join('\n');
};

/**
 * What a person must know after an apply. A half-done move says which half: a receiver Apple refused is sent afresh
 * by the next apply, one whose answer was lost may have landed, and the next apply reads its budget at Apple first.
 */
export const applyWarnings = (result: AdvisorApplyResult): string[] => {
    const warnings: string[] = [];
    const receiver = result.action.legs.find(leg => leg.role === 'receiver');
    const again = 'Run apply again with a new idempotency key (leave out --idempotency-key)';

    if (result.outcome === 'partial' && receiver?.outcome === 'unknown') {
        warnings.push('Half done, or done: the campaign that gives has its new budget, and Apple\'s answer for the one that '
            + `receives was lost, so its budget may have changed. ${again}: it reads that budget at Apple and finishes or `
            + 'records the move. Nothing is reverted automatically.');
    } else if (result.outcome === 'partial') {
        const code = receiver?.error_code ? ` (${receiver.error_code})` : '';

        warnings.push(`Half done: the campaign that gives has its new budget; Apple refused the one that receives${code}, `
            + `so its budget is unchanged. ${again} to send it afresh. Nothing is reverted automatically.`);
    }

    if (result.warnings.includes('above_step_max')) {
        warnings.push('The raise is above +40%: it is applied, and no ladder rule follows it.');
    }

    if (result.rules?.status === 'failed') {
        warnings.push(`The rules were not created (${result.rules.reason ?? 'unknown reason'}); the budget stays applied.`);
    }

    return warnings;
};

/** The change a dismissal makes, in one line. */
export const dismissSummary = (recommendation: AdvisorRecommendation, reason: string): string => {
    const campaign = campaignLabel(recommendation.card, recommendation.campaign_external_id);
    const halfDone = recommendation.status === 'partial' ? '; the cut already made stays, nothing is reverted' : '';

    return `Dismiss the budget advisor ${recommendation.kind} for ${campaign} (${reason}): no budget changes, `
        + `and the same advice is not shown again for 14 days${halfDone}`;
};

export const describeDismissRefusal = (
    recommendation: AdvisorRecommendation,
    refusal: DismissRefusal,
    asked: { comment?: string | undefined; reason: string; refreshedAt?: CardVersion | undefined },
): string => {
    const id = recommendation.recommendation_id;

    if (refusal.reason === 'changed') {
        return `The recommendation was issued again since the version you confirmed (${asked.refreshedAt ?? 'none'}); `
            + `it is now ${refusal.current ?? 'none'}. Nothing was sent. Read it again with \`adapty asa budget-advisor get ${id}\`, `
            + `and to dismiss it as it is now, run:\n  ${dismissCommand(id, asked.reason, refusal.current, { comment: asked.comment })}`;
    }

    if (recommendation.status === 'applying') {
        return 'An apply of this recommendation is in flight (status applying): it cannot be dismissed now. '
            + `Read it again in a few minutes: adapty asa budget-advisor get ${id}`;
    }

    return `The recommendation is already ${recommendation.status}: there is nothing to dismiss.`;
};

/** The lines of a dismissal's answer. */
export const dismissReport = (recommendation: AdvisorRecommendation, reason: string, replayed: boolean): string => [
    replayed ? 'Already applied earlier — showing the stored result.' : `Dismissed (${reason}). The same advice is not shown again for 14 days.`,
    ...(recommendation.kind === 'add' || recommendation.kind === 'move'
        ? [`What the campaigns did without it, on day 3 and day 7: adapty asa budget-advisor get ${recommendation.recommendation_id}`]
        : []),
].join('\n');
