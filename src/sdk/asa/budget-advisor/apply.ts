import { isLiveStatus } from './model.js';
import { sameVersion, validateVersion } from './version.js';

import type { AdvisorAction, AdvisorDetail, AdvisorManager, AdvisorRecommendation, AdvisorVariant } from './model.js';
import type { CardVersion } from './version.js';
import type { Issue } from '../../core/errors.js';

/** The variants a caller may name: the two steps of a raise, the one variant of a move. */
export const advisorVariants = ['step_20', 'step_40', 'move'] as const;

/** As the server stores a daily budget: positive, at most two decimals. */
const DAILY_BUDGET = /^\d+(\.\d{1,2})?$/;

export type ApplyInput = {
    /** An own daily budget: the campaign's new one, for a move the donor's. */
    dailyBudget?: string | undefined;
    insurance: boolean;
    /** The version the person confirmed; undefined: the version of the card read now. */
    refreshedAt?: CardVersion | undefined;
    /**
     * A repeat under the key of an earlier call: the server answers it from that call, so the checks of the state
     * the card is in now (version, closed, managed, unfinished) are left to the server, which makes them itself when
     * it holds no answer under the key.
     */
    repeat: boolean;
    seasonReturn: boolean;
    variant?: string | undefined;
};

export type ApplyAmount = { daily_budget: string } | { variant_id: string };

export type ApplyBody = ApplyAmount & {
    insurance?: true;
    refreshed_at: CardVersion;
    season_return?: true;
};

export type ApplyPlan = {
    amount: ApplyAmount;
    body: ApplyBody;
    /**
     * The unfinished apply this one finishes. The server finishes it at its own budget and with the rule set it asked
     * for, if any, whatever this body asks.
     */
    continues?: AdvisorAction | undefined;
};

/** What the server would refuse anyway, found on the card before anything is sent; its codes are the server's. */
export type ApplyRefusal
    = | { code: 'budget_advisor_apply_unfinished_error'; reason: 'other_budget' | 'rules'; unfinished: Unfinished }
        | { code: 'budget_advisor_campaign_managed_error'; managers: AdvisorManager[] }
        | { code: 'budget_advisor_not_applicable_error'; offered: string[]; reason: 'variant_not_offered' }
        | { code: 'budget_advisor_not_applicable_error'; reason: 'advice_only' | 'cross_currency' }
        | { code: 'budget_advisor_recommendation_not_open_error'; current: CardVersion; now: ApplyDecision; reason: 'changed' }
        | { code: 'budget_advisor_recommendation_not_open_error'; reason: 'closed' }
        | { code: 'budget_advisor_rules_not_allowed_error'; reason: 'not_a_raise' }
        /** Not the server's: the card names no single variant, so the caller must. */
        | { code: 'variant_required'; offered: string[] };

export type ApplyDecision = { plan: ApplyPlan } | { refusal: ApplyRefusal };

/** The last apply of the advice, left with a leg applied or unknown, and the budget it is finished at. */
export type Unfinished = { action: AdvisorAction; amount: ApplyAmount };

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

/** An unfinished apply is finished only at its own budget: the same variant, or the same own amount. */
export const unfinishedApply = (detail: AdvisorDetail): Unfinished | undefined => {
    const { last_action: action, recommendation } = detail;

    if (!['applying', 'partial'].includes(recommendation.status) || action?.action_type !== 'apply' || action.variant === null) {
        return undefined;
    }

    if (action.variant !== 'custom') {
        return { action, amount: { variant_id: action.variant } };
    }

    const leg = action.legs.find(item => item.campaign_internal_id === recommendation.campaign_internal_id);

    return leg === undefined ? undefined : { action, amount: { daily_budget: leg.daily_budget_after } };
};

