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

    describe('the reason of a null P2BB and p-value', () => {
        /** One arm above its viewers: the server names it, the other arm and the p-value, each with its own code. */
        const reasoned: AbTestMetricsTotal = {
            data: {
                ...TOTAL.data,
                metrics: [
                    { ...refunded, p_value_reason: 'not_compared', probability_reason: 'payers_exceed_viewers' },
                    { ...positive, p_value_reason: 'not_compared', probability_reason: 'other_arm_payers_exceed_viewers' },
                ],
            },
        };

        it('marks the dash and explains each mark once under the table, before the note on the range', () => {
            const lines = renderAbTestTotal(reasoned).split('\n');

            expect(lines[2]).to.match(/^ {2}Variant A +50 +-0\.20 +12 +10 +— \[1\] +-40\.00 \/ -20\.00 \/ 0\.00 +— \[2\]$/);
            expect(lines[3]).to.match(/^ {2}Variant B +50 +5\.00 +3 +10 +— \[3\] +0\.00 \/ 500\.00 \/ 1000\.00 +— \[2\]$/);

            expect(lines.slice(4, 7)).to.deep.equal([
                '[1] P2BB not computed: this arm has more payers than viewers, so no arm is compared (payers_exceed_viewers)',
                '[2] p-value not computed: the arms are not compared (see the P2BB) (not_compared)',
                '[3] P2BB not computed: another arm has more payers than viewers, so no arm is compared (other_arm_payers_exceed_viewers)',
            ]);

            expect(lines.at(-1)).to.contain('2 × mean / mean / 0 for a negative mean');
        });

        it('an arm without viewers is left out: its dash and 0 / 0 / 0 range beside the arms that are compared', () => {
            // Three arms, as the server needs two compared arms beside it: no arm has a p-value
            const pair = { p_value: null, p_value_reason: 'more_than_two_arms' };

            const unseen: AbMetricsNode = {
                ...pair, average_per_1000: 0, low_boundary: 0, probability: null,
                probability_reason: 'arm_without_views', purchases: 0, revenue: 0, title: 'Variant C', unique_paid_subscribers: 0,
                upper_boundary: 0, views: 0, weight: 20,
            };

            const lines = renderAbTestTotal({
                data: {
                    ...TOTAL.data,
                    metrics: [{ ...positive, ...pair, probability: 70 }, { ...positive, ...pair, probability: 30, title: 'Variant D' }, unseen],
                },
            }).split('\n');

            expect(lines[2]).to.match(/^ {2}Variant B +50 .* +70\.00 +0\.00 \/ 500\.00 \/ 1000\.00 +— \[1\]$/);
            expect(lines[3]).to.match(/^ {2}Variant D +50 .* +30\.00 .* +— \[1\]$/);
            expect(lines[4]).to.match(/^ {2}Variant C +20 +0\.00 +0 +0 +— \[2\] +0\.00 \/ 0\.00 \/ 0\.00 +— \[1\]$/);

            expect(lines.filter(line => line.startsWith('['))).to.deep.equal([
                '[1] p-value not computed: three or more arms and no control arm (more_than_two_arms)',
                '[2] P2BB not computed: this arm has no viewers, so it is left out; the other arms are compared among themselves (arm_without_views)',
            ]);
        });

        it('the same code on the periods and on the arms of every test keeps one mark', () => {
            const lone: AbMetricsNode = {
                ...positive,
                probability_reason: 'one_viewed_arm',
                values: [{ ...positive, period: '2026-09-01T00:00:00Z', probability_reason: 'one_viewed_arm' }],
            };

            const detail = renderAbTestDetail({ data: { metrics: [lone], state: 'live' } }, 1).split('\n');

            expect(detail[2]).to.match(/ +— \[1\] +0\.00 \/ 500\.00 \/ 1000\.00 +—$/);
            expect(detail[3]).to.match(/^ {4}2026-09-01 .* +— \[1\] +0\.00 \/ 500\.00 \/ 1000\.00 +—$/);

            expect(detail.filter(line => line.startsWith('['))).to.deep.equal([
                '[1] P2BB not computed: only one arm has viewers: there is nothing to compare it with (one_viewed_arm)',
            ]);

            const rows = renderAbTestRows({
                data: [
                    { ab_test_id: TEST_ID, items: [{ ...positive, probability_reason: 'no_views' }], probability: null },
                    { ab_test_id: TEST_ID, items: [{ ...refunded, probability_reason: 'no_views' }], probability: null },
                ],
            }).split('\n');

            expect(rows[1]).to.match(new RegExp(`^${TEST_ID} {2}Total +(— +){6}—$`));
            expect(rows.filter(line => line.includes(' — [1] '))).to.have.length(2);
            expect(rows.filter(line => line.startsWith('['))).to.deep.equal(['[1] P2BB not computed: no arm has viewers (no_views)']);
        });

        it('a code this version does not know reads as not computed; a value that is not a code is never printed', () => {
            const lines = renderAbTestTotal({
                data: {
                    ...TOTAL.data,
                    metrics: [
                        { ...refunded, p_value_reason: '\u001B[31mred', probability_reason: 'brand_new_reason' },
                        { ...positive, probability_reason: 'constructor' },
                        { ...positive, probability_reason: 'X bad' },
                        { ...positive, probability_reason: 'Y_bad' },
                    ],
                },
            }).split('\n');

            expect(lines[2]).to.match(/— \[1\] .* — \[2\]$/);

            expect(lines.filter(line => line.startsWith('['))).to.deep.equal([
                '[1] P2BB not computed (brand_new_reason)',
                '[2] p-value not computed',
                '[3] P2BB not computed (constructor)',
                '[4] P2BB not computed',
            ]);

            expect(lines.slice(4, 6).every(line => line.includes('— [4]'))).to.equal(true);

            expect(lines.join('\n')).to.not.contain('\u001B');
        });

        it('no mark without a code, or with a value that is there', () => {
            const lines = renderAbTestTotal({
                data: {
                    ...TOTAL.data,
                    metrics: [
                        { ...refunded, p_value_reason: null, probability_reason: null },
                        { ...positive, p_value: 0.5, p_value_reason: 'not_compared', probability: 40, probability_reason: 'no_views' },
                    ],
                },
            }).split('\n');

            expect(lines[2]).to.match(/ +— +-40\.00 \/ -20\.00 \/ 0\.00 +—$/);
            expect(lines[3]).to.match(/ +40\.00 +0\.00 \/ 500\.00 \/ 1000\.00 +0\.500$/);
            expect(lines.some(line => line.startsWith('['))).to.equal(false);
        });

        it('--csv has the codes in the last two columns, empty where the server sends none', () => {
            const csv = abTestDetailCsv({ data: { metrics: reasoned.data.metrics } });
            const [header = ''] = csv.split('\n');
            const [arm, period, other] = csvRows(csv);

            expect(header.split(',').slice(-3)).to.deep.equal(['p_value', 'probability_reason', 'p_value_reason']);
            expect(arm).to.include({ p_value: '', p_value_reason: 'not_compared', probability: '' });
            expect(arm).to.include({ probability_reason: 'payers_exceed_viewers' });
            expect(period).to.include({ level: 'period', p_value_reason: '', probability_reason: '' });
            expect(other).to.include({ probability_reason: 'other_arm_payers_exceed_viewers' });

            const firstArm = reasoned.data.metrics[0] ?? {};
            const [, listArm] = csvRows(abTestRowsCsv({ data: [{ ab_test_id: TEST_ID, items: [firstArm] }] }));

            expect(listArm).to.include({ level: 'arm', p_value_reason: 'not_compared', probability_reason: 'payers_exceed_viewers' });
        });
    });
});
