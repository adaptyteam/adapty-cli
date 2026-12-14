import { cardRow, isLiveStatus } from './model.js';
import { receiverBudgetAfter } from './move.js';
import { sameVersion, validateVersion } from './version.js';

import type { AdvisorAction, AdvisorDetail, AdvisorLeg, AdvisorManager, AdvisorRecommendation, AdvisorVariant } from './model.js';
import type { CardVersion } from './version.js';
import type { Issue } from '../../core/errors.js';

/** The variants a caller may name: the two steps of a raise, the one variant of a move. */
export const advisorVariants = ['step_20', 'step_40', 'move'] as const;

/** As the server stores a daily budget: positive, at most two decimals. */
const DAILY_BUDGET = /^\d+(\.\d{1,2})?$/;

export type ApplyInput = {
    /**
     * The input confirms a change shown earlier (`--yes`), so the card must still be in the state it was shown in:
     * an unfinished apply is finished only when `resume` names it, and a new apply is not sent over one.
     */
    confirmed: boolean;
    /** An own daily budget: the campaign's new one, for a move the donor's. */
    dailyBudget?: string | undefined;
    insurance: boolean;
    /** The version the person confirmed; undefined: the version of the card read now. */
    refreshedAt?: CardVersion | undefined;
    /**
     * Sent under a key the caller chose, maybe the key of an earlier call whose answer was lost: a card closed since
     * is sent anyway, for the server to answer from that call or to refuse it.
     */
    repeat: boolean;
    /** The `action_id` of the unfinished apply the person confirmed to finish; undefined: a new apply. */
    resume?: string | undefined;
    seasonReturn: boolean;
    variant?: string | undefined;
};

export type ApplyAmount = { daily_budget: string } | { variant_id: string };

export type ApplyBody = ApplyAmount & {
    insurance?: true;
    refreshed_at: CardVersion;
    season_return?: true;
};

/**
 * One budget the apply sets, as the server will: a new apply's from the card (a move's receiver by the server's own
 * formula), a finish's from the legs of the apply it finishes. `state` is what is already done: an applied leg is
 * checked to still be there; an unknown one (Apple's answer lost) and an unanswered one (no outcome yet: the apply
 * stopped or still runs, and the server settles it as unknown) are read at Apple; the others are sent.
 */
export type PlannedLeg = {
    /** Undefined only for a receiver whose amounts the card does not carry. */
    after: string | undefined;
    before: null | string;
    campaign_internal_id: null | string;
    currency: string;
    role: AdvisorLeg['role'];
    state: 'applied' | 'to_do' | 'unanswered' | 'unknown';
};

export type ApplyPlan = {
    amount: ApplyAmount;
    body: ApplyBody;
    /** The budgets this apply sets: the operation the person confirms. */
    legs: PlannedLeg[];
    /**
     * The unfinished apply this one finishes. The server finishes it at its own budget and with the rule set it asked
     * for, which the service does not show; when it asked for none, with the one this body asks.
     */
    continues?: AdvisorAction | undefined;
};

/** What the server would refuse, or what the person did not confirm, found on the card before anything is sent. */
export type ApplyRefusal
    /** An amount other than the unfinished apply's, which the server refuses; `now` finishes it at its own. */
    = | { code: 'budget_advisor_apply_unfinished_error'; now: ApplyPlan; reason: 'other_budget'; unfinished: Unfinished }
        /**
         * Confirmed as a new apply, but an unfinished one is on the card now: `now` finishes it, if the person agrees.
         * `sameBody`: `now` sends the very body asked, so the caller's key stays with it: a repeat of the call that
         * left the apply unfinished is answered from that call.
         */
        | {
            code: 'budget_advisor_apply_unfinished_error';
            now: ApplyPlan;
            reason: 'resume_required';
            sameBody: boolean;
            unfinished: Unfinished;
        }
        | { code: 'budget_advisor_campaign_managed_error'; managers: AdvisorManager[] }
        | { code: 'budget_advisor_not_applicable_error'; reason: 'advice_only' | 'cross_currency' }
        | { code: 'budget_advisor_recommendation_not_open_error'; current: CardVersion; now: ApplyDecision; reason: 'changed' }
        | { code: 'budget_advisor_recommendation_not_open_error'; reason: 'closed' }
        /**
         * The apply the person confirmed to finish is no longer the unfinished one: `now` is the card as it is.
         * `sameBody` as above: a repeat whose first call went on to an apply of its own keeps its key.
         */
        | {
            code: 'budget_advisor_recommendation_not_open_error';
            now: ApplyDecision;
            reason: 'resume_gone';
            resumed: string;
            sameBody: boolean;
        }
        | { code: 'budget_advisor_rules_not_allowed_error'; reason: 'not_a_raise' }
        | { code: 'budget_advisor_variant_not_offered_error'; offered: string[] }
        | AttemptUnknown
        /**
         * Not the server's: a move whose receiver's new budget the card does not let the CLI work out (no budget of
         * the receiver, or no move target): the person would confirm a change without its amount. Nothing is sent.
         */
        | { code: 'move_budgets_unknown'; reason: 'receiver_unknown' }
        /** Not the server's: the card names no single variant, so the caller must. */
        | { code: 'variant_required'; offered: string[] };

