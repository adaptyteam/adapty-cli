import { expect } from 'chai';

import { renderJournal } from '../../../src/cli/views/asa/budget-advisor/journal.js';
import { renderDetail, renderRecommendations } from '../../../src/cli/views/asa/budget-advisor/recommendation.js';
import { renderSummary, unavailableHistoryWarning } from '../../../src/cli/views/asa/budget-advisor/summary.js';
import {
    applyReport,
    applySummary,
    applyWarnings,
    describeApplyRefusal,
    describeDismissRefusal,
    dismissReport,
    dismissSummary,
} from '../../../src/cli/views/asa/budget-advisor/writes.js';
import { expectAnswer, planApply, planDismiss } from '../../../src/sdk/asa/index.js';
import { ApiError } from '../../../src/sdk/core/errors.js';
import {
    ACTION,
    ADD,
    ADD_PREVIEW,
    APPLIED,
    CHECK,
    CPA_ROW,
    detail,
    FOLLOWUP_3D,
    INSURANCE_RULES,
    JOURNAL_PAGE,
    MOVE,
    MOVE_PREVIEW,
    previewLeg,
    RECEIVER_UUID,
    REFRESHED_AT,
    SUMMARY,
} from '../../helpers/budget-advisor.js';

import type { AnswerKind } from '../../../src/sdk/asa/budget-advisor/answers.js';
import type {
    AdvisorApplyPreview,
    AdvisorApplyResult,
    AdvisorDetail,
    AdvisorRecommendation,
    AdvisorRecommendations,
    AdvisorSummary,
    ApplyInput,
    JournalPage,
} from '../../../src/sdk/asa/index.js';

type Path = (number | string)[];

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every field and list item of a value, depth first. */
const pathsOf = (value: unknown, prefix: Path = []): Path[] => {
    if (Array.isArray(value)) {
        return value.flatMap((item: unknown, index) => [[...prefix, index], ...pathsOf(item, [...prefix, index])]);
    }

    if (isRecord(value)) {
        return Object.entries(value)
            .flatMap(([name, item]) => [[...prefix, name], ...pathsOf(item, [...prefix, name])]);
    }

    return [];
};

/** A value of another type than the one there: what a proxy or a changed service could send instead. */
const otherType = (value: unknown): unknown => {
    if (typeof value === 'string') {
        return 42;
    }

    return 'x';
};

type Change = 'delete' | 'null' | 'other type';

/** The answer with one field changed: left out, null, or of another type. */
type Node = Record<number | string, unknown>;

const changed = (answer: unknown, path: Path, change: Change): unknown => {
    const copy = structuredClone(answer) as Node;
    const parent = path.slice(0, -1).reduce<Node>((node, key) => node[key] as Node, copy);
    const key = path.at(-1) ?? '';

    if (change === 'delete' && !Array.isArray(parent)) {
        Reflect.deleteProperty(parent, key);
    } else {
        parent[key] = change === 'null' ? null : otherType(parent[key]);
    }

    return copy;
};

const confirmed = (extra: Partial<ApplyInput>): ApplyInput => ({
    confirmed: true,
    insurance: false,
    refreshedAt: REFRESHED_AT,
    repeat: false,
    seasonReturn: false,
    ...extra,
});

/** Every view that prints a detail: the card, the preview of an apply and of a dismissal, and their refusals. */
const renderDetailViews = (detailAnswer: AdvisorDetail): void => {
    renderDetail(detailAnswer);

    for (const input of [confirmed({ confirmed: false, refreshedAt: undefined }), confirmed({ variant: 'step_20' }), confirmed({ resume: ACTION.action_id })]) {
        const decision = planApply(detailAnswer, input);
        const asked = { ...input, key: 'k' };

        if ('plan' in decision) {
            applySummary(detailAnswer.recommendation, decision.plan, ADD_PREVIEW as AdvisorApplyPreview);
            applySummary(detailAnswer.recommendation, decision.plan, undefined);
        } else {
            describeApplyRefusal(detailAnswer, decision.refusal, asked);
        }
    }

    for (const input of [{ confirmed: false, reason: 'other' as const, repeat: false }, { confirmed: true, reason: 'other' as const, refreshedAt: REFRESHED_AT, repeat: false }]) {
        const decision = planDismiss(detailAnswer, input);

        if ('body' in decision) {
            dismissSummary(detailAnswer.recommendation, input.reason, decision.abandons);
        } else {
            describeDismissRefusal(detailAnswer.recommendation, decision.refusal, { ...input, key: 'k' });
        }
    }
};

const EARLY = {
    ...ADD,
    card: {
        ...ADD.card,
        add: [],
        campaigns: [CPA_ROW],
        early: [{ campaign_id: CPA_ROW.id, paid: 3, paid_at_benchmark: 5.5, paid_expected: 4.2, trials: 9, trials_open: 2, verdict: 'too_little_data' }],
    },
    is_applicable: false,
    kind: 'early',
    not_applicable_reason: 'advice_only',
    variants: [],
};

const HALF_DONE_MOVE = detail(
    { ...MOVE, status: 'partial' },
    {
        last_action: {
            ...ACTION,
            kind: 'move',
            legs: [
                { ...ACTION.legs[0], role: 'donor' },
                { ...ACTION.legs[0], campaign_internal_id: RECEIVER_UUID, error_code: 'write_unknown', outcome: 'unknown' },
            ],
            status: 'partial',
            variant: 'move',
        },
    },
);

