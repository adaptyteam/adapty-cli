import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { mockFetchSteps, restoreFetch } from '../helpers/mock-fetch.js';
import { APP, BASE, MESSAGE, runCli, sent, useStreams } from '../helpers/retention-messaging.js';

import type { FetchStep } from '../helpers/mock-fetch.js';
import type { AddressInfo } from 'node:net';
import type { SinonStub } from 'sinon';

const ROOT = join(import.meta.dirname, '..', '..');
const CALCULATED_AT = '2026-12-16T12:00:00Z';
const PERIOD = ['--mode', 'production', '--date-from', '2026-11-01', '--date-to', '2026-11-30'];
const REPORT = ['retention-messaging', 'report', '--app', APP, ...PERIOD];

const groupBy = (...breakdowns: string[]): string[] => breakdowns.flatMap(name => ['--group-by', name]);

const COUNTS = { churned: 97, matured: 100, pending: 20, retained: 3, saved_users: 9, shown: 120 };
const METRICS = { ...COUNTS, retention_rate: 3, save_rate: 9, saved_revenue: 29.97 };
const METRIC_CELLS = '120,3,97,20,100,9,9,3,29.97';

const ZERO_COUNTS = { churned: 0, matured: 0, pending: 0, retained: 0, saved_users: 0, shown: 0 };
const ZEROS = { ...ZERO_COUNTS, retention_rate: null, save_rate: null, saved_revenue: 0 };

const MESSAGE_FIELDS = {
    message_id: MESSAGE,
    message_name: 'Winter',
    message_started_at: '2026-10-01T08:00:00Z',
    message_status: 'live',
    message_type: 'promo_offer',
    plan_switch_product_id: [],
    promo_offer_id: ['a', 'b'],
};

const report = (breakdowns: readonly string[], data: readonly object[]) => ({
    data,
    meta: {
        app_id: APP,
        calculated_at: CALCULATED_AT,
        date_from: '2026-11-01',
        date_to: '2026-11-30',
        group_by: breakdowns,
        message_id: null,
        mode: 'production',
    },
});

const refusal = (status: number, code: string, message: string, retryAfter?: number): FetchStep => ({
    body: { error_code: code, errors: { non_field_errors: [message] }, status_code: status },
    status,
    ...(retryAfter === undefined ? {} : { headers: { 'retry-after': String(retryAfter) } }),
});