export type ApplyDecision = { plan: ApplyPlan } | { refusal: ApplyRefusal };

/**
 * Not the server's: the card says an apply is unfinished (partial or applying), but names no apply of its campaign, so
 * what the server would finish, or what a dismissal would end, cannot be shown. Nothing is sent.
 */
export type AttemptUnknown = { code: 'unfinished_apply_unknown'; reason: 'attempt_unknown' };

/** The last apply of the advice, left with a leg applied or unknown, and the budget it is finished at. */
export type Unfinished = {
    action: AdvisorAction;
    amount: ApplyAmount;
    /** The new daily budget of the campaign of the advice: what the server compares a continuation with. */
    dailyBudget: string;
};

export const validateApplyInput = (input: ApplyInput): Issue[] => {
    const issues: Issue[] = [];
    const { dailyBudget } = input;

    if (dailyBudget !== undefined && (!DAILY_BUDGET.test(dailyBudget) || !/[1-9]/.test(dailyBudget))) {
        issues.push({ message: 'must be a positive amount with at most two decimals, e.g. 120 or 120.50', path: 'dailyBudget' });
    }

    if (dailyBudget !== undefined && input.variant !== undefined) {
        issues.push({ fields: ['variant'], message: 'goes without {variant}: name one amount', path: 'dailyBudget' });
    }

    if (input.insurance && input.seasonReturn) {
        issues.push({ fields: ['seasonReturn'], message: 'goes without {seasonReturn}: one rule set per apply', path: 'insurance' });
    }

    issues.push(...validateVersion(input.refreshedAt, 'refreshedAt'));

    return issues;
};

/** The variant the advice recommends: the recommended step of a raise, the one variant of a move. */
export const recommendedVariant = (recommendation: AdvisorRecommendation): AdvisorVariant | undefined => {
    const step = recommendation.card.add?.[0]?.recommended_step;

    if (recommendation.kind === 'add' && step !== undefined) {
        const variant = recommendation.variants.find(item => item.variant_id === `step_${Math.round(step * 100)}`);

        if (variant !== undefined) {
            return variant;
        }
    }

    return recommendation.variants.length === 1 ? recommendation.variants[0] : undefined;
};

/** An unfinished apply is finished only at its own budget: the new budget of the campaign of the advice. */
export const unfinishedApply = (detail: AdvisorDetail): Unfinished | undefined => {
    const { last_action: action, recommendation } = detail;

    if (!['applying', 'partial'].includes(recommendation.status) || action?.action_type !== 'apply') {
        return undefined;
    }

    const leg = action.legs.find(item => item.campaign_internal_id === recommendation.campaign_internal_id);

    if (leg === undefined) {
        return undefined;
    }

    const offered = recommendation.variants.find(item => item.variant_id === action.variant);
    const sameAsOffered = offered !== undefined && Number(offered.daily_budget) === Number(leg.daily_budget_after);
    const amount = sameAsOffered ? { variant_id: offered.variant_id } : { daily_budget: leg.daily_budget_after };

    return { action, amount, dailyBudget: leg.daily_budget_after };
};

/** A card that says an apply is unfinished, without the apply: the server would go on with one the person never saw. */
export const attemptUnknown = (detail: AdvisorDetail): boolean => ['applying', 'partial'].includes(detail.recommendation.status)
    && unfinishedApply(detail) === undefined;

/** The new daily budget of the campaign an amount sets, as the server compares a continuation: by value. */
const budgetOf = (recommendation: AdvisorRecommendation, amount: ApplyAmount): number | undefined => {
    if ('daily_budget' in amount) {
        return Number(amount.daily_budget);
    }

    const variant = recommendation.variants.find(item => item.variant_id === amount.variant_id);

    return variant === undefined ? undefined : Number(variant.daily_budget);
};

/** The amount the caller named, if any; a variant the advice does not offer is a refusal. */
const askedAmount = (
    recommendation: AdvisorRecommendation,
    input: ApplyInput,
): ApplyAmount | ApplyRefusal | undefined => {
    if (input.dailyBudget !== undefined) {
        return { daily_budget: input.dailyBudget };
    }

    if (input.variant === undefined) {
        return undefined;
    }

    if (!recommendation.variants.some(variant => variant.variant_id === input.variant)) {
        return { code: 'budget_advisor_variant_not_offered_error', offered: recommendation.variants.map(variant => variant.variant_id) };
    }

    return { variant_id: input.variant };
};

