import { expect } from 'chai';

import {
    abTestDetailCsv,
    abTestRowsCsv,
    renderAbTestDetail,
    renderAbTestRows,
    renderAbTestTotal,
} from '../../../src/cli/views/ab-tests/metrics.js';

import type { AbMetricsNode, AbTestMetricsTotal } from '../../../src/sdk/adapty/index.js';

const TEST_ID = '9b8419eb-d897-42e0-be22-11bf7d57d413';

/**
 * A comparison the server could not compute: one arm has more payers than viewers, so P2BB and the
 * p-value are null on every arm. Revenue is net of refunds: arm A is below 0, and its range is
 * two times the mean, the mean and 0.
 */
const refunded: AbMetricsNode = {
    average_per_1000: -20,
    low_boundary: -40,
    p_value: null,
    probability: null,
    purchases: 12,
    revenue: -0.2,
    title: 'Variant A',
    unique_paid_subscribers: 12,
    upper_boundary: 0,
    values: [{ average_per_1000: -20, low_boundary: -40, p_value: null, period: '2026-09-01T00:00:00Z', probability: null, upper_boundary: 0 }],
    views: 10,
    weight: 50,
};

const positive: AbMetricsNode = {
    average_per_1000: 500,
    low_boundary: 0,
    p_value: null,
    probability: null,
    purchases: 3,
    revenue: 5,
    title: 'Variant B',
    unique_paid_subscribers: 3,
    upper_boundary: 1000,
    views: 10,
    weight: 50,
};

const TOTAL: AbTestMetricsTotal = {
    data: {
        ab_test: { ab_test_id: TEST_ID, title: 'Pricing test' },
        metrics: [refunded, positive],
        started_at: '2026-10-12T09:26:32.330093Z',
        state: 'live',
        stopped_at: null,
    },
};

/** The cells of a CSV row by the header names; no cell here holds a comma. */
const csvRows = (csv: string): Record<string, string>[] => {
    const [header = '', ...rows] = csv.split('\n');
    const names = header.split(',');

    return rows.map(row => Object.fromEntries(row.split(',').map((cell, index): [string, string] => [names[index] ?? '', cell])));
};

describe('A/B test metrics views', () => {
    it('a null P2BB and p-value print as a dash, and a negative range prints in order', () => {
        const lines = renderAbTestTotal(TOTAL).split('\n');

        expect(lines[2]).to.match(/^ {2}Variant A +50 +-0\.20 +12 +10 +— +-40\.00 \/ -20\.00 \/ 0\.00 +—$/);
        expect(lines[3]).to.match(/^ {2}Variant B +50 +5\.00 +3 +10 +— +0\.00 \/ 500\.00 \/ 1000\.00 +—$/);
        expect(lines.at(-1)).to.contain('2 × mean / mean / 0 for a negative mean');
    });

    it('a null P2BB with no arm above its viewers (one arm with no viewers) prints as a dash too', () => {
        const viewed = { ...positive, values: [{ ...positive, period: '2026-09-01T00:00:00Z' }] };

        const unseen: AbMetricsNode = {
            average_per_1000: 0, low_boundary: 0, p_value: null, probability: null, purchases: 0, revenue: 0,
            title: 'Variant C', unique_paid_subscribers: 0, upper_boundary: 0, views: 0, weight: 50,
        };

        const lines = renderAbTestDetail({ data: { metrics: [viewed, unseen], state: 'live' } }, 1).split('\n');

        expect(lines[2]).to.match(/^ {2}Variant B +50 +5\.00 +3 +10 +— +0\.00 \/ 500\.00 \/ 1000\.00 +—$/);
        expect(lines[3]).to.match(/^ {4}2026-09-01 +50 +5\.00 +3 +10 +— +0\.00 \/ 500\.00 \/ 1000\.00 +—$/);
        expect(lines[4]).to.match(/^ {2}Variant C +50 +0\.00 +0 +0 +— +0\.00 \/ 0\.00 \/ 0\.00 +—$/);
    });

    it('the period points and the list rows take a null P2BB too', () => {
        const detail = renderAbTestDetail({ data: { metrics: [refunded, positive], state: 'live' } }, 1).split('\n');

        expect(detail[3]).to.match(/^ {4}2026-09-01 +(— +){4}— +-40\.00 \/ -20\.00 \/ 0\.00 +—$/);

        const rows = renderAbTestRows({ data: [{ ab_test_id: TEST_ID, items: [refunded], probability: null }] }).split('\n');

        expect(rows[1]).to.match(new RegExp(`^${TEST_ID} {2}Total +(— +){6}—$`));
        expect(rows[2]).to.match(/^ {2}Variant A +50 +-0\.20 +12 +10 +— +-40\.00 \/ -20\.00 \/ 0\.00 +—$/);
    });

    it('--csv leaves a null P2BB and p-value empty, never 0, and keeps the negative range', () => {
        const [arm, period] = csvRows(abTestDetailCsv({ data: { metrics: [refunded] } }));

        expect(arm).to.include({ average_per_1000: '-20', low_boundary: '-40', p_value: '', probability: '', upper_boundary: '0' });
        expect(period).to.include({ level: 'period', low_boundary: '-40', p_value: '', probability: '' });

        const rows = abTestRowsCsv({ data: [{ ab_test_id: TEST_ID, items: [refunded], probability: null }] });
        const [test, listArm] = csvRows(rows);

        expect(test).to.include({ level: 'test', probability: '' });
        expect(listArm).to.include({ level: 'arm', low_boundary: '-40', p_value: '', probability: '' });
    });
});
