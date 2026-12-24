import { table } from './table.js';

import type {
    AnswerOptionReport,
    AnswerQuestionReport,
    CatalogQuestion,
    FlowAnswersAnswer,
    FlowAnswersCatalogAnswer,
    FlowOutcome,
} from '../../sdk/adapty/index.js';

/**
 * The quiz answers of a flow as text: the catalog as a table of questions, the report as one table per question.
 * `--json` has every field; the tables have the main numbers. A value the server calls `null` (a rate with nothing
 * to divide) prints as `—`, never as 0.
 */

const MISSING = '—';

const words = (text: string): string => text.replaceAll('_', ' ');

type Maybe = null | number | undefined;

export const percent = (value: Maybe): string => (value === null || value === undefined ? MISSING : `${value}%`);

export const money = (value: Maybe): string => (value === null || value === undefined ? MISSING : value.toFixed(2));

/** The first column and the text columns left-aligned. */
const leftTable = (rows: readonly string[][]): string[] => {
    const widths = rows[0]?.map((_, column) => Math.max(...rows.map(row => row[column]?.length ?? 0))) ?? [];

    return rows.map(row => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ').trimEnd());
};

/** What the request said and the answer does not. */
export type AnswersContext = {
    dateFrom: string;
    dateTo: string;
    dateType: string;
    /** Whether the user named the version; without one the server read the published version. */
    versionGiven: boolean;
};

const versionLine = (version: number, versionGiven: boolean): string => `Flow version ${version}${versionGiven ? '' : ' (published)'}`;

const questionTitle = (question: Pick<CatalogQuestion, 'question_id' | 'title'>): string => question.title ?? question.question_id;

/** `2 Goal`, or only the caption (else the id) when the catalog does not place the question. */
const screenName = (question: Pick<CatalogQuestion, 'screen_caption' | 'screen_id' | 'screen_order'>): string => {
    const name = question.screen_caption ?? question.screen_id;

    return question.screen_order === null ? name : `${question.screen_order} ${name}`;
};

const TOGGLE_LABELS: Readonly<Record<string, string>> = { false: 'Off', true: 'On' };

/** An answer as the dashboard names it: On and Off for a toggle, else the option title, else the value itself. */
export const answerLabel = (questionType: string | undefined, value: string, title?: null | string): string =>
    (questionType === 'toggle' ? TOGGLE_LABELS[value] : undefined) ?? title ?? value;

const COLLECTION_OFF = 'Answers are not collected in this version: set analytics.collectAnswers to true in the draft '
    + '(`flows draft update`) and publish; counting starts with the next published version.';

// Catalog

/** What `--answer <fact_key>=…` takes for this question. */
const answerValues = (question: CatalogQuestion): string => {
    // A toggle's catalog options carry the toggle's own title on `true`, not a label of the answer
    if (question.question_type === 'toggle') {
        return 'true (On), false (Off)';
    }

    if (question.options.length > 0) {
        return question.options
            .map(option => (option.title === null || option.title === option.id ? option.id : `${option.id} (${option.title})`))
            .join(', ');
    }

    return question.question_type === 'number' ? 'a number as text, e.g. 34 or 12.5' : MISSING;
};

const counted = (question: CatalogQuestion): string =>
    (question.tracked ? 'yes' : `no: ${words(question.untracked_reason ?? 'not tracked')}`);

const CATALOG_HEADER = ['Screen', 'Question', 'Type', 'Counted', 'Fact key'];

export const renderAnswersCatalog = ({ data }: FlowAnswersCatalogAnswer, versionGiven: boolean): string => {
    const version = versionLine(data.version, versionGiven);

    // Without a catalog nothing tells whether the version collects answers: `collect_answers` is then always true
    if (!data.has_catalog) {
        return [
            version,
            '',
            'This version has no catalog of questions: it was published before answers were collected. '
            + '`flows answers get` still lists the answered questions under their ids.',
        ].join('\n');
    }

    const lines = [`${version} · answer collection ${data.collect_answers ? 'on' : 'off'}`, ''];

    if (!data.collect_answers) {
        lines.push(COLLECTION_OFF, '');
    }

    if (data.questions.length === 0) {
        lines.push('This version has no questions.');

        return lines.join('\n');
    }

    let screen: string | undefined;

    const rows = data.questions.map((question) => {
        const name = screenName(question);
        const shown = name === screen ? '' : name;

        screen = name;

        return [shown, questionTitle(question), words(question.question_type), counted(question), question.fact_key];
    });

    const [header = '', ...aligned] = leftTable([CATALOG_HEADER, ...rows]);
    // The answers go under the question column: as wide as the screen column and its gap
    const indent = ' '.repeat(Math.max(CATALOG_HEADER[0]?.length ?? 0, ...rows.map(row => row[0]?.length ?? 0)) + 2);

    lines.push(header, ...aligned.flatMap((line, index) => {
        const question = data.questions[index];

        return question === undefined ? [line] : [line, `${indent}answers: ${answerValues(question)}`];
    }));

    return lines.join('\n');
};

// Report

const REPORT_HEADER = ['Answer', 'Users', 'Share', 'CR purchases', 'CR trials', 'ARPU', 'Revenue'];

const outcomeCells = (outcome: FlowOutcome): string[] => [
    percent(outcome.purchase_conversion),
    percent(outcome.trial_conversion),
    money(outcome.arpu),
    money(outcome.revenue),
];

/** `screen 2 Goal, step 3`: the step only when the funnel of the same body shows the screen at exactly one. */
const whereShown = (question: AnswerQuestionReport, steps: ReadonlyMap<string, number[]>): string => {
    const screen = `screen ${screenName(question)}`;
    const [step, ...more] = steps.get(question.screen_id) ?? [];

    return step === undefined || more.length > 0 ? screen : `${screen}, step ${step}`;
};

const numberLine = (question: AnswerQuestionReport): string[] => {
    const stats = question.number_stats;

    if (stats === null) {
        return [];
    }

    const number = (value: null | number): string => (value === null ? MISSING : String(value));

    return [`Min ${number(stats.min)} · Max ${number(stats.max)} · Average ${number(stats.avg)} · Median ${number(stats.median)}`];
};

const optionRow = (
    questionType: string,
    option: AnswerOptionReport,
    baseline: ReadonlyMap<string, null | number> | undefined,
): string[] => {
    const share = [percent(option.share_of_respondents)];

    if (baseline !== undefined) {
        share.push(percent(baseline.get(option.value)));
    }

    const users = String(option.answered + option.defaulted);

    return [answerLabel(questionType, option.value, option.title), users, ...share, ...outcomeCells(option.outcome)];
};

const questionLines = (
    question: AnswerQuestionReport,
    index: number,
    steps: ReadonlyMap<string, number[]>,
    baseline: ReadonlyMap<string, null | number> | undefined,
): string[] => {
    const title = question.in_catalog ? questionTitle(question) : `${question.question_id} (not in the catalog)`;
    const lines = [`${index + 1}. ${title} · ${words(question.question_type)} · ${whereShown(question, steps)}`];

    if (!question.tracked) {
        lines.push(`Not counted: ${words(question.untracked_reason ?? 'not tracked')}`);

        if (question.respondents === 0) {
            return lines;
        }
    }

    const respondents = question.respondent_outcome;

    lines.push(
        [
            `${question.reach_basis === 'question' ? 'Saw the question' : 'Saw the screen'} ${question.reached}`,
            `Answered ${question.answered}`,
            `Left the default ${question.defaulted}`,
            `Skipped ${question.skipped}`,
            `Response rate ${percent(question.response_rate)}`,
        ].join(' · '),
        `Respondents: CR purchases ${percent(respondents.purchase_conversion)} · CR trials ${percent(respondents.trial_conversion)} `
        + `· ARPU ${money(respondents.arpu)} · Revenue ${money(respondents.revenue)}`,
        ...numberLine(question),
    );

    if (question.options.length === 0) {
        lines.push('No answers.');

        return lines;
    }

    const header = baseline === undefined ? REPORT_HEADER : [...REPORT_HEADER.slice(0, 3), 'Share (all)', ...REPORT_HEADER.slice(3)];

    lines.push(table([header, ...question.options.map(option => optionRow(question.question_type, option, baseline))]));

    return lines;
};

export const renderAnswersReport = ({ data }: FlowAnswersAnswer, context: AnswersContext): string => {
    const lines = [`${versionLine(data.version, context.versionGiven)} · ${context.dateFrom} to ${context.dateTo} · ${words(context.dateType)}`];

    lines.push(data.baseline === null
        ? `Entered ${data.entered}`
        : `Entered ${data.entered} with the answers asked for, of ${data.baseline.entered} users`);

    if (!data.has_catalog) {
        lines.push('This version has no catalog of questions: the answered questions are listed under their ids.');
    } else if (!data.collect_answers) {
        lines.push(COLLECTION_OFF);
    }

    if (data.entered === 0) {
        lines.push('No users entered this flow in this period.');
    }

    if (data.questions.length === 0) {
        lines.push('', 'No questions.');

        return lines.join('\n');
    }

    const steps = new Map(data.screens.map(screen => [screen.screen_id, screen.step_orders]));

    const baselines = new Map((data.baseline?.questions ?? []).map(question => [
        question.fact_key,
        new Map(question.options.map(option => [option.value, option.share_of_respondents])),
    ]));

    for (const [index, question] of data.questions.entries()) {
        const shares = baselines.get(question.fact_key) ?? new Map<string, null | number>();
        const baseline = data.baseline === null ? undefined : shares;

        lines.push('', ...questionLines(question, index, steps, baseline));
    }

    return lines.join('\n');
};