const sameAmount = (one: ApplyAmount, other: ApplyAmount): boolean => {
    if ('variant_id' in one || 'variant_id' in other) {
        return 'variant_id' in one && 'variant_id' in other && one.variant_id === other.variant_id;
    }

    return Number(one.daily_budget) === Number(other.daily_budget);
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
        return {
            code: 'budget_advisor_not_applicable_error',
            offered: recommendation.variants.map(variant => variant.variant_id),
            reason: 'variant_not_offered',
        };
    }

    return { variant_id: input.variant };
};

/** The amount to send: the one asked, else the budget of an unfinished apply, else the recommended variant. */
const chooseAmount = (
    detail: AdvisorDetail,
    input: ApplyInput,
    asked: ApplyAmount | undefined,
): { amount: ApplyAmount; continues?: AdvisorAction | undefined } | ApplyRefusal => {
    const { recommendation } = detail;
    const unfinished = unfinishedApply(detail);

    if (unfinished !== undefined) {
        const same = asked === undefined || sameAmount(asked, unfinished.amount);

        if (!input.repeat && (input.insurance || input.seasonReturn)) {
            return { code: 'budget_advisor_apply_unfinished_error', reason: 'rules', unfinished };
        }

        if (!input.repeat && !same) {
            return { code: 'budget_advisor_apply_unfinished_error', reason: 'other_budget', unfinished };
        }

        // A repeat is sent as asked; it still says what the server does with it when it finishes that apply
        return { amount: asked ?? unfinished.amount, continues: same ? unfinished.action : undefined };
    }

    if (asked !== undefined) {
        return { amount: asked };
    }

    const recommended = recommendedVariant(recommendation);

    if (recommended === undefined) {
        return { code: 'variant_required', offered: recommendation.variants.map(variant => variant.variant_id) };
    }

    return { amount: { variant_id: recommended.variant_id } };
};

/**
 * What an apply of this card sends, or why the server would refuse it. The version comes first, as on the server: a
 * card issued again since the person confirmed it is refused whatever else holds, and the refusal carries what an
 * apply of the card as it is now would do, for the person to confirm afresh.
 */
export const planApply = (detail: AdvisorDetail, input: ApplyInput): ApplyDecision => {
    const { recommendation } = detail;

    const changed = input.refreshedAt !== undefined && !sameVersion(input.refreshedAt, recommendation.refreshed_at);

    if (!input.repeat && changed) {
        return {
            refusal: {
                code: 'budget_advisor_recommendation_not_open_error',
                current: recommendation.refreshed_at,
                now: planApply(detail, { ...input, refreshedAt: undefined }),
                reason: 'changed',
            },
        };
    }

    if (!input.repeat && !isLiveStatus(recommendation.status)) {
        return { refusal: { code: 'budget_advisor_recommendation_not_open_error', reason: 'closed' } };
    }

    if (!recommendation.is_applicable) {
        const reason = recommendation.not_applicable_reason === 'cross_currency' ? 'cross_currency' : 'advice_only';

        return { refusal: { code: 'budget_advisor_not_applicable_error', reason } };
    }

    if ((input.insurance || input.seasonReturn) && recommendation.kind !== 'add') {
        return { refusal: { code: 'budget_advisor_rules_not_allowed_error', reason: 'not_a_raise' } };
    }

    if (!input.repeat && detail.managed_by.length > 0) {
        return { refusal: { code: 'budget_advisor_campaign_managed_error', managers: detail.managed_by } };
    }

    const asked = askedAmount(recommendation, input);

    if (asked !== undefined && 'code' in asked) {
        return { refusal: asked };
    }

    const chosen = chooseAmount(detail, input, asked);

    if ('code' in chosen) {
        return { refusal: chosen };
    }

    const body: ApplyBody = {
        refreshed_at: input.refreshedAt === undefined ? recommendation.refreshed_at : input.refreshedAt,
        ...chosen.amount,
        ...(input.insurance ? { insurance: true } : {}),
        ...(input.seasonReturn ? { season_return: true } : {}),
    };

    return { plan: { amount: chosen.amount, body, continues: chosen.continues } };
};
