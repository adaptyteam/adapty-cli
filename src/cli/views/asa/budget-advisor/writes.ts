import { applyCommand, dismissCommand } from './commands.js';
import { budgetChange, campaignLabel, describeLeg, describeManagers, receiverCurrency } from './format.js';

import type {
    AdvisorAction,
    AdvisorApplyResult,
    AdvisorDetail,
    AdvisorRecommendation,
    ApplyAmount,
    ApplyDecision,
    ApplyPlan,
    ApplyRefusal,
    CardVersion,
    DismissPlan,
    DismissRefusal,
} from '../../../../sdk/asa/index.js';

export type RuleFlags = { insurance: boolean; seasonReturn: boolean };

/** What the person asked for, as the refusals need it to say what was confirmed and to build the next command. */
export type ApplyAsked = RuleFlags & {
    key?: string | undefined;
    refreshedAt?: CardVersion | undefined;
    resume?: string | undefined;
    variant?: string | undefined;
};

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
        return 'the insurance rules';
    }

    return seasonReturn ? 'the season return rule' : 'no rules';
};

/** An unfinished apply by its id, when and how it was started. */
export const attemptText = (action: AdvisorAction): string =>
    `${action.action_id} (started ${action.created_at ?? 'at an unknown time'} via ${action.via}, status ${action.status})`;

/**
 * What finishing an unfinished raise does to the rules. The server creates the rule set that apply asked for, and the
 * service does not show which one it was; only an apply that asked for none takes the set this one asks for.
 */
const resumedRulesText = (rules: RuleFlags): string =>
    'The server finishes it at that budget and creates the rule set that apply asked for (insurance, season return or '
    + 'none), which the service does not show; only if it asked for none does it create '
    + `${rulesText(rules)}, as asked here. The answer lists the rules created.`;

/** The change an apply makes: the summary of its confirmation. */
export const applySummary = (recommendation: AdvisorRecommendation, plan: ApplyPlan, rules: RuleFlags): string => {
    const { card, currency } = recommendation;
    const { amount, continues } = plan;
    const campaign = campaignLabel(card, recommendation.campaign_external_id);
    const variant = 'variant_id' in amount ? recommendation.variants.find(item => item.variant_id === amount.variant_id) : undefined;
    const after = 'daily_budget' in amount ? amount.daily_budget : (variant?.daily_budget ?? '?');
    const prefix = continues === undefined ? 'Apply' : `Finish the unfinished apply ${attemptText(continues)} of`;

    if (recommendation.kind === 'move') {
        const receiver = campaignLabel(card, recommendation.receiver_campaign_external_id);
        const target = variant?.receiver_daily_budget;

        const receiverAfter = target === null || target === undefined
            ? 'its budget plus what the first one frees'
            : `${target} ${receiverCurrency(recommendation)}`;

        return `${prefix} the budget advisor move in Apple Ads: ${campaign} ${recommendation.daily_budget} -> ${after} ${currency}, `
            + `then ${receiver} ${recommendation.receiver_daily_budget ?? '?'} ${receiverCurrency(recommendation)} -> ${receiverAfter}`
            + (continues === undefined ? '' : '. The server finishes it at that budget.');
    }

    const raise = `${prefix} the budget advisor raise in Apple Ads: ${campaign} daily budget ${recommendation.daily_budget} -> `
        + `${after} ${currency} (${budgetChange(recommendation.daily_budget, after)})`;

    return continues === undefined ? `${raise}, with ${rulesText(rules)}` : `${raise}. ${resumedRulesText(rules)}`;
};

/** The command that confirms a plan of this card, as it is now. */
const planCommand = (detail: AdvisorDetail, plan: ApplyPlan, asked: ApplyAsked, key?: string) =>
    applyCommand(detail.recommendation.recommendation_id, plan.amount, plan.body.refreshed_at, {
        insurance: asked.insurance,
        key,
        resume: plan.continues?.action_id,
        seasonReturn: asked.seasonReturn,
        yes: true,
    });

