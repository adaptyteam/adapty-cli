import { renderFooter } from '../list.js';
import { renderRecord } from '../record.js';

import { mappingSentences } from './rules.js';

import type {
    UpsertedMappings,
    VirtualCurrencyDetail,
    VirtualCurrencyList,
    VirtualCurrencyMapping,
} from '../../../sdk/adapty/index.js';

/**
 * The currencies of an app as text. The tables have the fields a person picks by; `--json` has every field of
 * the server, `updated_at` (the token of a write) included.
 */

/** Every column left-aligned: the cells are words and ids. */
export const leftTable = (rows: readonly string[][]): string => {
    const widths = rows[0]?.map((_, column) => Math.max(...rows.map(row => row[column]?.length ?? 0))) ?? [];

    return rows.map(row => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ').trimEnd()).join('\n');
};

export const renderCurrencyList = (page: VirtualCurrencyList): string => {
    const footer = `${renderFooter(page.meta.pagination)}; the app can have ${page.meta.remaining_count} more`;

    if (page.data.length === 0) {
        return `No virtual currencies.\n${footer}`;
    }

    const rows = page.data.map(currency =>
        [currency.code, currency.name, String(currency.products_count), currency.virtual_currency_id]);

    return `${leftTable([['Code', 'Name', 'Products', 'Currency ID'], ...rows])}\n\n${footer}`;
};

/** `30 coins for each purchase; 20 coins at each payment`: what one mapping gives, all its rules in one line. */
export const creditOf = (mapping: VirtualCurrencyMapping): string => mappingSentences(mapping).join('; ');

/** One row for each rule: the product and its type on the first row of the product only. */
const mappingRows = (mapping: VirtualCurrencyMapping): string[][] => mappingSentences(mapping)
    .map((sentence, index) => (index === 0 ? [mapping.product_id, mapping.product_type, sentence] : ['', '', sentence]));

const mappingTable = (mappings: readonly VirtualCurrencyMapping[]): string => (mappings.length === 0
    ? 'No product mappings: no purchase gives this currency.'
    : leftTable([['Product ID', 'Type', 'Rule'], ...mappings.flatMap(mapping => mappingRows(mapping))]));

export const renderCurrency = (currency: VirtualCurrencyDetail): string => {
    const { mappings, ...fields } = currency;

    return `${renderRecord(fields)}\n\n${mappingTable(mappings)}`;
};

/** What a write answers: one line that says what was done, then the currency. */
export const renderWrittenCurrency = (line: string) => (currency: VirtualCurrencyDetail): string =>
    `${line}\n${renderCurrency(currency)}`;

const idsOf = (ids: readonly string[]): string => (ids.length === 0 ? 'none' : ids.join(', '));

export const renderUpserted = (answer: UpsertedMappings): string => {
    const { changes, ...currency } = answer;

    return [
        'Mappings saved.',
        `Created: ${idsOf(changes.created)}`,
        `Updated: ${idsOf(changes.updated)}`,
        `Unchanged: ${idsOf(changes.unchanged)}`,
        renderCurrency(currency),
    ].join('\n');
};