describe('retention-messaging report', () => {
    let fetchStub: SinonStub | undefined;
    let restoreStreams: () => void;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
        restoreStreams = useStreams({ terminal: false });
    });

    afterEach(() => {
        if (fetchStub) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }

        restoreStreams();
        delete process.env.ADAPTY_TOKEN;
    });

    const runAgainst = async (steps: FetchStep[], args: readonly string[]) => {
        const stub = mockFetchSteps(steps);

        fetchStub = stub;

        return { ...await runCli(args), requests: sent(stub) };
    };

    // external: the server gets exactly the choice of the user, with the breakdowns in one comma-separated parameter
    describe('request', () => {
        const period = { date_from: '2026-11-01', date_to: '2026-11-30', mode: 'production' };

        const rows = [
            { args: [], id: 'no breakdown', query: period },
            {
                args: [...groupBy('country', 'message'), '--message-id', MESSAGE],
                id: 'two breakdowns and one message',
                query: { ...period, group_by: 'country,message', message_id: MESSAGE },
            },
        ];

        for (const { args, id, query } of rows) {
            it(id, async () => {
                const { error, requests } = await runAgainst([{ body: report([], []) }], [...REPORT, ...args]);

                expect(error).to.equal(undefined);
                expect(requests.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`GET ${BASE}/report/`]);
                expect(Object.fromEntries(requests[0]?.query ?? [])).to.deep.equal(query);
            });
        }
    });

    // external: bad input stops before any request, so it takes none of the 5 requests of the app
    describe('bad input exits 2 with no request', () => {
        const rows = [
            { args: ['--csv', '--json'], id: '--csv with --json' },
            { args: groupBy('offer'), id: 'unknown breakdown' },
            { args: ['--message-id', 'winter'], id: 'message ID that is no UUID' },
            { args: ['--date-from', '2026-12-01'], id: 'first day after the last day' },
        ];

        for (const { args, id } of rows) {
            it(id, async () => {
                process.exitCode = undefined;

                const { error, requests } = await runAgainst([{ body: report([], []) }], [...REPORT, ...args]);
                const exit = error?.oclif?.exit ?? process.exitCode;

                process.exitCode = undefined;

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(requests, 'requests').to.deep.equal([]);
            });
        }
    });

    // external: a page of something in between is never read as an empty report
    it('refuses a success that is not a report with exit 4 and no output', async () => {
        for (const body of ['<html>login</html>', { data: [] }, { data: [], meta: { app_id: APP, calculated_at: CALCULATED_AT } }]) {
            const { error, stdout } = await runAgainst([{ body }], [...REPORT, '--csv']);

            fetchStub?.restore();

            expect(error?.oclif?.exit, JSON.stringify(body)).to.equal(exitCode.api);
            expect(error?.message).to.contain('not with a retention message report');
            expect(stdout).to.equal('');
        }
    });

    // external: scripts of customers read these columns by name and by place
    describe('--csv has the agreed columns in the agreed order', () => {
        const MESSAGE_HEADER = 'message_id,message_name,message_type,message_status,message_started_at,promo_offer_id,plan_switch_product_id';
        const METRIC_HEADER = 'shown,retained,churned,pending,matured,saved_users,save_rate,retention_rate,saved_revenue,calculated_at';
        const ALL = ['country', 'message', 'date', 'product'];
        const ALL_HEADER = `app_id,date,product_id,product_name,country,${MESSAGE_HEADER},${METRIC_HEADER}`;
        const byMessage = `app_id,${MESSAGE_HEADER},${METRIC_HEADER}`;
        const messageCells = (name: string, offers: string) => `${MESSAGE},${name},promo_offer,live,2026-10-01T08:00:00Z,${offers},`;

        const rows = [
            {
                breakdowns: [],
                data: [METRICS],
                id: 'no breakdown',
                lines: [`app_id,${METRIC_HEADER}`, `${APP},${METRIC_CELLS},${CALCULATED_AT}`],
            },
            {
                breakdowns: ALL,
                data: [{ ...METRICS, ...MESSAGE_FIELDS, country: 'US', date: '2026-11-02', product_id: 'pro.annual', product_name: 'Annual' }],
                id: 'all breakdowns, given in another order',
                lines: [ALL_HEADER, `${APP},2026-11-02,pro.annual,Annual,US,${messageCells('Winter', 'a;b')},${METRIC_CELLS},${CALCULATED_AT}`],
            },
            {
                breakdowns: ['message'],
                data: [{ ...METRICS, ...MESSAGE_FIELDS }],
                id: 'by message: no date, product or country column, two offers joined with ;',
                lines: [byMessage, `${APP},${messageCells('Winter', 'a;b')},${METRIC_CELLS},${CALCULATED_AT}`],
            },
            {
                breakdowns: ['message'],
                data: [{ ...METRICS, ...MESSAGE_FIELDS, message_name: 'Stay, "please"', promo_offer_id: [] }],
                id: 'no offer is an empty cell, a name with a comma and a quote is one quoted cell',
                lines: [byMessage, `${APP},${messageCells('"Stay, ""please"""', '')},${METRIC_CELLS},${CALCULATED_AT}`],
            },
            {
                breakdowns: ['country'],
                data: [
                    { ...METRICS, country: 'DE', retention_rate: 0, save_rate: null, saved_revenue: 0.333_333 },
                    { ...METRICS, country: 'Unknown' },
                ],
                id: 'a rate of null is an empty cell, a rate of 0 is 0, revenue is not rounded',
                lines: [
                    `app_id,country,${METRIC_HEADER}`,
                    `${APP},DE,120,3,97,20,100,9,,0,0.333333,${CALCULATED_AT}`,
                    `${APP},Unknown,${METRIC_CELLS},${CALCULATED_AT}`,
                ],
            },
            {
                breakdowns: ALL,
                data: [{
                    ...ZEROS,
                    ...MESSAGE_FIELDS,
                    country: null,
                    date: null,
                    message_started_at: null,
                    product_id: null,
                    product_name: null,
                }],
                id: 'a row of zeros has empty product, country and date cells',
                lines: [ALL_HEADER, `${APP},,,,,${MESSAGE},Winter,promo_offer,live,,a;b,,0,0,0,0,0,0,,,0,${CALCULATED_AT}`],
            },
            { breakdowns: ['message'], data: [], id: 'no rows: only the header', lines: [byMessage] },
        ];

        for (const { breakdowns, data, id, lines } of rows) {
            it(id, async () => {
                const { error, stdout } = await runAgainst([{ body: report(breakdowns, data) }], [...REPORT, ...groupBy(...breakdowns), '--csv']);

                expect(error).to.equal(undefined);
                expect(stdout).to.equal(`${lines.join('\n')}\n`);
            });
        }
    });

    // external: what a person reads with no output flag; an unknown value never reads as 0
    describe('with no output flag it prints a table', () => {
        const HEADING = 'Retention message report, production, 2026-11-01 – 2026-11-30 (UTC), calculated at 2026-12-16T12:00:00Z';
        const product = { product_id: 'pro.annual', product_name: 'Annual' };

        const rows = [
            {
                breakdowns: ['product'],
                data: [{ ...METRICS, ...product }, { ...METRICS, product_id: 'pro.old', product_name: null, retention_rate: null, shown: 7 }],
                id: 'by product: one line for each row, a dash for an unknown value',
                lines: [
                    HEADING,
                    '',
                    'Product ID  Product  Shown  Retained  Churned  Pending  Matured  Saved users  Save rate %  Retention rate %  Saved revenue, USD',
                    'pro.annual   Annual    120         3       97       20      100            9         9.00              3.00               29.97',
                    'pro.old           —      7         3       97       20      100            9         9.00                 —               29.97',
                ],
            },
            {
                breakdowns: ['message'],
                data: [{ ...ZEROS, ...MESSAGE_FIELDS }],
                id: 'by message: the line under the table names the fields that it leaves out',
                lines: [
                    HEADING,
                    '',
                    `Message ID                            Message         Type  Status  Shown  Retained  Churned  Pending  Matured  Saved users  Save rate %  Retention rate %  Saved revenue, USD`,
                    `${MESSAGE}   Winter  promo_offer    live      0         0        0        0        0            0            —                 —                0.00`,
                    '',
                    '--json and --csv give every field: the start date, the promo offers and the plan-switch products of each message.',
                ],
            },
            { breakdowns: ['date'], data: [], id: 'no rows', lines: [HEADING, '', 'No data for this period.'] },
        ];

        for (const { breakdowns, data, id, lines } of rows) {
            it(id, async () => {
                const args = [...REPORT, ...groupBy(...breakdowns)];
                const { error, stdout } = await runAgainst([{ body: report(breakdowns, data) }], args);

                expect(error).to.equal(undefined);
                expect(stdout).to.equal(`${lines.join('\n')}\n`);
            });
        }
    });

    // external: the limits are shared by all clients of an app, so the CLI repeats only what a wait can fix
    describe('tries again after a busy refusal and not after a stopped report', () => {
        const BUSY = 'Another retention message report is running. Try again in 2 seconds.';
        const TOO_LONG = 'The report took longer than 7 seconds and was stopped. No data was returned. Use a shorter period or fewer breakdowns in group_by.';
        const TOO_LARGE = 'The report needs too much memory and was stopped. No data was returned. Use a shorter period or fewer breakdowns in group_by.';

        // A wait of 0: the command has a real clock. test/sdk/adapty/retention-messaging.test.ts checks the waits
        const busy = refusal(429, 'retention_report_busy', BUSY, 0);
        const done: FetchStep = { body: report([], [METRICS]) };

        type Row = { failure?: string; id: string; requests: number; steps: FetchStep[] };

        const rows: Row[] = [
            { id: 'busy, then the report', requests: 2, steps: [busy, done] },
            { failure: BUSY, id: 'busy 3 times', requests: 3, steps: [busy, busy, busy, done] },
            { id: 'over the request limit, then the report', requests: 2, steps: [refusal(429, 'throttled', 'Wait.', 0), done] },
            { failure: TOO_LONG, id: 'stopped after 7 seconds', requests: 1, steps: [refusal(504, 'retention_report_timeout', TOO_LONG), done] },
            { failure: TOO_LARGE, id: 'too much memory', requests: 1, steps: [refusal(422, 'retention_report_too_large', TOO_LARGE), done] },
        ];

        for (const { failure, id, requests: expected, steps } of rows) {
            it(id, async () => {
                const { error, requests, stdout } = await runAgainst(steps, [...REPORT, '--csv']);

                expect(requests.length, 'requests').to.equal(expected);
                expect(error?.oclif?.exit, 'exit').to.equal(failure === undefined ? undefined : exitCode.api);
                expect(error?.message, 'message').to.equal(failure);
                expect(stdout.split('\n').length, 'lines on stdout').to.equal(failure === undefined ? 3 : 1);
            });
        }
    });

    // external: a script with no terminal gets every row of a report that is larger than a pipe holds at once
    describe('a report of 12,000 rows through a pipe', () => {
        const COUNTRIES = ['DE', 'ES', 'FR', 'GB', 'US'];
        const IDS = Array.from({ length: 80 }, (_, index) => `660e8400-e29b-41d4-a716-${String(index).padStart(12, '0')}`);

        const COUNTED = ['shown', 'retained', 'churned', 'pending', 'matured', 'saved_users', 'saved_revenue'] as const;

        const data = Array.from({ length: 30 }, (_, day) => `2026-11-${String(day + 1).padStart(2, '0')}`).flatMap((date, day) =>
            IDS.flatMap((id, message) => COUNTRIES.map((country, index) => ({
                ...MESSAGE_FIELDS,
                ...METRICS,
                country,
                date,
                message_id: id,
                message_name: `Message ${message}`,
                retained: (day + message + index) % 5,
                saved_revenue: (day * 400 + message * 5 + index) / 7,
            }))));

        const body = report(['message', 'date', 'country'], data);

        const runPiped = async (output: string) => {
            const server = createServer((_request, response) => {
                response.setHeader('content-type', 'application/json');
                response.end(JSON.stringify(body));
            });

            server.listen(0, 'localhost');
            await once(server, 'listening');

            const { NODE_ENV: _, ...env } = process.env;

            const child = spawn(process.execPath, [
                join(ROOT, 'bin', 'run.js'), ...REPORT, ...groupBy('message', 'date', 'country'), output,
            ], {
                env: { ...env, ADAPTY_API_URL: `http://localhost:${(server.address() as AddressInfo).port}`, ADAPTY_TOKEN: 'piped-token' },
                stdio: ['ignore', 'pipe', 'pipe'],
            });

            try {
                const [stdout, stderr] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'close')]);

                return { status: child.exitCode, stderr, stdout };
            } finally {
                server.close();
            }
        };

        it('--json gives the answer of the server', async () => {
            const { status, stderr, stdout } = await runPiped('--json');

            expect(status, stderr).to.equal(0);
            expect(data.length).to.equal(12_000);
            expect(JSON.parse(stdout)).to.deep.equal(body);
        });

        it('--csv gives each row with its values, in the same order', async () => {
            const { status, stderr, stdout } = await runPiped('--csv');

            expect(status, stderr).to.equal(0);

            const [header, ...lines] = stdout.trimEnd().split('\n');
            const columns = header?.split(',') ?? [];

            const rows = lines.map((line): Record<string, string> =>
                Object.fromEntries(line.split(',').map((cell, index) => [columns[index] ?? '', cell])));

            expect(rows.length).to.equal(12_000);

            // Every total, rate of a message and first or last day with shows is made from these columns
            const read = rows.map(row =>
                [row.date, row.message_id, row.country, ...COUNTED.map(name => Number(row[name]))]);

            const source = data.map(row => [row.date, row.message_id, row.country, ...COUNTED.map(name => row[name])]);

            expect(read).to.deep.equal(source);

            expect(rows.at(-1)?.calculated_at).to.equal(CALCULATED_AT);
        });
    });
});
