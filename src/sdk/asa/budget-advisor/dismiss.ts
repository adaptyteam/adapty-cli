import { attemptUnknown, unfinishedApply } from './apply.js';
import { isLiveStatus } from './model.js';
import { sameVersion, validateVersion } from './version.js';

import type { AttemptUnknown } from './apply.js';
import type { AdvisorAction, AdvisorDetail, AdvisorStatus } from './model.js';
import type { CardVersion } from './version.js';
import type { Issue } from '../../core/errors.js';

export const advisorDismissReasons = ['disagree', 'no_budget', 'handled_elsewhere', 'other'] as const;
export const DISMISS_COMMENT_MAX = 500;

export type AdvisorDismissReason = (typeof advisorDismissReasons)[number];

/** Open advice, or a half-done move; an apply in flight (`applying`) is refused with 409 like closed advice. */
const DISMISSABLE: readonly AdvisorStatus[] = ['open', 'partial'];

export const canDismiss = (status: AdvisorStatus): boolean => DISMISSABLE.includes(status);

/** The length the server counts: characters (code points), not the UTF-16 units of `String.length`. */
export const commentLength = (comment: string): number => Array.from(comment).length;

export type DismissInput = {
    /**
     * The `action_id` of the unfinished apply the person agreed to leave half done: a dismissal closes the advice, the
     * budgets that apply changed stay, and it can no longer be finished. Undefined: the card had no unfinished apply.
     */
    abandon?: string | undefined;
    comment?: string | undefined;
    /**
     * The input confirms a dismissal shown earlier (`--yes`), so the card must still be in the state it was shown in:
     * an unfinished apply is left half done only when `abandon` names it.
     */
    confirmed: boolean;
    reason: AdvisorDismissReason;
    /** The version the person confirmed; undefined: the version of the card read now. */
    refreshedAt?: CardVersion | undefined;
    /**
     * Sent under a key the caller chose, maybe the key of an earlier call whose answer was lost: a card closed since
     * is sent anyway, for the server to answer from that call or to refuse it.
     */
    repeat: boolean;
};

export type DismissBody = {
    comment?: string;
    /**
     * The unfinished apply this dismissal ends, or null when the card had none: the server checks it in the same UPDATE
     * and answers 409 `budget_advisor_unfinished_apply_changed_error` when an apply went half done since the read.
     */
    expected_unfinished_action_id: null | string;
    reason: AdvisorDismissReason;
    refreshed_at: CardVersion;
};

/** What the server would refuse, or what the person did not confirm, found on the card before anything is sent. */
export type DismissRefusal
    /** Issued again since the version confirmed: `now` is the dismissal of the card as it is, to confirm afresh. */
    = | { code: 'budget_advisor_recommendation_not_open_error'; current: CardVersion; now: DismissDecision; reason: 'changed' }
        | { code: 'budget_advisor_recommendation_not_open_error'; reason: 'not_dismissable' }
        | AttemptUnknown
        /**
         * The card is not in the state the person confirmed: an apply left unfinished since that the command does not
         * name, or the named one is no longer the unfinished apply. `now` is the dismissal of the card as it is; it
         * names the apply it ends, so it is not the body asked, and a key the caller chose does not go with it.
         */
        | {
            abandoned?: string | undefined;
            code: 'budget_advisor_recommendation_not_open_error';
            now: DismissPlan;
            reason: 'abandon_gone' | 'abandon_required';
        };

/** The body, and the unfinished apply the dismissal leaves half done, if any. */
export type DismissPlan = { abandons?: AdvisorAction | undefined; body: DismissBody };

export type DismissDecision = DismissPlan | { refusal: DismissRefusal };

export const validateDismissInput = (input: DismissInput): Issue[] => {
    const issues: Issue[] = [];

    if (input.comment !== undefined && commentLength(input.comment) > DISMISS_COMMENT_MAX) {
        issues.push({
            message: `is ${commentLength(input.comment)} characters long; at most ${DISMISS_COMMENT_MAX} are kept`,
            path: 'comment',
        });
    }

    issues.push(...validateVersion(input.refreshedAt, 'refreshedAt'));

    return issues;
};

const bodyOf = (detail: AdvisorDetail, input: DismissInput, expected: null | string): DismissBody => ({
    expected_unfinished_action_id: expected,
    reason: input.reason,
    refreshed_at: input.refreshedAt === undefined ? detail.recommendation.refreshed_at : input.refreshedAt,
    ...(input.comment === undefined ? {} : { comment: input.comment }),
});

/**
 * What a dismissal of this card sends, or why it is not sent. The version comes first, as on the server. A confirmed
 * dismissal must also find the card in the state it was shown in: one that closes a half-done apply leaves its budgets
 * as they are and ends it for good, so the person must have seen that apply, and the command names it (`abandon`).
 */
export const planDismiss = (detail: AdvisorDetail, input: DismissInput): DismissDecision => {
    const { recommendation } = detail;
    const changed = input.refreshedAt !== undefined && !sameVersion(input.refreshedAt, recommendation.refreshed_at);
    // A repeat over a card closed since: the server answers it from the earlier call, or refuses it as closed
    const replayable = input.repeat && !isLiveStatus(recommendation.status);

    if (replayable) {
        return { body: bodyOf(detail, input, input.abandon ?? null) };
    }

    if (changed) {
        const afresh = { ...input, abandon: undefined, confirmed: false, refreshedAt: undefined, repeat: false };

        return {
            refusal: {
                code: 'budget_advisor_recommendation_not_open_error',
                current: recommendation.refreshed_at,
                now: planDismiss(detail, afresh),
                reason: 'changed',
            },
        };
    }

    if (!canDismiss(recommendation.status)) {
        return { refusal: { code: 'budget_advisor_recommendation_not_open_error', reason: 'not_dismissable' } };
    }

    // A partial card that names no apply: the dismissal would end one the person was never shown
    if (attemptUnknown(detail)) {
        return { refusal: { code: 'unfinished_apply_unknown', reason: 'attempt_unknown' } };
    }

    const abandons = unfinishedApply(detail)?.action;
    const body = bodyOf(detail, input, abandons?.action_id ?? null);
    const now: DismissPlan = { abandons, body };

    if (input.abandon !== undefined && abandons?.action_id !== input.abandon) {
        return {
            refusal: {
                abandoned: input.abandon,
                code: 'budget_advisor_recommendation_not_open_error',
                now,
                reason: 'abandon_gone',
            },
        };
    }

    if (abandons !== undefined && input.abandon === undefined && input.confirmed) {
        return { refusal: { code: 'budget_advisor_recommendation_not_open_error', now, reason: 'abandon_required' } };
    }

    return now;
};
