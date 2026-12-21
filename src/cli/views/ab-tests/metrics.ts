import { csvLine } from '../csv.js';
import { DATE_LENGTH, INDENT, MISSING, nodeTitle, PATH_SEPARATOR, SEPARATOR, TOTAL, valueOf } from '../metrics.js';

import type {
    AbMetricsNode,
    AbTestMetricsDetail,
    AbTestMetricsRows,
    AbTestMetricsTotal,
    probabilityReasons,
    pValueReasons,
} from '../../../sdk/adapty/index.js';
import type { Cell } from '../csv.js';

/**
 * The A/B test metrics as text: one table of arms, whatever the number of arms. A node has up to 27
 * numbers; the table shows what answers "which arm is ahead": the weight, the revenue, the
 * purchases, the views, the P2BB (the chance, in percent, that the arm is the best by revenue per
 * viewer), the 99 % range of revenue per 1,000 unique viewers and the p-value. `--json` and `--csv`
 * have all of them. A P2BB or a p-value that is not computed comes as null and prints as `—`, with a
 * mark such as `— [1]` when the server says why (`probability_reason`, `p_value_reason`); the marks are
 * explained under the table. The revenue is net of refunds, so the range can be below 0.
 */

/**
 * Below this many payers the server does not model the range: it is 0, the mean and two times the mean
 * (two times the mean, the mean and 0 for a negative mean), and from 0 to the mean with no payers.
 */
const MIN_PAYERS = 50;

const NOTE = `Fewer than ${String(MIN_PAYERS)} payers on an arm: its range is 0 / mean / 2 × mean `
    + '(2 × mean / mean / 0 for a negative mean), and from 0 to the mean with no payers.';

const HEADERS = [
    'weight',
    'revenue',
    'purchases',
    'views',
    'P2BB %',
    'per 1K viewers, 99 % (low / mean / high)',
    'p-value',
];

type Line = { cells: string[]; label: string };

type Column = 'P2BB' | 'p-value';

const isNumber = (value: unknown): value is number => typeof value === 'number';

const fixed = (digits: number) => (value: null | number | undefined): string =>
    (isNumber(value) ? value.toFixed(digits) : MISSING);

/** What each known code means; a new code on the server needs a text here, or the type check fails. */
const PROBABILITY_REASON_TEXTS: Record<(typeof probabilityReasons)[number], string> = {
    arm_without_views: 'this arm has no viewers, so it is left out; the other arms are compared among themselves',
    calculation_failed: 'the model failed or gave no number',
    no_views: 'no arm has viewers',
    one_viewed_arm: 'only one arm has viewers: there is nothing to compare it with',
    other_arm_payers_exceed_viewers: 'another arm has more payers than viewers, so no arm is compared',
    payers_exceed_viewers: 'this arm has more payers than viewers, so no arm is compared',
};

const P_VALUE_REASON_TEXTS: Record<(typeof pValueReasons)[number], string> = {
    more_than_two_arms: 'three or more arms and no control arm',
    no_conversion_rate: 'this arm or the arm it is compared with has no conversion rate',
    not_compared: 'the arms are not compared (see the P2BB)',
    same_extreme_rate: 'both arms converted at 0 % or both at 100 %',
};

/** The code is printed only when it looks like one: the text of the server never reaches the terminal as is. */
const CODE = /^[a-z][a-z0-9_]{0,63}$/;

/** `P2BB not computed: <why> (<code>)`; a code this version does not know is `P2BB not computed (<code>)`. */
const reasonLine = (column: Column, code: string): string => {
    const texts: Readonly<Record<string, string>> = column === 'P2BB' ? PROBABILITY_REASON_TEXTS : P_VALUE_REASON_TEXTS;
    const text = Object.hasOwn(texts, code) ? texts[code] : undefined;
    const why = text === undefined ? '' : `: ${text}`;

    return CODE.test(code) ? `${column} not computed${why} (${code})` : `${column} not computed${why}`;
};

/**
 * The reasons met while the table is built, numbered in the order they first appear: the same code
 * of the same column has one number on every row.
 */
class Reasons {
    private readonly marks = new Map<string, { mark: string; text: string }>();

    /** The cell of a value: the number, `—`, or `— [n]` when the server says why the value is null. */
    cell(value: string, reason: unknown, column: Column): string {
        if (value !== MISSING || typeof reason !== 'string' || reason === '') {
            return value;
        }

        // Keyed on the printed line: two strings that are not codes both read "not computed" under one mark
        const text = reasonLine(column, reason);
        let entry = this.marks.get(text);

        if (entry === undefined) {
            entry = { mark: `[${String(this.marks.size + 1)}]`, text };
            this.marks.set(text, entry);
        }

        return `${MISSING} ${entry.mark}`;
    }