/**
 * A key the caller chose goes on with the very same body: the server answers a repeat from its first call, which may
 * be the call that changed the card. A command with a key of its own needs no key printed: it makes a new one.
 */
const REPEAT_NOTE = 'The command keeps your --idempotency-key: if your command repeats a call whose answer was lost and that '
    + 'call made this change of the card, the server answers from it and sends nothing again; otherwise it does what is '
    + 'shown above.';

const keyNote = (key: string | undefined): string => (key === undefined ? '' : `\n${REPEAT_NOTE}`);

/** What an apply of the card as it is now would do, after the card turned out not to be in the confirmed state. */
const nowText = (detail: AdvisorDetail, now: ApplyDecision, asked: ApplyAsked, key?: string): string => {
    if ('refusal' in now) {
        return `As it is now: ${describeApplyRefusal(detail, now.refusal, asked)}`;
    }

    return `As it is now it would do: ${applySummary(detail.recommendation, now.plan, asked)}\nIf you agree, run:\n  `
        + planCommand(detail, now.plan, asked, key) + keyNote(key);
};

/** A card that says an apply is unfinished without naming it: no apply or dismissal can show what it would do. */
export const attemptUnknownText = (recommendation: AdvisorRecommendation, write: 'apply' | 'dismissal'): string => {
    const state = recommendation.status === 'partial'
        ? 'an apply changed some of its budgets and did not finish'
        : 'an apply is in flight, or ended with Apple\'s answer lost';

    const what = write === 'apply' ? 'what an apply would finish' : 'what a dismissal would end';

    return `The recommendation is ${recommendation.status}: ${state}, but the service did not name that apply, so ${what} `
        + 'cannot be shown. Nothing was sent. Read it again in a minute with '
        + `\`adapty asa budget-advisor get ${recommendation.recommendation_id}\`; \`adapty asa budget-advisor journal\` lists `
        + 'the applies and the budgets they changed.';
};

