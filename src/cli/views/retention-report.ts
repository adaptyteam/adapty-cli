import { formatValue, NO_DATA } from './analytics/segments.js';
import { csvLine } from './csv.js';
import { table } from './table.js';

import type { Cell } from './csv.js';
import type { RetentionReport, RetentionReportBreakdown, RetentionReportRow } from '../../sdk/adapty/retention-messaging/index.js';

type Field = keyof RetentionReportRow;

/** The fields of each breakdown, in the order of the CSV columns, whatever order the breakdowns were given in. */
const BREAKDOWN_FIELDS: readonly (readonly [breakdown: RetentionReportBreakdown, fields: readonly Field[]])[] = [
    ['date', ['date']],
    ['product', ['product_id', 'product_name']],
    ['country', ['country']],
    ['message', [
        'message_id', 'message_name', 'message_type', 'message_status', 'message_started_at', 'promo_offer_id', 'plan_switch_product_id',
    ]],
];

const METRIC_FIELDS: readonly Field[] = [
    'shown', 'retained', 'churned', 'pending', 'matured', 'saved_users', 'save_rate', 'retention_rate', 'saved_revenue',
];

/** From `meta`, not from the rows: a report with no rows has the same columns. */
const fieldsOf = ({ meta }: RetentionReport): Field[] => [
    ...BREAKDOWN_FIELDS.filter(([breakdown]) => meta.group_by.includes(breakdown)).flatMap(([, fields]) => fields),
    ...METRIC_FIELDS,
];

/** A list is one cell; an empty one is an empty cell, as null is. */
const cellOf = (row: RetentionReportRow, field: Field): Cell => {
    const value = row[field];

    if (Array.isArray(value)) {
        return value.length === 0 ? null : value.join(';');
    }

    return value;
};

/** `app_id` and `calculated_at` are on each row, so the files of several apps or weeks can be joined. */
export const retentionReportCsv = (report: RetentionReport): string => {
    const fields = fieldsOf(report);
    const { app_id: appId, calculated_at: calculatedAt } = report.meta;

    return [
        csvLine(['app_id', ...fields, 'calculated_at']),
        ...report.data.map(row => csvLine([appId, ...fields.map(field => cellOf(row, field)), calculatedAt])),
    ].join('\n');
};

/** The columns of the table; a field with no header here is only in --json and --csv. */
const HEADERS: Partial<Record<Field, string>> = {
    churned: 'Churned',
    country: 'Country',
    date: 'Date',
    matured: 'Matured',
    message_id: 'Message ID',
    message_name: 'Message',
    message_status: 'Status',
    message_type: 'Type',
    pending: 'Pending',
    product_id: 'Product ID',
    product_name: 'Product',
    retained: 'Retained',
    retention_rate: 'Retention rate %',
    save_rate: 'Save rate %',
    saved_revenue: 'Saved revenue, USD',
    saved_users: 'Saved users',
    shown: 'Shown',
};

const TWO_DECIMALS = new Set<Field>(['retention_rate', 'save_rate', 'saved_revenue']);

const tableCell = (row: RetentionReportRow, field: Field): string => {
    const value = cellOf(row, field);

    return typeof value === 'number' && TWO_DECIMALS.has(field) ? value.toFixed(2) : formatValue(value);
};

const OMITTED = '--json and --csv give every field: the start date, the promo offers and the plan-switch products of each message.';

export const renderRetentionReport = (report: RetentionReport): string => {
    const { data, meta } = report;

    const heading = [
        'Retention message report',
        meta.mode,
        `${meta.date_from} – ${meta.date_to} (UTC)`,
        ...(meta.message_id === null ? [] : [`message ${meta.message_id}`]),
        `calculated at ${meta.calculated_at}`,
    ].join(', ');

    if (data.length === 0) {
        return [heading, NO_DATA].join('\n\n');
    }

    const fields = fieldsOf(report).filter(field => HEADERS[field] !== undefined);
    const rows = data.map(row => fields.map(field => tableCell(row, field)));
    const more = meta.group_by.includes('message') ? [OMITTED] : [];

    return [heading, table([fields.map(field => HEADERS[field] ?? field), ...rows]), ...more].join('\n\n');
};