    /** The legend under the table: one line for each mark. */
    legend(text: string): string {
        const lines = [...this.marks.values()].map(({ mark, text: reason }) => `${mark} ${reason}`);

        return [text, ...lines].join('\n');
    }
}

const range = ({ average_per_1000: mean, low_boundary: low, upper_boundary: high }: AbMetricsNode): string => {
    if (!isNumber(mean)) {
        return MISSING;
    }

    if (!isNumber(low) || !isNumber(high)) {
        return mean.toFixed(2);
    }

    return [low, mean, high].map(value => value.toFixed(2)).join(' / ');
};

const cellsOf = (node: AbMetricsNode, reasons: Reasons): string[] => [
    isNumber(node.weight) ? String(node.weight) : MISSING,
    fixed(2)(node.revenue),
    isNumber(node.purchases) ? String(node.purchases) : MISSING,
    isNumber(node.views) ? String(node.views) : MISSING,
    reasons.cell(fixed(2)(node.probability), node.probability_reason, 'P2BB'),
    range(node),
    reasons.cell(fixed(3)(node.p_value), node.p_value_reason, 'p-value'),
];

/** A period point has no title, only a timestamp (`Z`, `.000Z` or an offset like `+02:00`): its label is the date. */
const labelOf = (node: AbMetricsNode): string => {
    if (node.period !== undefined) {
        return nodeTitle(node);
    }

    return node.title ?? node.paywall?.title ?? node.paywall_id ?? node.variation_id ?? node.flow_id ?? MISSING;
};

/** The labels left-aligned, the numbers right-aligned in one column each, under one header row. */
const table = (lines: readonly Line[]): string => {
    const all: Line[] = [{ cells: HEADERS, label: '' }, ...lines];
    const labelWidth = Math.max(...all.map(line => line.label.length));
    const widths = HEADERS.map((_, index) => Math.max(...all.map(line => line.cells[index]?.length ?? 0)));

    return all
        .map(({ cells, label }) => {
            const numbers = cells.map((cell, index) => cell.padStart(widths[index] ?? 0));

            return [label.padEnd(labelWidth), ...numbers].join(SEPARATOR).trimEnd();
        })
        .join('\n');
};

/** An arm, its period points right under it, then its children (products, screens) while `level` is under `depth`. */
const armLines = (arm: AbMetricsNode, depth: number, level: number, lines: Line[], reasons: Reasons): void => {
    lines.push({ cells: cellsOf(arm, reasons), label: INDENT.repeat(level) + labelOf(arm) });

    for (const point of arm.values ?? []) {
        lines.push({ cells: cellsOf(point, reasons), label: INDENT.repeat(level + 1) + labelOf(point) });
    }

    if (level < depth) {
        for (const child of arm.items ?? []) {
            armLines(child, depth, level + 1, lines, reasons);
        }
    }
};

const hasRange = (arm: AbMetricsNode): boolean => isNumber(arm.low_boundary) && isNumber(arm.upper_boundary);

const fewPayers = (arm: AbMetricsNode): boolean => (arm.unique_paid_subscribers ?? MIN_PAYERS) < MIN_PAYERS;

const withNote = (text: string, arms: readonly AbMetricsNode[]): string =>
    (arms.some(arm => hasRange(arm) && fewPayers(arm)) ? `${text}\n${NOTE}` : text);

/** One Total line per test, from the numbers of the test itself (never a sum of its arms), then its arms. */
export const renderAbTestRows = ({ data }: AbTestMetricsRows): string => {
    if (data.length === 0) {
        return 'No metrics for these IDs.';
    }

    const lines: Line[] = [];
    const reasons = new Reasons();

    for (const test of data) {
        lines.push({ cells: cellsOf(test, reasons), label: `${test.ab_test_id}  ${TOTAL}` });

        for (const arm of test.items ?? []) {
            armLines(arm, 1, 1, lines, reasons);
        }
    }

    return withNote(reasons.legend(table(lines)), data.flatMap(test => test.items ?? []));
};

type Day = null | string | undefined;

const dayText = (word: string, day: Day): string | undefined => (day === null || day === undefined ? undefined : `${word} ${day.slice(0, DATE_LENGTH)}`);

/** The test title, its state and its dates, on one line over the table. */
const head = (title: string | undefined, state: string | undefined, startedAt: Day, stoppedAt?: Day): string =>
    [title ?? MISSING, state, dayText('started', startedAt), dayText('stopped', stoppedAt)]
        .filter((part): part is string => part !== undefined)
        .join(SEPARATOR);

const armsOf = (data: AbTestMetricsDetail['data']): AbMetricsNode[] => data.metrics ?? data.items ?? [];

