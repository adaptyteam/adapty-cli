import { toFlowFunnelRequest } from './flow-funnel.js';

import type { FlowFunnelInput, FlowOutcome } from './flow-funnel.js';

/**
 * The quiz answers of a flow version: the catalog of its questions and the answers report (the Answers tab of the
 * dashboard). `flows.ts` keeps the paths; the answers pass through exactly as they arrive, in snake_case, so what
 * `--json` prints is what the tab reads. A rate is a percent with 2 decimals and `null` where it does not apply;
 * `null` is never 0.
 *
 * A question is named by its `fact_key` (`flow_answer:<flow_id>:<question_id>`) everywhere. Take it from the
 * catalog; a client never builds one.
 */

/** `single_choice`, `multi_choice`, `toggle` or `number`; the server may add a type, so any text passes. */
export type AnswerQuestionType = string;

/**
 * Why a question of the catalog sends no answers: `disabled_by_author`, `flow_collection_off`,
 * `ineligible_duplicate_ids`, `ineligible_empty_ids`, `ineligible_other`; the server may add one.
 */
export type UntrackedReason = string;

export type CatalogOption = {
    id: string;
    title: null | string;
};

export type CatalogQuestion = {
    fact_key: string;
    options: CatalogOption[];
    /** The position on its screen. */
    order: number;
    question_id: string;
    question_type: AnswerQuestionType;
    /** `question`: the question can be hidden while its screen shows, so it counts as reached only when seen. */
    reach: string;
    screen_caption: null | string;
    screen_id: string;
    /** Null when the catalog does not place the question on a screen. */
    screen_order: null | number;
    title: null | string;
    tracked: boolean;
    untracked_reason: null | UntrackedReason;
};

/**
 * The questions of one version, in screen order. `has_catalog: false` (and no questions): the version
 * has no catalog; the report still lists its answered questions, with their keys.
 * `collect_answers` is then always true and tells nothing: read it only with `has_catalog: true`.
 */
export type FlowAnswersCatalog = {
    collect_answers: boolean;
    flow_id: string;
    flow_version_id: string;
    has_catalog: boolean;
    questions: CatalogQuestion[];
    version: number;
};

export type FlowAnswersCatalogAnswer = {
    data: FlowAnswersCatalog;
    meta: null;
};

/** One answer to a question: an option id, `true` / `false`, or a number as text. */
export type AnswerOptionReport = {
    answered: number;
    defaulted: number;
    in_catalog: boolean;
    outcome: FlowOutcome;
    /** Above 100 in sum for a multi choice: a user is in each chosen option. */
    share_of_respondents: null | number;
    title: null | string;
    value: string;
};

export type NumberStats = {
    avg: number;
    max: number;
    median: number;
    min: number;
};

export type AnswerQuestionReport = Omit<CatalogQuestion, 'options' | 'order' | 'reach'> & {
    answered: number;
    defaulted: number;
    /** False for a question that users answered but the catalog does not have: its title is null. */
    in_catalog: boolean;
    /** Null unless a number question that somebody answered. */
    number_stats: NumberStats | null;
    /** The catalog's options in authored order, then the other answers given. */
    options: AnswerOptionReport[];
    /** Null, as `screen_order`, for an answered question that the catalog does not have. */
    order: null | number;
    /** What `reached` counted: `screen` or `question`, as the catalog's `reach`. */
    reach_basis: string;
    reached: number;
    reached_outcome: FlowOutcome;
    respondent_outcome: FlowOutcome;
    respondents: number;
    response_rate: null | number;
    skipped: number;
};

/** The report's screen of questions: its exact viewers and its step in the funnel of the same body. */
export type AnswerScreen = {
    screen_id: string;
    /** Several, or none, when the funnel shows the screen at several steps or at none. */
    step_orders: number[];
    viewers: number;
};

export type BaselineOption = Pick<AnswerOptionReport, 'answered' | 'defaulted' | 'outcome' | 'share_of_respondents' | 'value'>;

export type BaselineQuestion = Pick<
    AnswerQuestionReport,
    'answered' | 'defaulted' | 'fact_key' | 'number_stats' | 'reached' | 'respondent_outcome' | 'respondents' | 'response_rate' | 'skipped'
> & { options: BaselineOption[] };

/** The same figures without the answer filters: "vs all users". */
export type AnswersBaseline = {
    entered: number;
    questions: BaselineQuestion[];
};

export type FlowAnswersReport = Omit<FlowAnswersCatalog, 'questions'> & {
    /** Null unless the request filtered by answers. */
    baseline: AnswersBaseline | null;
    /** The users of the period and filters, answer filters included. */
    entered: number;
    questions: AnswerQuestionReport[];
    screens: AnswerScreen[];
};

export type FlowAnswersAnswer = {
    data: FlowAnswersReport;
    meta: null;
};

/** The funnel's input with the answer filters and without the split: the report refuses `group_by_fact`. */
export type FlowAnswersInput = Omit<FlowFunnelInput, 'splitByAnswer'>;

/** The report's body is the funnel's, without `group_by_fact`. */
export const toFlowAnswersRequest = (input: FlowAnswersInput) =>
    toFlowFunnelRequest({ ...input, splitByAnswer: undefined });
