import { NO_ANSWER } from '../../sdk/adapty/index.js';

import { money as moneyOrMissing, percent } from './flow-answers.js';
import { table } from './table.js';

import type {
    CatalogQuestion,
    FlowFunnelAnswer,
    FlowFunnelScreen,
    FlowFunnelSegment,
    FlowFunnelStep,
    FlowOutcome,
} from '../../sdk/adapty/index.js';

/**
 * The screen funnel of a flow as text: what the Funnel tab of the dashboard shows. A summary line,
 * then one row for each step and, under a step that has more than one screen, one row for each of
 * its screens; split by an answer, what each segment bought and the users of each segment at each step.
 * `--json` and `--csv` have every field; the table has the main numbers. A value the
 * server calls `null` (a rate that does not apply, the revenue of an onboarding screen) prints as
 * `—`, and a rate is not 0.
 */

const MISSING = '—';
const SEPARATOR = '  ';
const SCREEN_INDENT = '    ';
const HEADER = ['Step', 'Type', 'Reached', 'Completed', 'Drop rate', 'Revenue'];

/** What the request said and the answer does not: the period and the date type. */
export type FlowFunnelContext = {
    dateFrom: string;
    dateTo: string;
    dateType: string;
    /** The split question as the catalog of the version has it, for the labels; none when it could not be read. */
    splitQuestion?: CatalogQuestion | undefined;
    /** Whether the user named the version; without one the server read the published version. */
    versionGiven: boolean;
};

const count = (value: null | number): string => (value === null ? MISSING : String(value));

const money = (value: null | number): string => (value === null ? MISSING : value.toFixed(2));

/** `8 (66.67%)`: the count, then its rate when there is one. */
const withRate = (value: null | number, rate: null | number): string =>
    (value === null || rate === null ? count(value) : `${value} (${rate}%)`);

const screenRow = (screen: FlowFunnelScreen): string[] => [
    SCREEN_INDENT + screen.title,
    screen.screen_type,
    count(screen.reached),
    count(screen.completed),
    count(screen.drop_off),
    money(screen.revenue),
];

const stepTitle = (step: FlowFunnelStep): string => {
    const [only, ...others] = step.screens;

    return only !== undefined && others.length === 0 ? `${step.step_order} ${only.title}` : `${step.step_order} ${step.screens.length} screens`;
};

const stepRows = (step: FlowFunnelStep): string[][] => {
    const [only, ...others] = step.screens;
    const single = only !== undefined && others.length === 0;

    const row = [
        stepTitle(step),
        single ? only.screen_type : '',
        withRate(step.reached, step.reached_rate),
        count(step.completed),
        withRate(step.drop_off, step.drop_off_rate),
        money(step.revenue),
    ];

    return single ? [row] : [row, ...step.screens.map(screen => screenRow(screen))];
};

const alignRows = (rows: readonly string[][]): string => {
    const widths = HEADER.map((_, index) => Math.max(...rows.map(row => row[index]?.length ?? 0)));

    return rows
        .map(row => row.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join(SEPARATOR).trimEnd())
        .join('\n');
};

/** A period without users has no steps: the screens of the version, all zeros, in builder order. */
const emptyRows = ({ data }: FlowFunnelAnswer): string[][] =>
    data.version_screens.map(screen => [screen.title, screen.screen_type, '0', '0', '0', screen.screen_type === 'paywall' ? '0.00' : MISSING]);

/** A segment as the catalog names the answer: the option title, a number or a toggle value as it is. */
const segmentLabel = (value: string, question: CatalogQuestion | undefined): string => {
    if (value === NO_ANSWER) {
        return 'No answer';
    }

    return question?.options.find(option => option.id === value)?.title ?? value;
};

const outcomeRow = (label: string, outcome: FlowOutcome | null | undefined, entered: number): string[] => [
    label,
    String(outcome?.profiles ?? entered),
    percent(outcome?.purchase_conversion),
    percent(outcome?.trial_conversion),
    moneyOrMissing(outcome?.arpu),
    moneyOrMissing(outcome?.revenue),
];

/**
 * The split funnel: what each segment bought, then the users of each segment at each step of the whole funnel.
 * A segment's own funnel is matched by step number; a step it never reached is 0.
 */
const splitLines = (answer: FlowFunnelAnswer, context: FlowFunnelContext): string[] => {
    const { data } = answer;
    const segments: FlowFunnelSegment[] = data.fact_segments ?? [];
    const question = context.splitQuestion;
    const name = question === undefined ? (data.group_by_fact ?? '') : (question.title ?? question.question_id);
    const several = question?.question_type === 'multi_choice' ? ' (a multiple choice: a user is in the segment of each answer)' : '';
    const labels = segments.map(segment => segmentLabel(segment.value, question));

    const lines = [`Split by the answer to: ${name}${several}`, ''];

    lines.push(
        table([
            ['Segment', 'Users', 'CR purchases', 'CR trials', 'ARPU', 'Revenue'],
            outcomeRow('All users', data.outcome, data.summary.entered),
            ...segments.map((segment, index) =>
                outcomeRow(labels[index] ?? segment.value, segment.outcome, segment.summary.entered)),
        ]),
        '',
    );

    if (data.steps.length === 0) {
        lines.push('No users entered this flow in this period.');

        return lines;
    }

    const reachedAt = (steps: readonly FlowFunnelStep[], order: number): string => {
        const step = steps.find(item => item.step_order === order);

        return step === undefined ? '0' : withRate(step.reached, step.reached_rate);
    };

    lines.push(table([
        ['Step', 'All users', ...labels],
        ...data.steps.map(step => [
            stepTitle(step),
            withRate(step.reached, step.reached_rate),
            ...segments.map(segment => reachedAt(segment.steps, step.step_order)),
        ]),
    ]));

    return lines;
};

export const renderFlowFunnel = (answer: FlowFunnelAnswer, context: FlowFunnelContext): string => {
    const { steps, summary, version } = answer.data;
    const published = context.versionGiven ? '' : ' (published)';
    const dateType = context.dateType.replaceAll('_', ' ');

    const lines = [
        `Flow version ${version}${published} · ${context.dateFrom} to ${context.dateTo} · ${dateType}`,
        [
            `Entered ${summary.entered}`,
            `Completed ${withRate(summary.completed, summary.completion_rate)}`,
            `Drop rate ${withRate(summary.dropped, summary.drop_rate)}`,
            `Revenue ${money(summary.revenue)}`,
        ].join(' · '),
        '',
    ];

    if (answer.data.fact_segments !== null && answer.data.fact_segments !== undefined) {
        return [...lines, ...splitLines(answer, context)].join('\n');
    }

    if (steps.length === 0) {
        lines.push('No users entered this flow in this period. The screens of the version:', '');
    }

    const rows = steps.length === 0 ? emptyRows(answer) : steps.flatMap(step => stepRows(step));

    lines.push(alignRows([HEADER, ...rows]));

    return lines.join('\n');
};