const bodyOf = (recommendation: AdvisorRecommendation, input: ApplyInput, amount: ApplyAmount): ApplyBody => ({
    refreshed_at: input.refreshedAt === undefined ? recommendation.refreshed_at : input.refreshedAt,
    ...amount,
    ...(input.insurance ? { insurance: true } : {}),
    ...(input.seasonReturn ? { season_return: true } : {}),
});

const legState = (leg: AdvisorLeg): PlannedLeg['state'] => {
    if (leg.outcome === 'applied' || leg.outcome === 'unknown') {
        return leg.outcome;
    }

    // Refused or never sent: the apply sends it. No outcome at all: the write may be out, so it is not "to do".
    return leg.outcome === 'refused' || leg.outcome === 'not_sent' ? 'to_do' : 'unanswered';
};

/** The budgets an apply sets: the legs of the apply it finishes, or the card's campaigns at the amount. */
const plannedLegs = (
    recommendation: AdvisorRecommendation,
    amount: ApplyAmount,
    continues?: AdvisorAction,
): PlannedLeg[] => {
    if (continues !== undefined) {
        return continues.legs.map(leg => ({
            after: leg.daily_budget_after,
            before: leg.daily_budget_before,
            campaign_internal_id: leg.campaign_internal_id,
            currency: leg.currency,
            role: leg.role,
            state: legState(leg),
        }));
    }

    const variant = 'variant_id' in amount ? recommendation.variants.find(item => item.variant_id === amount.variant_id) : undefined;
    const after = 'daily_budget' in amount ? amount.daily_budget : variant?.daily_budget;

    const campaign = {
        after,
        before: recommendation.daily_budget,
        campaign_internal_id: recommendation.campaign_internal_id,
        currency: recommendation.currency,
        state: 'to_do' as const,
    };

    if (recommendation.kind !== 'move') {
        return [{ ...campaign, role: 'receiver' }];
    }

    const receiverAfter = 'daily_budget' in amount
        ? receiverBudgetAfter(recommendation, amount.daily_budget)
        : (variant?.receiver_daily_budget ?? undefined);

    const receiverRow = cardRow(recommendation.card, recommendation.receiver_campaign_external_id);

    return [
        { ...campaign, role: 'donor' },
        {
            after: receiverAfter,
            before: recommendation.receiver_daily_budget,
            campaign_internal_id: recommendation.receiver_campaign_internal_id,
            currency: receiverRow?.currency ?? recommendation.currency,
            role: 'receiver',
            state: 'to_do',
        },
    ];
};

const planOf = (
    recommendation: AdvisorRecommendation,
    input: ApplyInput,
    amount: ApplyAmount,
    continues?: AdvisorAction,
): ApplyPlan => ({
    amount,
    body: bodyOf(recommendation, input, amount),
    ...(continues === undefined ? {} : { continues }),
    legs: plannedLegs(recommendation, amount, continues),
});

/** A new apply: the amount asked, else the recommended variant. */
const planNew = (
    recommendation: AdvisorRecommendation,
    input: ApplyInput,
    asked: ApplyAmount | undefined,
): ApplyDecision => {
    const amount = asked ?? (() => {
        const recommended = recommendedVariant(recommendation);

        return recommended === undefined ? undefined : { variant_id: recommended.variant_id };
    })();

    if (amount === undefined) {
        return { refusal: { code: 'variant_required', offered: recommendation.variants.map(variant => variant.variant_id) } };
    }

    const plan = planOf(recommendation, input, amount);

    if (plan.legs.some(leg => leg.after === undefined)) {
        return { refusal: { code: 'move_budgets_unknown', reason: 'receiver_unknown' } };
    }

    return { plan };
};

/** The unfinished apply finished at its own amount. */
const ownPlan = (recommendation: AdvisorRecommendation, input: ApplyInput, unfinished: Unfinished): ApplyPlan =>
    planOf(recommendation, input, unfinished.amount, unfinished.action);

/**
 * The apply that finishes an unfinished one: at its budget, which an amount asked must equal (the server compares the
 * campaign's new budget, so `--daily-budget 120` finishes a `step_20` to 120).
 */
const planResume = (
    recommendation: AdvisorRecommendation,
    input: ApplyInput,
    asked: ApplyAmount | undefined,
    unfinished: Unfinished,
): ApplyDecision => {
    const own = ownPlan(recommendation, input, unfinished);

    if (asked === undefined) {
        return { plan: own };
    }

    if (budgetOf(recommendation, asked) !== Number(unfinished.dailyBudget)) {
        return { refusal: { code: 'budget_advisor_apply_unfinished_error', now: own, reason: 'other_budget', unfinished } };
    }

    return { plan: planOf(recommendation, input, asked, unfinished.action) };
};