const RULES_CREATED = {
    ...APPLIED,
    action: { ...ACTION, rules: [{ ends_on: '2026-12-08', role: 'revert', rule_id: 'r-1' }] },
    rules: { reason: null, rule_ids: ['r-1'], status: 'created' },
    warnings: ['above_step_max'],
};

const HALF_DONE_APPLY = {
    ...APPLIED,
    action: HALF_DONE_MOVE.last_action,
    errors: [{ campaign_internal_id: RECEIVER_UUID, error_code: 'write_unknown' }],
    outcome: 'partial',
    recommendation: HALF_DONE_MOVE.recommendation,
    rules: { reason: 'not_the_author', rule_ids: [], status: 'failed' },
    warnings: ['above_step_max'],
};

/** The cards a preview is shown for: a raise, a move, and the finish of a half-done move. */
const PREVIEWED = [detail(ADD), detail(MOVE), HALF_DONE_MOVE] as unknown as AdvisorDetail[];

const FINISH_PREVIEW = {
    ...MOVE_PREVIEW,
    legs: [MOVE_PREVIEW.legs[0], previewLeg(RECEIVER_UUID, 'receiver', 'EUR', '100.00', '100.00', 'unknown')],
    rules_skipped: 'run_time_passed',
    unfinished_action_id: ACTION.action_id,
    warnings: ['above_step_max'],
};

const DISMISS_ROW = { ...ACTION, action_type: 'dismiss', comment: 'Not now', legs: [], reason: 'no_budget', status: 'dismissed', variant: null };

/** Each kind of answer, with whole answers that reach every branch of its views, and the views that print it. */
const CASES: { answers: unknown[]; kind: AnswerKind; render: (answer: never) => void }[] = [
    {
        answers: [SUMMARY, { ...SUMMARY, budget_history: { ...SUMMARY.budget_history, unavailable_campaign_groups: ['g'] } }],
        kind: 'summary',
        render: (answer: AdvisorSummary) => {
            renderSummary(answer);
            unavailableHistoryWarning(answer);
        },
    },
    {
        answers: [{ data: [ADD, MOVE, CHECK, EARLY, { ...MOVE, not_applicable_reason: 'cross_currency' }] }],
        kind: 'list',
        render: (answer: AdvisorRecommendations) => {
            renderRecommendations(false)(answer);
        },
    },
    {
        answers: [
            detail(ADD, { followup_3d: FOLLOWUP_3D, last_action: ACTION, managed_by: [{ campaign_internal_id: 'c', kind: 'rule', name: 'Cap' }] }),
            detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial' } }),
            HALF_DONE_MOVE,
            detail(CHECK, { rule_templates: [{}] }),
            detail(EARLY),
        ],
        kind: 'detail',
        render: renderDetailViews,
    },
    {
        answers: [{ ...ADD_PREVIEW, rules: INSURANCE_RULES }, MOVE_PREVIEW, FINISH_PREVIEW],
        kind: 'preview',
        render: (answer: AdvisorApplyPreview) => {
            for (const card of PREVIEWED) {
                const decision = planApply(card, confirmed({ confirmed: false, refreshedAt: undefined }));

                if ('plan' in decision) {
                    applySummary(card.recommendation, decision.plan, answer);
                }
            }
        },
    },
    {
        answers: [RULES_CREATED, HALF_DONE_APPLY],
        kind: 'apply',
        render: (answer: AdvisorApplyResult) => {
            applyReport(answer, false);
            applyWarnings(answer);
        },
    },
    {
        answers: [{ ...ADD, status: 'dismissed' }],
        kind: 'dismiss',
        render: (answer: AdvisorRecommendation) => {
            dismissReport(answer, 'other', false);
        },
    },
    {
        answers: [JOURNAL_PAGE([ACTION, DISMISS_ROW])],
        kind: 'journal',
        render: (answer: JournalPage) => {
            const withFollowup = detail(ADD, { followup_3d: FOLLOWUP_3D }) as AdvisorDetail;
            const details = new Map([[ACTION.recommendation_id, withFollowup]]);

            renderJournal(details, 1)(answer);
        },
    },
];

describe('budget advisor answers', () => {
    for (const { answers, kind, render } of CASES) {
        it(`${kind}: every answer is either refused as malformed or printed whole, never broken half way`, async () => {
            const broken: string[] = [];

            for (const answer of answers) {
                // The whole answer passes and prints: the check is no stricter than the service
                await expectAnswer(kind, Promise.resolve(answer));
                render(answer as never);

                for (const path of pathsOf(answer)) {
                    for (const change of ['delete', 'null', 'other type'] as const) {
                        const mutated = changed(answer, path, change);

                        const refused = await expectAnswer(kind, Promise.resolve(mutated)).then(
                            () => false,
                            (error: unknown) => error instanceof ApiError && error.code === 'malformed_response',
                        );

                        if (!refused) {
                            try {
                                render(mutated as never);
                            } catch (error) {
                                broken.push(`${path.join('.')} (${change}): ${(error as Error).message}`);
                            }
                        }
                    }
                }
            }

            expect(broken, 'fields a view breaks on that the answer check lets through').to.deep.equal([]);
        });
    }
});