/** The arms of the window, with no Total line: a paywall answer has none, and the flow results page removes it. */
export const renderAbTestDetail = ({ data }: AbTestMetricsDetail, depth: number): string => {
    const arms = armsOf(data);
    const lines: Line[] = [];
    const reasons = new Reasons();

    for (const arm of arms) {
        armLines(arm, depth, 1, lines, reasons);
    }

    const title = data.ab_test?.title ?? data.title ?? undefined;

    return withNote(reasons.legend(`${head(title, data.state, data.started_at)}\n${table(lines)}`), arms);
};

/** The arms over the whole life of the test, with no Total line. */
export const renderAbTestTotal = ({ data }: AbTestMetricsTotal): string => {
    const reasons = new Reasons();
    const lines = data.metrics.map((arm): Line => ({ cells: cellsOf(arm, reasons), label: INDENT + labelOf(arm) }));
    const text = `${head(data.ab_test.title, data.state, data.started_at, data.stopped_at)}\n${table(lines)}`;

    return withNote(reasons.legend(text), data.metrics);
};

/**
 * One fixed set of columns for a paywall and a flow test, so a script reads both with one header: the
 * 27 metrics, `users` and `installs`, then what an arm adds, and last the reason codes of a null P2BB
 * and p-value (after the numbers, so the columns before them keep their places). A type that has no
 * value leaves the cell empty. `--json` has everything else. A fixed list, unlike `metricColumns` of
 * the tree view, which reads the first node: here the header must not depend on the type of the test.
 */
const csvColumns = [
    'views', 'unique_profiles_views', 'total_completions', 'total_uniq_completions', 'from_start_conversion',
    'revenue', 'proceeds', 'net_revenue', 'purchases', 'trials', 'unique_subscribers', 'unique_paid_subscribers',
    'arppu', 'arpu', 'conversion_rate_purchases', 'conversion_rate_trials', 'trials_cancelled', 'refunds', 'arpas',
    'apppu', 'appas', 'conversion_rate_refunds', 'conversion_rate_purchases_by_users', 'conversion_rate_trials_by_users',
    'conversion_rate_trial_paid', 'trials_finished', 'trials_paid', 'users', 'installs',
    'weight', 'probability', 'low_boundary', 'average_per_1000', 'upper_boundary', 'p_value',
    'probability_reason', 'p_value_reason',
];

/**
 * The ids and the flag of a node, in the same columns for every type, so a row matches `--json`: the
 * paywall of a paywall arm; the variation, the flow, the screen and the product of a flow node.
 */
const idColumns = ['paywall_id', 'variation_id', 'flow_id', 'screen_id', 'product_id', 'in_current_state'];

const idCells = (node: AbMetricsNode): Cell[] => idColumns.map(name => valueOf(node, name));

/** One row for each test and each of its arms: the test id, the level, the arm, the ids, then the numbers. */
export const abTestRowsCsv = ({ data }: AbTestMetricsRows): string => {
    const row = (id: string, level: string, label: string, node: AbMetricsNode): string =>
        csvLine([id, level, label, ...idCells(node), ...csvColumns.map(name => valueOf(node, name))]);

    const rows = data.flatMap(test => [
        row(test.ab_test_id, 'test', '', test),
        ...(test.items ?? []).map(arm => row(test.ab_test_id, 'arm', labelOf(arm), arm)),
    ]);

    return [csvLine(['ab_test_id', 'level', 'arm', ...idColumns, ...csvColumns]), ...rows].join('\n');
};

/**
 * One row for each node under the test, periods included: the path from the root, the level, the
 * title, the ids, the numbers. A flow answer is a tree and its root (the test) has a row; a paywall
 * answer has only arms, so no root row.
 */
export const abTestDetailCsv = ({ data }: AbTestMetricsDetail): string => {
    const nodes: { level: string; node: AbMetricsNode; path: string }[] = [];

    const visit = (node: AbMetricsNode, path: readonly string[], fallbackLevel: string): void => {
        const here = [...path, labelOf(node)];

        nodes.push({ level: node.level ?? fallbackLevel, node, path: here.join(PATH_SEPARATOR) });

        for (const point of node.values ?? []) {
            visit(point, here, 'period');
        }

        for (const child of node.items ?? []) {
            visit(child, here, 'node');
        }
    };

    if (data.metrics === undefined) {
        visit(data, [], 'root');
    } else {
        for (const arm of data.metrics) {
            visit(arm, [], 'arm');
        }
    }

    const rows = nodes.map(({ level, node, path }) =>
        csvLine([path, level, labelOf(node), ...idCells(node), ...csvColumns.map(name => valueOf(node, name))]));

    return [csvLine(['path', 'level', 'title', ...idColumns, ...csvColumns]), ...rows].join('\n');
};