/**
 * What the card as it is now would do, for the person to confirm afresh: nothing of the earlier confirmation kept but
 * the version as the person wrote it, when it is still the card's (so the body, and a key with it, can stay the same).
 */
const planAfresh = (detail: AdvisorDetail, input: ApplyInput, keepVersion: boolean): ApplyDecision =>
    planApply(detail, {
        ...input,
        confirmed: false,
        refreshedAt: keepVersion ? input.refreshedAt : undefined,
        repeat: false,
        resume: undefined,
    });

/** Whether a decision sends the very bytes a body does: the server tells a repeat from a new call by them. */
const sendsBody = (decision: ApplyDecision | ApplyPlan, body: ApplyBody | undefined): boolean => {
    if (body === undefined || 'refusal' in decision) {
        return false;
    }

    const plan = 'plan' in decision ? decision.plan : decision;

    return JSON.stringify(plan.body) === JSON.stringify(body);
};

/**
 * What an apply of this card sends, or why it is not sent. The version comes first, as on the server: a card issued
 * again since the person confirmed it is refused whatever else holds. A confirmed apply must also find the card in the
 * state it was shown in: a new apply where no apply is unfinished, or the very unfinished apply it names, since the
 * server finishes an unfinished apply with that apply's rules (which the service does not show) and its budget.
 */
export const planApply = (detail: AdvisorDetail, input: ApplyInput): ApplyDecision => {
    const { recommendation } = detail;
    const closed = !isLiveStatus(recommendation.status);
    const asked = askedAmount(recommendation, input);
    const offered = asked !== undefined && 'code' in asked ? { refusal: asked } : undefined;
    const amount = asked !== undefined && 'code' in asked ? undefined : asked;

    // A repeat over a card closed since: the server answers it from the earlier call, or refuses it as closed
    if (input.repeat && closed) {
        return offered ?? planNew(recommendation, input, amount);
    }

    const changed = input.refreshedAt !== undefined && !sameVersion(input.refreshedAt, recommendation.refreshed_at);

    if (changed) {
        return {
            refusal: {
                code: 'budget_advisor_recommendation_not_open_error',
                current: recommendation.refreshed_at,
                now: planAfresh(detail, input, false),
                reason: 'changed',
            },
        };
    }

    if (closed) {
        return { refusal: { code: 'budget_advisor_recommendation_not_open_error', reason: 'closed' } };
    }

    if (!recommendation.is_applicable) {
        const reason = recommendation.not_applicable_reason === 'cross_currency' ? 'cross_currency' : 'advice_only';

        return { refusal: { code: 'budget_advisor_not_applicable_error', reason } };
    }

    // In the server's order: the amount, then what else manages the budget, then the rules
    if (offered !== undefined) {
        return offered;
    }

    if (detail.managed_by.length > 0) {
        return { refusal: { code: 'budget_advisor_campaign_managed_error', managers: detail.managed_by } };
    }

    if ((input.insurance || input.seasonReturn) && recommendation.kind !== 'add') {
        return { refusal: { code: 'budget_advisor_rules_not_allowed_error', reason: 'not_a_raise' } };
    }

    if (attemptUnknown(detail)) {
        return { refusal: { code: 'unfinished_apply_unknown', reason: 'attempt_unknown' } };
    }

    const unfinished = unfinishedApply(detail);
    // The body this very input sends, when it names its amount: what a repeat under its key must send again
    const askedBody = amount === undefined ? undefined : bodyOf(recommendation, input, amount);

    if (input.resume !== undefined && unfinished?.action.action_id !== input.resume) {
        const now = planAfresh(detail, input, true);

        return {
            refusal: {
                code: 'budget_advisor_recommendation_not_open_error',
                now,
                reason: 'resume_gone',
                resumed: input.resume,
                sameBody: sendsBody(now, askedBody),
            },
        };
    }

    if (unfinished === undefined) {
        return planNew(recommendation, input, amount);
    }

    const resumed = planResume(recommendation, input, amount, unfinished);

    if (input.resume === undefined && input.confirmed) {
        // Shown at the amount asked when it is the unfinished apply's own, so the body, and the key with it, can stay
        const now = 'plan' in resumed ? resumed.plan : ownPlan(recommendation, input, unfinished);

        return {
            refusal: {
                code: 'budget_advisor_apply_unfinished_error',
                now,
                reason: 'resume_required',
                sameBody: sendsBody(now, askedBody),
                unfinished,
            },
        };
    }

    return resumed;
};
