import { NO_ANSWER } from '../../sdk/adapty/index.js';

import { answerLabel, money as moneyOrMissing, percent } from './flow-answers.js';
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

    return answerLabel(question?.question_type, value, question?.options.find(option => option.id === value)?.title);
};

const outcomeRow = (label: string, outcome: FlowOutcome | null | undefined, entered: number): string[] => [
    label,
    String(outcome?.profiles ?? entered),
    percent(outcome?.purchase_conversion),
    percent(outcome?.trial_conversion),
    moneyOrMissing(outcome?.arpu),
    moneyOrMissing(outcome?.revenue),
];

const LABEL_LIMIT = 20;
const GROUP_HEADER = ['Reached', 'Drop'] as const;

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Characters as a reader counts them (grapheme clusters), so an emoji is one and is never cut in half. */
const charactersOf = (text: string): string[] => Array.from(GRAPHEMES.segment(text), ({ segment }) => segment);

const widthOf = (text: string): number => charactersOf(text).length;

const padEnd = (text: string, width: number): string => text + ' '.repeat(Math.max(0, width - widthOf(text)));

/** A label cut to the width of a column group, so a long answer title does not push the table off the terminal. */
const shortLabel = (label: string): string => {
    const characters = charactersOf(label);

    return characters.length > LABEL_LIMIT ? `${characters.slice(0, LABEL_LIMIT - 1).join('')}…` : label;
};

type ColumnGroup = {
    /** One `[reached, drop rate]` pair per step. */
    cells: (readonly [string, string])[];
    label: string;
};

/**
 * The steps down, a group of two columns (reached, drop rate) per segment across: the segment label over its group,
 * the step titles left-aligned, the numbers right-aligned.
 */
const groupedTable = (titles: readonly string[], groups: readonly ColumnGroup[]): string[] => {
    const first = Math.max('Step'.length, ...titles.map(title => widthOf(title)));

    const widths = groups.map(({ cells, label }) => {
        const reached = Math.max(GROUP_HEADER[0].length, ...cells.map(([cell]) => cell.length));
        const drop = Math.max(GROUP_HEADER[1].length, ...cells.map(([, cell]) => cell.length));

        // A label wider than its two columns widens the drop column
        return [reached, Math.max(drop, widthOf(shortLabel(label)) - reached - SEPARATOR.length)] as const;
    });

    const line = (start: string, parts: readonly string[]): string =>
        [padEnd(start, first), ...parts].join(SEPARATOR).trimEnd();

    return [
        line('', groups.map(({ label }, index) => {
            const [reached = 0, drop = 0] = widths[index] ?? [];

            return padEnd(shortLabel(label), reached + SEPARATOR.length + drop);
        })),
        line('Step', widths.flatMap(([reached, drop]) => [GROUP_HEADER[0].padStart(reached), GROUP_HEADER[1].padStart(drop)])),
        ...titles.map((title, row) => line(title, groups.flatMap(({ cells }, index) => {
            const [reached = '', drop = ''] = cells[row] ?? [];
            const [reachedWidth = 0, dropWidth = 0] = widths[index] ?? [];

            return [reached.padStart(reachedWidth), drop.padStart(dropWidth)];
        }))),
    ];
};

/**
 * The split funnel: what each segment bought, then the users of each segment at each step of the whole funnel and
 * the share of them who left there. A segment's own funnel is matched by step number; a step it never reached is 0.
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

    const cellsAt = (steps: readonly FlowFunnelStep[], order: number): [string, string] => {
        const step = steps.find(item => item.step_order === order);

        return step === undefined ? ['0', MISSING] : [String(step.reached), percent(step.drop_off_rate)];
    };

    lines.push(...groupedTable(
        data.steps.map(step => stepTitle(step)),
        [
            { cells: data.steps.map(step => cellsAt(data.steps, step.step_order)), label: 'All users' },
            ...segments.map((segment, index) => ({
                cells: data.steps.map(step => cellsAt(segment.steps, step.step_order)),
                label: labels[index] ?? segment.value,
            })),
        ],
    ));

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