/** Why an apply stops before anything is sent, in words, with the command that does what can be done. */
export const describeApplyRefusal = (detail: AdvisorDetail, refusal: ApplyRefusal, asked: ApplyAsked): string => {
    const { recommendation } = detail;

    switch (refusal.code) {
        case 'budget_advisor_recommendation_not_open_error': {
            if (refusal.reason === 'closed') {
                const reason = recommendation.closed_reason === null ? '' : ` (${recommendation.closed_reason})`;

                return `The recommendation is ${recommendation.status}${reason}: there is nothing to apply. `
                    + 'Run `adapty asa budget-advisor list` for the live ones.';
            }

            if (refusal.reason === 'resume_gone') {
                const current = detail.last_action?.action_type === 'apply' ? `; its last apply is ${attemptText(detail.last_action)}` : '';

                const key = refusal.sameBody ? asked.key : undefined;

                return `The apply you confirmed to finish (${refusal.resumed}) is not the unfinished apply of this recommendation `
                    + `now${current}. Nothing was sent. ${nowText(detail, refusal.now, asked, key)}`;
            }

            return `The recommendation was issued again since the version you confirmed (${asked.refreshedAt ?? 'none'}); `
                + `it is now ${refusal.current ?? 'none'}. Nothing was sent. ${nowText(detail, refusal.now, asked)}`;
        }

        case 'budget_advisor_apply_unfinished_error': {
            const { now, unfinished } = refusal;

            const started = `An apply of this recommendation is unfinished, at ${amountText(recommendation, unfinished.amount)}.`;

            // The key goes on only with the same body: the server answers a repeat of the call that left it unfinished
            const key = refusal.reason === 'resume_required' && refusal.sameBody ? asked.key : undefined;

            const lead = refusal.reason === 'resume_required'
                ? 'Your command confirms a new apply, and the server would finish that one instead. Nothing was sent.'
                : 'It is finished only at its own budget, not at the one asked. Nothing was sent.';

            return `${started} ${lead}\n${applySummary(recommendation, now, asked)}\n`
                + `If you agree, run:\n  ${planCommand(detail, now, asked, key)}${keyNote(key)}`;
        }

        case 'budget_advisor_not_applicable_error': {
            return refusal.reason === 'cross_currency'
                ? `This recommendation cannot be applied: the two campaigns budget in different currencies (${recommendation.currency} `
                + `and ${receiverCurrency(recommendation)}); change both budgets in Apple Ads yourself.`
                : `This recommendation cannot be applied: a ${recommendation.kind} recommendation is advice only and changes no budget.`;
        }

        case 'budget_advisor_variant_not_offered_error': {
            return `This recommendation does not offer ${asked.variant ?? 'that variant'}; it offers ${refusal.offered.join(', ')}.`;
        }

        case 'budget_advisor_rules_not_allowed_error': {
            return `--insurance and --season-return go only with a raise (add), not with a ${recommendation.kind}.`;
        }

        case 'budget_advisor_campaign_managed_error': {
            return `The budget is also managed by ${describeManagers(refusal.managers)}: the advisor does not apply over it. `
                + 'Stop that first, or dismiss the recommendation with --reason handled_elsewhere.';
        }

        case 'unfinished_apply_unknown': {
            return attemptUnknownText(recommendation, 'apply');
        }

        case 'variant_required': {
            return `Pass --variant (${refusal.offered.join(', ')}) or --daily-budget: the recommendation names no single variant.`;
        }
    }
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

/** The raise above +40%, as far as Apple confirmed it: applied, not applied, or not known until an apply checks. */
const aboveStepMax = (outcome: null | string | undefined): string => {
    if (outcome === 'applied') {
        return 'The raise is above +40% of the budget before it: it is applied, and no ladder rule follows it.';
    }

    const planned = 'The planned raise of the campaign that receives is above +40% of its budget';

    return outcome === 'refused' || outcome === 'not_sent'
        ? `${planned}; it is not applied.`
        : `${planned}; whether it is applied is not known until the apply that finishes this one reads its budget at Apple.`;
};

/**
 * What a person must know after an apply. A half-done move says which half: a receiver Apple refused is sent afresh
 * by the next apply, one whose answer was lost may have landed, and the next apply reads its budget at Apple first.
 * Nothing is called applied that Apple did not confirm.
 */
export const applyWarnings = (result: AdvisorApplyResult): string[] => {
    const warnings: string[] = [];
    const receiver = result.action.legs.find(leg => leg.role === 'receiver');

    // The finish of this very apply: run, it shows the change and asks (a new key, so not a replay of this answer)
    const again = 'To finish it, run `adapty asa budget-advisor apply '
        + `${result.recommendation.recommendation_id} --resume ${result.action.action_id}\` (without --idempotency-key)`;

    if (result.outcome === 'partial' && receiver?.outcome === 'unknown') {
        warnings.push('Half done, or done: the campaign that gives has its new budget, and Apple\'s answer for the one that '
            + `receives was lost, so its budget may have changed. ${again}: the server reads that budget at Apple and `
            + 'finishes or records the move. Nothing is reverted automatically.');
    } else if (result.outcome === 'partial') {
        const code = receiver?.error_code ? ` (${receiver.error_code})` : '';

        warnings.push(`Half done: the campaign that gives has its new budget; Apple refused the one that receives${code}, `
            + `so its budget is unchanged. ${again}: it is sent afresh. Nothing is reverted automatically.`);
    }

    // The server flags the plan: the raise is applied only when Apple took the leg that receives it
    if (result.warnings.includes('above_step_max')) {
        warnings.push(aboveStepMax(receiver?.outcome ?? (result.outcome === 'applied' ? 'applied' : undefined)));
    }

    if (result.rules?.status === 'failed') {
        warnings.push(`The rules were not created (${result.rules.reason ?? 'unknown reason'}); the budget stays applied.`);
    }

    return warnings;
};

/** What a dismissal does to a half-done apply: it ends it for good. A half-done card that names none is refused. */
const halfDoneText = (abandons: AdvisorAction | undefined): string => {
    if (abandons !== undefined) {
        return `; it ends the unfinished apply ${attemptText(abandons)}: the budgets it changed stay as they are, nothing is `
            + 'reverted, and it can no longer be finished';
    }

    return '';
};

/** The change a dismissal makes, in one line. */
export const dismissSummary = (
    recommendation: AdvisorRecommendation,
    reason: string,
    abandons?: AdvisorAction,
): string => {
    const campaign = campaignLabel(recommendation.card, recommendation.campaign_external_id);
    const halfDone = halfDoneText(abandons);

    return `Dismiss the budget advisor ${recommendation.kind} for ${campaign} (${reason}): no budget changes, `
        + `and the same advice is not shown again for 14 days${halfDone}`;
};

/** What the person asked a dismissal for, as its refusals need it to build the next command. */
export type DismissAsked = {
    abandon?: string | undefined;
    comment?: string | undefined;
    key?: string | undefined;
    reason: string;
    refreshedAt?: CardVersion | undefined;
};

const dismissPlanCommand = (recommendation: AdvisorRecommendation, plan: DismissPlan, asked: DismissAsked): string =>
    dismissCommand(recommendation.recommendation_id, asked.reason, plan.body.refreshed_at, {
        abandon: plan.abandons?.action_id,
        comment: asked.comment,
        // The body is the one asked (the apply it leaves is not in it), so a key the caller chose stays
        key: asked.key,
        yes: true,
    });

export const describeDismissRefusal = (
    recommendation: AdvisorRecommendation,
    refusal: DismissRefusal,
    asked: DismissAsked,
): string => {
    const id = recommendation.recommendation_id;

    if (refusal.reason === 'changed') {
        const { now } = refusal;

        const lead = `The recommendation was issued again since the version you confirmed (${asked.refreshedAt ?? 'none'}); `
            + `it is now ${refusal.current ?? 'none'}. Nothing was sent.`;

        if ('refusal' in now) {
            return `${lead} As it is now: ${describeDismissRefusal(recommendation, now.refusal, asked)}`;
        }

        // A new version, so a new body: a key the caller chose does not go with it
        return `${lead} As it is now it would do: ${dismissSummary(recommendation, asked.reason, now.abandons)}\nIf you agree, `
            + `run:\n  ${dismissPlanCommand(recommendation, now, { ...asked, key: undefined })}`;
    }

    if (refusal.reason === 'attempt_unknown') {
        return attemptUnknownText(recommendation, 'dismissal');
    }

    if (refusal.reason === 'abandon_required' || refusal.reason === 'abandon_gone') {
        const lead = refusal.reason === 'abandon_required'
            ? 'An apply of this recommendation is unfinished now, and your command does not name it.'
            : `The apply you confirmed to leave half done (${refusal.abandoned ?? ''}) is not the unfinished apply of this `
                + 'recommendation now.';

        return `${lead} Nothing was sent. As it is now it would do: ${dismissSummary(recommendation, asked.reason, refusal.now.abandons)}`
            + `\nIf you agree, run:\n  ${dismissPlanCommand(recommendation, refusal.now, asked)}${keyNote(asked.key)}`;
    }

    if (recommendation.status === 'applying') {
        return 'An apply of this recommendation is in flight, or ended with Apple\'s answer lost (status applying): it cannot '
            + `be dismissed now. Read it again with \`adapty asa budget-advisor get ${id}\`: an apply that ended is finished `
            + 'with the apply command it shows.';
    }

    return `The recommendation is already ${recommendation.status}: there is nothing to dismiss.`;
};

/** The lines of a dismissal's answer: what the server says the recommendation is now, not what was asked. */
export const dismissReport = (answer: AdvisorRecommendation, reason: string, replayed: boolean): string => {
    const dismissed = answer.status === 'dismissed';

    return [
        ...(replayed ? ['Already applied earlier — showing the stored result.'] : []),
        dismissed
            ? `Dismissed (${reason}). The same advice is not shown again for 14 days.`
            : `The recommendation is ${answer.status}.`,
        ...(dismissed && (answer.kind === 'add' || answer.kind === 'move')
            ? [`What the campaigns did without it, on day 3 and day 7: adapty asa budget-advisor get ${answer.recommendation_id}`]
            : []),
    ].join('\n');
};
