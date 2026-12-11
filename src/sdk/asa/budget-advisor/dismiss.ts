import { isLiveStatus } from './model.js';
import { sameVersion, validateVersion } from './version.js';

import type { AdvisorRecommendation, AdvisorStatus } from './model.js';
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
    comment?: string | undefined;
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
    reason: AdvisorDismissReason;
    refreshed_at: CardVersion;
};

export type DismissRefusal
    = | { code: 'budget_advisor_recommendation_not_open_error'; current: CardVersion; reason: 'changed' }
        | { code: 'budget_advisor_recommendation_not_open_error'; reason: 'not_dismissable' };

export type DismissDecision = { body: DismissBody } | { refusal: DismissRefusal };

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

/** What a dismissal of this card sends, or why it is not sent. */
export const planDismiss = (recommendation: AdvisorRecommendation, input: DismissInput): DismissDecision => {
    const changed = input.refreshedAt !== undefined && !sameVersion(input.refreshedAt, recommendation.refreshed_at);
    // A repeat over a card closed since: the server answers it from the earlier call, or refuses it as closed
    const replayable = input.repeat && !isLiveStatus(recommendation.status);

    if (!replayable && changed) {
        return {
            refusal: { code: 'budget_advisor_recommendation_not_open_error', current: recommendation.refreshed_at, reason: 'changed' },
        };
    }

    if (!replayable && !canDismiss(recommendation.status)) {
        return { refusal: { code: 'budget_advisor_recommendation_not_open_error', reason: 'not_dismissable' } };
    }

    return {
        body: {
            reason: input.reason,
            refreshed_at: input.refreshedAt === undefined ? recommendation.refreshed_at : input.refreshedAt,
            ...(input.comment === undefined ? {} : { comment: input.comment }),
        },
    };
};
