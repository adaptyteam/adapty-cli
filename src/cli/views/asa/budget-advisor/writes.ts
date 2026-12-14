import { ApiError } from '../../../../sdk/core/errors.js';

import { applyCommand, dismissCommand } from './commands.js';
import { budgetChange, campaignLabel, describeLeg, describeManagers, hasResults, legLabel, receiverCurrency } from './format.js';

import type {
    AdvisorAction,
    AdvisorApplyPreview,
    AdvisorApplyResult,
    AdvisorDetail,
    AdvisorLeg,
    AdvisorPreviewRule,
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

/** The rule set a command asks for, in words: the server's preview says which rules it makes. */
const askedRulesText = ({ insurance, seasonReturn }: RuleFlags): string => {
    if (insurance) {
        return ' with the insurance rules';
    }

    return seasonReturn ? ' with the season return rule' : '';
};

/** Why the preview leaves an asked rule set out, as the apply's answer would give it in `rules.reason`. */
const RULES_SKIPPED: Record<string, string> = {
    not_the_author: 'rules run as the account that asked for them, and that is not you',
    run_denied: 'the account that asked for them would run them with no organization',
    run_time_passed: 'their run time has passed',
};

const ruleText = (rule: AdvisorPreviewRule): string => `"${rule.name}" (${rule.role}, until ${rule.ends_on})`;

/** The rules the server's preview says the apply creates, or why it creates none. */
const rulesText = (preview: AdvisorApplyPreview): string => {
    if (preview.rules.length > 0) {
        return `with the rules ${preview.rules.map(rule => ruleText(rule)).join('; ')}`;
    }

    if (preview.rules_skipped !== null) {
        return `with no rules: the rules asked for are not created, since ${RULES_SKIPPED[preview.rules_skipped] ?? preview.rules_skipped}`;
    }

    return 'with no rules';
};

/** An unfinished apply by its id, when and how it was started. */
export const attemptText = (action: AdvisorAction): string =>
    `${action.action_id} (started ${action.created_at ?? 'at an unknown time'} via ${action.via}, status ${action.status})`;

const LEG_STATES = {
    applied: 'already changed; the apply checks it is still there',
    to_do: 'still to do',
    unanswered: 'no answer recorded (that apply stopped or is still running), so it may have changed; the apply reads it '
        + 'at Apple',
    unknown: 'Apple\'s answer was lost, so it may have changed; the apply reads it at Apple',
};

/**
 * What is done of a leg: applied, or unknown at Apple, as recorded. A leg with no outcome is still to do in the
 * server's preview, which settles the legs of a dead apply first; in the journal it has no answer yet (`unanswered`).
 */
const legState = (leg: AdvisorLeg, noOutcome: 'to_do' | 'unanswered'): keyof typeof LEG_STATES => {
    if (leg.outcome === 'applied' || leg.outcome === 'unknown') {
        return leg.outcome;
    }

    return leg.outcome === 'refused' || leg.outcome === 'not_sent' ? 'to_do' : noOutcome;
};

/** The budgets of an apply that finishes another, each with what is already done and what is still to do. */
export const finishLines = (
    recommendation: AdvisorRecommendation,
    legs: AdvisorLeg[],
    noOutcome: 'to_do' | 'unanswered',
): string[] => legs.map(leg => `  ${legLabel(recommendation, leg.campaign_internal_id)}, ${leg.role}: `
    + `${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}: ${LEG_STATES[legState(leg, noOutcome)]}`);

/** A leg a new apply sets, in words: a budget it keeps is not sent. */
const legText = (recommendation: AdvisorRecommendation, leg: AdvisorLeg): string => {
    const label = legLabel(recommendation, leg.campaign_internal_id);

    return Number(leg.daily_budget_before) === Number(leg.daily_budget_after)
        ? `${label} stays at ${leg.daily_budget_before} ${leg.currency} (not sent)`
        : `${label} ${leg.daily_budget_before} -> ${leg.daily_budget_after} ${leg.currency}`;
};

/**
 * The change an apply makes, for its confirmation: the budgets and rules the server's preview says it sets. Without a
 * preview the call repeats an earlier one on a card closed since, which the server answers from that call.
 */
export const applySummary = (
    recommendation: AdvisorRecommendation,
    plan: ApplyPlan,
    preview: AdvisorApplyPreview | undefined,
): string => {
    const what = recommendation.kind === 'move' ? 'move' : 'raise';

    if (preview === undefined) {
        return `Repeat the budget advisor apply sent earlier with this key (${amountText(recommendation, plan.amount)}): the `
            + `recommendation is ${recommendation.status} now, so the server answers from that call, or refuses it.`;
    }

    const rules = recommendation.kind === 'move' ? [] : [rulesText(preview)];
    const above = preview.warnings.includes('above_step_max') ? ['The raise is above +40% of the budget before it.'] : [];

    if (plan.continues !== undefined) {
        return [
            `Finish the unfinished apply ${attemptText(plan.continues)} of the budget advisor ${what} in Apple Ads, at its own budgets:`,
            ...finishLines(recommendation, preview.legs, 'to_do'),
            ...rules.map(text => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`),
            ...above,
        ].join('\n');
    }

    if (recommendation.kind === 'move') {
        return `Apply the budget advisor move in Apple Ads: ${preview.legs.map(leg => legText(recommendation, leg)).join(', then ')}`;
    }

    const [leg] = preview.legs;
    const before = leg?.daily_budget_before ?? recommendation.daily_budget;
    const after = leg?.daily_budget_after ?? '?';
    const campaign = campaignLabel(recommendation.card, recommendation.campaign_external_id);

    return [
        `Apply the budget advisor raise in Apple Ads: ${campaign} daily budget ${before} -> ${after} `
        + `${leg?.currency ?? recommendation.currency} (${budgetChange(before, after)}), ${rules.join('')}`,
        ...above,
    ].join('\n');
};

/** An apply the card would take now, in words: the budgets and rules are the server's preview, once it is run. */
const planText = (recommendation: AdvisorRecommendation, plan: ApplyPlan, asked: RuleFlags): string => {
    if (plan.continues !== undefined) {
        return `finish the unfinished apply ${attemptText(plan.continues)} at ${amountText(recommendation, plan.amount)}`;
    }

    return `apply ${amountText(recommendation, plan.amount)}${askedRulesText(asked)}`;
};

/**
 * The command that shows a plan of this card as it is now, with the budgets and rules the server works out for it, and
 * asks; with nobody to ask, it prints them and the command that confirms them.
 */
const planCommand = (detail: AdvisorDetail, plan: ApplyPlan, asked: ApplyAsked) =>
    applyCommand(detail.recommendation.recommendation_id, plan.amount, plan.body.refreshed_at, {
        insurance: asked.insurance,
        resume: plan.continues?.action_id,
        seasonReturn: asked.seasonReturn,
    });

const SEE_AND_CONFIRM = 'To see the budgets and rules it sets and confirm them, run:\n  ';

/**
 * What an apply of the card as it is now would do, after the card turned out not to be in the confirmed state. Its
 * body names the unfinished apply as it is now, so it is never the body a key the caller chose was sent with: the
 * command makes a new key, and the server's check of that apply keeps it from going on with any other.
 */
const nowText = (detail: AdvisorDetail, now: ApplyDecision, asked: ApplyAsked): string => {
    if ('refusal' in now) {
        return `As it is now: ${describeApplyRefusal(detail, now.refusal, asked)}`;
    }

    return `As it is now it would ${planText(detail.recommendation, now.plan, asked)}. ${SEE_AND_CONFIRM}`
        + planCommand(detail, now.plan, asked);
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

                return `The apply you confirmed to finish (${refusal.resumed}) is not the unfinished apply of this recommendation `
                    + `now${current}. Nothing was sent. ${nowText(detail, refusal.now, asked)}`;
            }

            return `The recommendation was issued again since the version you confirmed (${asked.refreshedAt ?? 'none'}); `
                + `it is now ${refusal.current ?? 'none'}. Nothing was sent. ${nowText(detail, refusal.now, asked)}`;
        }

        case 'budget_advisor_apply_unfinished_error': {
            const { now, unfinished } = refusal;

            const started = `An apply of this recommendation is unfinished, at ${amountText(recommendation, unfinished.amount)}.`;

            const lead = refusal.reason === 'resume_required'
                ? 'Your command confirms a new apply, and the server would finish that one instead. Nothing was sent.'
                : 'It is finished only at its own budget, not at the one asked. Nothing was sent.';

            return [
                `${started} ${lead} As it is now it would ${planText(recommendation, now, asked)}:`,
                ...finishLines(recommendation, unfinished.action.legs, 'unanswered'),
                `${SEE_AND_CONFIRM}${planCommand(detail, now, asked)}`,
            ].join('\n');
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

/**
 * A server failure (5xx) of a write is not a refusal: Apple may already have a new budget, and the service keeps no
 * record of the call's key after it, so a repeat under the key runs the write again. The card says what happened, so
 * the note sends there before any repeat, and claims nothing the card has not shown.
 */
export const serverFailureNote = (recommendationId: string, write: 'apply' | 'dismissal'): string => {
    const read = `adapty asa budget-advisor get ${recommendationId}`;

    if (write === 'dismissal') {
        return 'The service keeps no record of a call that failed, so a repeat runs the dismissal again. Before any '
            + `repeat, read the recommendation: ${read}; if it is dismissed, the dismissal was made.`;
    }

    return 'The service keeps no record of a call that failed, so a repeat runs the apply again. Before any repeat, read '
        + `the recommendation, which tells whether a budget changed: ${read} (and adapty asa budget-advisor journal). An `
        + 'unfinished apply there names what changed and what did not, and the apply command that finishes it; a '
        + 'recommendation still open with no unfinished apply changed nothing, and a new apply starts from it.';
};

/** The server's refusal of a write whose unfinished apply is not the one the body names: the card moved on. */
export const UNFINISHED_CHANGED = 'budget_advisor_unfinished_apply_changed_error';

const rewritten = (error: ApiError, message: string): ApiError => new ApiError({
    code: error.code,
    details: error.details,
    message,
    retryAfterMs: error.retryAfterMs,
    status: error.status,
});

/**
 * A write refused because its unfinished apply changed after the read (another call, operator or agent): the server
 * checked it in the write's own transaction, so nothing reached Apple and an unfinished move can still be finished.
 */
export const withChangedNote = (error: ApiError, recommendationId: string): ApiError => rewritten(
    error,
    `${error.message}. The card changed after it was read: nothing was sent to Apple. Read it again and confirm what it `
    + `shows now: adapty asa budget-advisor get ${recommendationId}`,
);

/**
 * What the service's 5xx says, as far as it holds. Its 503 for Apple's failure said "nothing was changed" even when
 * Apple's answer to a write was lost, which a service not yet updated still does: the apply's own words stand there.
 */
const serverFailureText = (error: ApiError, write: 'apply' | 'dismissal'): string =>
    write === 'apply' && error.code === 'budget_advisor_apple_unavailable_error'
        ? 'Apple did not take the budget change, or its answer was lost, so a budget may already have changed'
        : error.message;

/** The service's 5xx with the note above: the same code and status, so callers still tell it by them. */
export const withServerFailureNote = (error: ApiError, recommendationId: string, write: 'apply' | 'dismissal'): ApiError =>
    rewritten(error, `${serverFailureText(error, write)}. ${serverFailureNote(recommendationId, write)}`);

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
        // A key the caller chose goes only with the body it was first sent with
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
            // The body names the apply it ends, so it is not the body asked: a key the caller chose does not go with it
            + `\nIf you agree, run:\n  ${dismissPlanCommand(recommendation, refusal.now, { ...asked, key: undefined })}`;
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
        ...(dismissed && hasResults(answer)
            ? [`What the campaigns did without it, on day 3 and day 7: adapty asa budget-advisor get ${answer.recommendation_id}`]
            : []),
    ].join('\n');
};
