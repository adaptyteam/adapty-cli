import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { resolveFeedWindow } from '../../src/lib/asa-flags.js';
import {
    ASA_API_BASE,
    assertFetch,
    mockFetch,
    mockFetchFailure,
    mockFetchSteps,
    requestOf,
    restoreFetch,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

import type * as sinon from 'sinon';

const NOW = new Date('2026-09-10T12:30:45.123Z');
const NO_CONTENT = { body: undefined, status: 204 };

const DECISION = {
    bid_from: '1.00',
    bid_to: '1.20',
    keyword_id: TEST_RESOURCE_ID,
    kind: 'bid',
    occurred_at: '2026-09-09T08:00:00Z',
    severity: 'action',
    status_from: null,
    status_to: 'working',
    text: { client_visible: true, decision: 'Raise the bid to 1.20', saw: 'Few taps', title: 'Bid raised', why: 'Below target' },
};

const KEYWORD = {
    country: 'US',
    internal_id: TEST_RESOURCE_ID,
    last_decision: DECISION,
    status: 'working',
    text: 'running shoes',
};

const PAGE = { data: [KEYWORD], meta: { pagination: { count: 1, page: 1, pages: 1 } } };

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const sentBody = (stub: sinon.SinonStub, callIndex: number): Record<string, unknown> =>
    JSON.parse(requestOf(stub, callIndex).body ?? '{}') as Record<string, unknown>;

const queryOf = (stub: sinon.SinonStub, callIndex: number): URLSearchParams =>
    new URLSearchParams(requestOf(stub, callIndex).url.split('?')[1] ?? '');

describe('asa keyword-autopilot', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    describe('list', () => {
        it('sends page, page_size and repeated filters, and shows the last decision as one value', async () => {
            fetchStub = mockFetch([PAGE]);

            const { stdout } = await runCommand(
                'asa keyword-autopilot list --status paused --status working --paused-code no_volume --no-enabled --page 2 --page-size 200',
            );

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/keyword-autopilot/keywords/',
                query: { enabled: 'false', page: '2', page_size: '200', paused_code: 'no_volume' },
                stub: fetchStub,
            });

            expect(queryOf(fetchStub, 0).getAll('status')).to.deep.equal(['paused', 'working']);
            expect(stdout).to.contain('Last Decision: Bid raised (2026-09-09T08:00:00Z)');
            expect(stdout).to.contain('Page 1 of 1 (1 total)');
        });

        it('omits enabled when neither flag is given and returns the answer unchanged for --json', async () => {
            fetchStub = mockFetch([PAGE]);

            const { stdout } = await runCommand('asa keyword-autopilot list --json');

            expect(queryOf(fetchStub, 0).has('enabled')).to.equal(false);
            expect(JSON.parse(stdout)).to.deep.equal(PAGE);
        });

        it('tells when the page is empty, by filter and by page, and keeps --json unchanged', async () => {
            const empty = { data: [], meta: { pagination: { count: 0, page: 1, pages: 0 } } };

            fetchStub = mockFetch([empty]);
            const plain = await runCommand('asa keyword-autopilot list');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([empty]);
            const filtered = await runCommand('asa keyword-autopilot list --status paused');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([empty]);
            const later = await runCommand('asa keyword-autopilot list --page 2');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([empty]);
            const json = await runCommand('asa keyword-autopilot list --json');

            expect(plain.stdout).to.contain('No keywords are on the keyword autopilot yet.');
            expect(filtered.stdout).to.contain('No keywords match these filters.');
            expect(later.stdout).to.contain('No more rows.');
            expect(JSON.parse(json.stdout)).to.deep.equal(empty);
        });

        it('refuses --page-size 201, an unknown status and an unknown paused code before the network', async () => {
            fetchStub = mockFetch([PAGE]);

            const size = await runCommand('asa keyword-autopilot list --page-size 201');
            const status = await runCommand('asa keyword-autopilot list --status sleeping');
            const code = await runCommand('asa keyword-autopilot list --paused-code nope');

            expect(size.error?.oclif?.exit).to.equal(2);
            expect(status.error?.oclif?.exit).to.equal(2);
            expect(code.error?.oclif?.exit).to.equal(2);
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('get', () => {
        it('reads the card and prints the epoch and the recent decisions as short lines', async () => {
            const card = {
                attempt_no: 1,
                current_epoch: { bid: '1.20', started_on: '2026-09-01' },
                keyword: KEYWORD,
                recent_decisions: [DECISION],
            };

            fetchStub = mockFetch([card]);

            const { stdout } = await runCommand(`asa keyword-autopilot get ${TEST_RESOURCE_ID}`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: `/keyword-autopilot/keywords/${TEST_RESOURCE_ID}/`,
                stub: fetchStub,
            });

            expect(stdout).to.contain('Current epoch:');
            expect(stdout).to.contain('Bid: 1.20');
            expect(stdout).to.contain('2026-09-09T08:00:00Z  Bid raised: Raise the bid to 1.20');
        });

        it('refuses a malformed keyword ID', async () => {
            fetchStub = mockFetch([{}]);

            const { error } = await runCommand('asa keyword-autopilot get not-a-uuid');

            expect(error?.oclif?.exit).to.equal(2);
            expect(error?.message).to.contain('Invalid keyword ID');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('enroll', () => {
        const ENROLLED = { internal_id: TEST_RESOURCE_ID, status: 'ramp', target_cpp: '12.50' };

        it('posts the amounts as typed, the country upper-cased and a generated Idempotency-Key', async () => {
            fetchStub = mockFetch([ENROLLED]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 12.50 --cap 3.0 --country us --aggressiveness 1.5`,
            );

            assertFetch({
                base: ASA_API_BASE,
                body: {
                    aggressiveness: '1.5',
                    cap: '3.0',
                    country: 'US',
                    target_cpp: '12.50',
                    targeting_keyword_internal_id: TEST_RESOURCE_ID,
                },
                callIndex: 0,
                method: 'POST',
                path: '/keyword-autopilot/keywords/',
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 0).headers.get('Idempotency-Key')).to.match(/^[\da-f-]{36}$/);
            expect(stdout).to.contain('Keyword enrolled.');
        });

        it('sends the stated conversions with the cap and prints the economics source', async () => {
            fetchStub = mockFetch([{ ...ENROLLED, economics_source: 'client' }]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5 --cap 3 --cr2-prior 0.35 --cr3-country 0.4`,
            );

            expect(sentBody(fetchStub, 0)).to.include({ cap: '3', cr2_prior: '0.35', cr3_country: '0.4' });
            expect(stdout).to.contain('Economics Source: client');
        });

        it('refuses the conversions without the cap, one without the other and a share above 1 before the network', async () => {
            fetchStub = mockFetch([ENROLLED]);

            const base = `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5`;
            const noCap = await runCommand(`${base} --cr2-prior 0.35 --cr3-country 0.4`);
            const lone = await runCommand(`${base} --cap 3 --cr2-prior 0.35`);
            const big = await runCommand(`${base} --cap 3 --cr2-prior 1.5 --cr3-country 0.4`);

            expect(noCap.error?.oclif?.exit).to.equal(2);
            expect(lone.error?.oclif?.exit).to.equal(2);
            expect(big.error?.message).to.contain('at most 1');
            expect(fetchStub.called).to.equal(false);
        });

        it('returns the API answer unchanged for --json --yes', async () => {
            fetchStub = mockFetch([ENROLLED]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot enroll --json --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5`,
            );

            expect(JSON.parse(stdout)).to.deep.equal(ENROLLED);
        });

        it('sends only the required fields when the optional ones are absent', async () => {
            fetchStub = mockFetch([ENROLLED]);

            await runCommand(
                `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5 --idempotency-key k-1`,
            );

            expect(sentBody(fetchStub, 0)).to.deep.equal({
                target_cpp: '5',
                targeting_keyword_internal_id: TEST_RESOURCE_ID,
            });

            expect(requestOf(fetchStub, 0).headers.get('Idempotency-Key')).to.equal('k-1');
        });

        it('says so on a replay and does not claim a fresh enrollment', async () => {
            fetchStub = mockFetchSteps([{ body: ENROLLED, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5`,
            );

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.not.contain('Keyword enrolled.');
        });

        it('refuses a bad UUID, a zero or malformed amount and a bad country before the network', async () => {
            fetchStub = mockFetch([ENROLLED]);
            const base = `asa keyword-autopilot enroll --yes --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5`;

            const uuid = await runCommand('asa keyword-autopilot enroll --yes --targeting-keyword nope --target-cpp 5');
            const zero = await runCommand(base.replace('--target-cpp 5', '--target-cpp 0.00'));
            const text = await runCommand(base.replace('--target-cpp 5', '--target-cpp abc'));
            const cap = await runCommand(`${base} --cap=-1`);
            const country = await runCommand(`${base} --country USA`);

            expect(uuid.error?.oclif?.exit).to.equal(2);
            expect(zero.error?.message).to.contain('positive');
            expect(text.error?.message).to.contain('plain numbers');
            expect(cap.error?.message).to.contain('plain numbers');
            expect(country.error?.message).to.contain('two-letter');
            expect(fetchStub.called).to.equal(false);
        });

        it('refuses to write without --yes under --json', async () => {
            fetchStub = mockFetch([ENROLLED]);

            const { stderr } = await runCommand(
                `asa keyword-autopilot enroll --json --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 5`,
            );

            expect(unwrap(stderr)).to.contain('--yes');
            expect(stderr).to.contain('POST /keyword-autopilot/keywords/');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('eligibility', () => {
        const OTHER_ID = '22222222-2222-4222-8222-222222222222';

        const ELIGIBILITY = {
            items: [
                { default_cap: '3.10', eligible: true, reason: null, targeting_keyword_internal_id: TEST_RESOURCE_ID },
                { default_cap: null, eligible: false, reason: 'country_required', targeting_keyword_internal_id: OTHER_ID },
            ],
        };

        it('posts one item per keyword with the shared target and country, without a confirmation', async () => {
            fetchStub = mockFetch([ELIGIBILITY]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot eligibility --targeting-keyword ${TEST_RESOURCE_ID} --targeting-keyword ${OTHER_ID} --target-cpp 12.50 --country us`,
            );

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'POST',
                path: '/keyword-autopilot/keywords/eligibility/',
                stub: fetchStub,
            });

            expect(sentBody(fetchStub, 0)).to.deep.equal({
                items: [
                    { country: 'US', target_cpp: '12.50', targeting_keyword_internal_id: TEST_RESOURCE_ID },
                    { country: 'US', target_cpp: '12.50', targeting_keyword_internal_id: OTHER_ID },
                ],
            });

            expect(stdout).to.contain(`${TEST_RESOURCE_ID}: eligible; default cap 3.10`);
            expect(stdout).to.contain(`${OTHER_ID}: not eligible (country_required)`);
        });

        it('prints the suggested start bid, the company limit and the new refusal reasons', async () => {
            const refusal = '33333333-3333-4333-8333-333333333333';

            fetchStub = mockFetch([{
                items: [
                    {
                        company_connected: null,
                        company_limit: null,
                        default_cap: '10.00',
                        eligible: true,
                        reason: null,
                        suggested_start_bid: '5.50',
                        targeting_keyword_internal_id: TEST_RESOURCE_ID,
                    },
                    {
                        company_connected: 1000,
                        company_limit: 1000,
                        default_cap: null,
                        eligible: false,
                        reason: 'company_limit_reached',
                        suggested_start_bid: null,
                        targeting_keyword_internal_id: OTHER_ID,
                    },
                    {
                        company_connected: null,
                        company_limit: null,
                        default_cap: null,
                        eligible: false,
                        reason: 'multi_country',
                        suggested_start_bid: null,
                        targeting_keyword_internal_id: refusal,
                    },
                ],
            }]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot eligibility --targeting-keyword ${TEST_RESOURCE_ID} --targeting-keyword ${OTHER_ID} --targeting-keyword ${refusal} --target-cpp 10`,
            );

            expect(stdout).to.contain(`${TEST_RESOURCE_ID}: eligible; default cap 10.00; suggested start bid 5.50`);
            expect(stdout).to.contain(`${OTHER_ID}: not eligible (company_limit_reached); company limit 1000, 1000 keywords connected`);
            expect(stdout).to.contain(`${refusal}: not eligible (multi_country)`);
        });

        it('prints the economics source of an eligible keyword', async () => {
            fetchStub = mockFetch([{
                items: [{
                    company_connected: null,
                    company_limit: null,
                    default_cap: '4.00',
                    economics_source: 'app_average',
                    eligible: true,
                    reason: null,
                    suggested_start_bid: null,
                    targeting_keyword_internal_id: TEST_RESOURCE_ID,
                }],
            }]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot eligibility --targeting-keyword ${TEST_RESOURCE_ID} --target-cpp 10`,
            );

            expect(stdout).to.contain(`${TEST_RESOURCE_ID}: eligible; economics source app_average; default cap 4.00`);
        });

        it('sends only the ids when the optional flags are absent and keeps --json unchanged', async () => {
            fetchStub = mockFetch([ELIGIBILITY]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot eligibility --json --targeting-keyword ${TEST_RESOURCE_ID}`,
            );

            expect(sentBody(fetchStub, 0)).to.deep.equal({
                items: [{ targeting_keyword_internal_id: TEST_RESOURCE_ID }],
            });

            expect(JSON.parse(stdout)).to.deep.equal(ELIGIBILITY);
        });

        it('refuses no keyword, a bad UUID, over 200 keywords and a bad country before the network', async () => {
            fetchStub = mockFetch([ELIGIBILITY]);
            const many = Array.from({ length: 201 }, () => `--targeting-keyword ${TEST_RESOURCE_ID}`).join(' ');

            const none = await runCommand('asa keyword-autopilot eligibility');
            const uuid = await runCommand('asa keyword-autopilot eligibility --targeting-keyword nope');
            const tooMany = await runCommand(`asa keyword-autopilot eligibility ${many}`);

            const country = await runCommand(
                `asa keyword-autopilot eligibility --targeting-keyword ${TEST_RESOURCE_ID} --country USA`,
            );

            expect(none.error?.oclif?.exit).to.equal(2);
            expect(uuid.error?.oclif?.exit).to.equal(2);
            expect(tooMany.error?.oclif?.exit).to.equal(2);
            expect(tooMany.error?.message).to.contain('1 to 200');
            expect(country.error?.message).to.contain('two-letter');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('unenroll', () => {
        it('posts without a body, accepts the 204 and prints one line', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const { stdout } = await runCommand(`asa keyword-autopilot unenroll --yes ${TEST_RESOURCE_ID} --idempotency-key k-2`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-2' },
                method: 'POST',
                path: `/keyword-autopilot/keywords/${TEST_RESOURCE_ID}/unenroll/`,
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 0).body).to.equal(undefined);
            expect(stdout.trim()).to.equal('Keyword unenrolled.');
        });

        it('returns an acknowledgement for --json and notes a replayed 204', async () => {
            fetchStub = mockFetchSteps([{ ...NO_CONTENT, headers: { 'Idempotency-Replayed': 'true' } }]);

            const human = await runCommand(`asa keyword-autopilot unenroll --yes ${TEST_RESOURCE_ID}`);

            expect(human.stdout).to.contain('Already applied earlier');
            expect(human.stdout).to.contain('Keyword unenrolled.');

            restoreFetch(fetchStub);
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const json = await runCommand(`asa keyword-autopilot unenroll --yes --json ${TEST_RESOURCE_ID}`);

            expect(JSON.parse(json.stdout)).to.deep.equal({ keyword_id: TEST_RESOURCE_ID, unenrolled: true });
        });

        it('refuses a malformed ID and a write without --yes under --json', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const bad = await runCommand('asa keyword-autopilot unenroll --yes not-a-uuid');
            const unconfirmed = await runCommand(`asa keyword-autopilot unenroll --json ${TEST_RESOURCE_ID}`);

            expect(bad.error?.oclif?.exit).to.equal(2);
            expect(unwrap(unconfirmed.stderr)).to.contain('--yes');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('decisions', () => {
        const FEED = { has_more: true, items: [DECISION], limit: 100, offset: 0 };

        it('sends the window, filters, limit and offset, and prints the blocks and the next offset', async () => {
            fetchStub = mockFetch([FEED]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot decisions --date-from 2026-09-01 --date-to 2026-09-07 --severity alert --severity action --keyword ${TEST_RESOURCE_ID} --limit 100 --offset 200`,
            );

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/keyword-autopilot/decisions/',
                query: {
                    date_from: '2026-09-01T00:00:00Z',
                    date_to: '2026-09-08T00:00:00Z',
                    keyword_id: TEST_RESOURCE_ID,
                    limit: '100',
                    offset: '200',
                },
                stub: fetchStub,
            });

            expect(queryOf(fetchStub, 0).getAll('severity')).to.deep.equal(['alert', 'action']);
            expect(stdout).to.contain('Title: Bid raised');
            expect(stdout).to.contain('Saw: Few taps');
            expect(stdout).to.contain('Bid: 1.00 -> 1.20');
            expect(stdout).to.contain('Status: - -> working');
            expect(stdout).to.contain('--offset 100');
        });

        it('pins the default end in the next-page hint and keeps a given --date-to out of it', async () => {
            fetchStub = mockFetch([FEED]);

            const open = await runCommand('asa keyword-autopilot decisions');

            expect(open.stdout).to.contain(`use --date-to ${queryOf(fetchStub, 0).get('date_to')} --offset 100 for the next page`);

            const pinned = await runCommand('asa keyword-autopilot decisions --date-to 2026-09-07');

            expect(pinned.stdout).to.contain('More decisions follow: use --offset 100 for the next page.');
        });

        it('does not suggest an offset past 10000', async () => {
            fetchStub = mockFetch([{ ...FEED, offset: 9950 }]);

            const { stdout } = await runCommand('asa keyword-autopilot decisions --date-to 2026-09-07 --offset 9950');

            expect(stdout).to.contain('--offset cannot go past 10000: narrow the window with --date-from / --date-to.');
            expect(stdout).to.not.contain('use --offset');
        });

        it('defaults to the last 7 days and returns the answer unchanged for --json', async () => {
            fetchStub = mockFetch([{ ...FEED, has_more: false }]);

            const { stdout } = await runCommand('asa keyword-autopilot decisions --json');
            const query = queryOf(fetchStub, 0);

            expect(Date.parse(query.get('date_to') ?? '') - Date.parse(query.get('date_from') ?? '')).to.equal(7 * 86_400_000);
            expect(query.get('limit')).to.equal('100');
            expect(query.get('offset')).to.equal('0');
            expect(JSON.parse(stdout)).to.deep.equal({ ...FEED, has_more: false });
        });

        it('tells when the feed is empty and says no more rows past the first page', async () => {
            const empty = { ...FEED, has_more: false, items: [] };

            fetchStub = mockFetch([empty]);
            const first = await runCommand('asa keyword-autopilot decisions');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([{ ...empty, offset: 100 }]);
            const later = await runCommand('asa keyword-autopilot decisions --offset 100');

            expect(first.stdout).to.contain('No actions or alerts in this window. Routine checks are not listed.');
            expect(later.stdout).to.contain('No more rows.');
            expect(later.stdout).to.not.contain('No actions or alerts');
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([FEED]);

            const cases = [
                'asa keyword-autopilot decisions --date-from yesterday',
                'asa keyword-autopilot decisions --date-to 2026-09-01T10:00:00',
                'asa keyword-autopilot decisions --date-from 2026-09-07 --date-to 2026-09-01',
                'asa keyword-autopilot decisions --keyword nope',
                'asa keyword-autopilot decisions --severity info',
                'asa keyword-autopilot decisions --limit 501',
                'asa keyword-autopilot decisions --offset 10001',
            ];

            for (const command of cases) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('feed window', () => {
        it('takes the start of the day for a date in --date-from and the next day start for --date-to', () => {
            expect(resolveFeedWindow({ 'date-from': '2026-09-01', 'date-to': '2026-09-01' }, NOW)).to.deep.equal({
                date_from: '2026-09-01T00:00:00Z',
                date_to: '2026-09-02T00:00:00Z',
            });
        });

        it('sends a full datetime as given, with its offset', () => {
            expect(
                resolveFeedWindow({ 'date-from': '2026-09-01T10:00:00+02:00', 'date-to': '2026-09-02T10:00:00Z' }, NOW),
            ).to.deep.equal({ date_from: '2026-09-01T10:00:00+02:00', date_to: '2026-09-02T10:00:00Z' });
        });

        it('keeps the same start when the resolved end is passed back later', () => {
            const first = resolveFeedWindow({}, NOW);
            const second = resolveFeedWindow({ 'date-to': first.date_to }, new Date(NOW.getTime() + 3_600_000));

            expect(second).to.deep.equal(first);
        });

        it('defaults to now and 7 days before the end', () => {
            expect(resolveFeedWindow({}, NOW)).to.deep.equal({
                date_from: '2026-09-03T12:30:45Z',
                date_to: '2026-09-10T12:30:45Z',
            });

            expect(resolveFeedWindow({ 'date-to': '2026-09-10' }, NOW).date_from).to.equal('2026-09-04T00:00:00Z');
        });

        it('rejects an empty or reversed window and unparseable bounds', () => {
            expect(() => resolveFeedWindow({ 'date-from': '2026-09-02T00:00:00Z', 'date-to': '2026-09-02T00:00:00Z' }, NOW)).to.throw('earlier');
            expect(() => resolveFeedWindow({ 'date-from': '2026-09-11' }, NOW)).to.throw('earlier');

            expect(() => resolveFeedWindow({ 'date-from': '2026-09-11' }, NOW)).to.throw('which defaults to now');

            expect(() => resolveFeedWindow({ 'date-from': '2026-09-11', 'date-to': '2026-09-01' }, NOW)).to.throw(
                /^--date-from must be earlier than --date-to\.$/,
            );

            for (const input of ['2026-13-01', '2026-02-31', '2026-09-01T10:00', '2026-09-01 10:00:00Z', 'now']) {
                expect(() => resolveFeedWindow({ 'date-to': input }, NOW), input).to.throw('Invalid window bound');
            }
        });
    });

    describe('report', () => {
        const REPORT = {
            company: { date_from: '2026-09-04', date_to: '2026-09-10', keywords: 1 },
            keywords: [
                {
                    apple: { text: 'running shoes' },
                    daily: [{ day: '2026-09-04', spend: '9.99' }],
                    outcome: { window_spend: '42.00', window_taps: 7 },
                    state: { country: 'US', paused_code: null, status: 'working', tier: 't2' },
                },
            ],
        };

        it('sends the inclusive window and prints one block per keyword without daily rows', async () => {
            fetchStub = mockFetch([REPORT]);

            const { stdout } = await runCommand('asa keyword-autopilot report --date-from 2026-09-04 --date-to 2026-09-10');

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/keyword-autopilot/report/',
                query: { date_from: '2026-09-04', date_to: '2026-09-10' },
                stub: fetchStub,
            });

            expect(stdout).to.contain('Keywords: 1');
            expect(stdout).to.contain('Text: running shoes');
            expect(stdout).to.contain('Window Spend: 42.00');
            expect(stdout).to.not.contain('9.99');
        });

        it('defaults to a 7-day window ending today and returns the full answer for --json', async () => {
            fetchStub = mockFetch([REPORT]);

            const { stdout } = await runCommand('asa keyword-autopilot report --json');
            const query = queryOf(fetchStub, 0);

            expect(query.get('date_to')).to.equal(new Date().toISOString().slice(0, 10));
            expect((Date.parse(query.get('date_to') ?? '') - Date.parse(query.get('date_from') ?? '')) / 86_400_000).to.equal(6);
            expect(JSON.parse(stdout)).to.deep.equal(REPORT);
        });

        it('accepts a 60-day window and refuses 61 days, a reversed window and a bad date', async () => {
            fetchStub = mockFetch([REPORT]);

            const ok = await runCommand('asa keyword-autopilot report --date-from 2026-07-01 --date-to 2026-08-29');
            expect(ok.error).to.equal(undefined);
            expect(fetchStub.callCount).to.equal(1);

            const long = await runCommand('asa keyword-autopilot report --date-from 2026-07-01 --date-to 2026-08-30');
            const reversed = await runCommand('asa keyword-autopilot report --date-from 2026-09-10 --date-to 2026-09-04');
            const bad = await runCommand('asa keyword-autopilot report --date-from 2026-09-10T00:00:00Z');
            const unreal = await runCommand('asa keyword-autopilot report --date-from 2026-13-40');

            expect(long.error?.oclif?.exit).to.equal(2);
            expect(long.error?.message).to.contain('at most 60');
            expect(reversed.error?.oclif?.exit).to.equal(2);
            expect(bad.error?.message).to.contain('YYYY-MM-DD');
            expect(unreal.error?.oclif?.exit).to.equal(2);
            expect(unreal.error?.message).to.contain('not a real calendar date');
            expect(fetchStub.callCount).to.equal(1);
        });
    });

    describe('status and update', () => {
        const SETTINGS = {
            apps: [{ adam_id: 42, mode: 'dry_run', updated_at: null, updated_by: null }],
            dry_run: true,
            effective_enabled: true,
            enabled: true,
            live_available: true,
            mode: 'dry_run',
            settings_updated_at: null,
            settings_updated_by: null,
        };

        const methods = (): (string | undefined)[] =>
            fetchStub.getCalls().map((_, i) => requestOf(fetchStub, i).method);

        it('status reads the settings and returns them unchanged for --json', async () => {
            fetchStub = mockFetch([SETTINGS]);

            const human = await runCommand('asa keyword-autopilot status');

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/keyword-autopilot/status/', stub: fetchStub });
            expect(human.stdout).to.contain('Mode: dry_run');
            expect(human.stdout).to.contain('Adam ID: 42');

            const json = await runCommand('asa keyword-autopilot status --json');

            expect(JSON.parse(json.stdout)).to.deep.equal(SETTINGS);
        });

        it('status shows an app in Off as off', async () => {
            fetchStub = mockFetch([{ ...SETTINGS, apps: [{ ...SETTINGS.apps[0], mode: 'off' }] }]);

            const { stdout } = await runCommand('asa keyword-autopilot status');

            expect(stdout).to.contain('Mode: off');
        });

        it('--mode off --adam-id sends enabled false with the stored Live kept, and no Live warning', async () => {
            const live = { ...SETTINGS, apps: [{ ...SETTINGS.apps[0], mode: 'live' }], dry_run: false, mode: 'live' };

            fetchStub = mockFetch([live, { ...live, apps: [{ ...live.apps[0], mode: 'off' }] }]);

            const { stderr } = await runCommand('asa keyword-autopilot update --mode off --adam-id 42 --yes');

            expect(methods()).to.deep.equal(['GET', 'PUT']);
            assertFetch({ base: ASA_API_BASE, body: { dry_run: false, enabled: false }, callIndex: 1, method: 'PUT', path: '/keyword-autopilot/apps/42/settings/', stub: fetchStub });
            expect(stderr).to.not.contain('writes to Apple Ads');
        });

        it('--mode live --adam-id sends the PUT of that app with dry_run only and warns on stderr', async () => {
            fetchStub = mockFetch([SETTINGS, { ...SETTINGS, dry_run: false, mode: 'live' }]);

            const { stderr, stdout } = await runCommand('asa keyword-autopilot update --mode live --adam-id 42 --yes --idempotency-key k-1');

            expect(methods()).to.deep.equal(['GET', 'PUT']);

            assertFetch({
                base: ASA_API_BASE,
                body: { dry_run: false },
                callIndex: 1,
                headers: { 'Idempotency-Key': 'k-1' },
                method: 'PUT',
                path: '/keyword-autopilot/apps/42/settings/',
                stub: fetchStub,
            });

            expect(stderr).to.contain('It never resumes a keyword it paused.');
            expect(stdout).to.contain('Keyword autopilot updated.');
        });

        it('--disable sends the stored dry_run back; --mode dry_run --all-apps from Live sends no Live warning', async () => {
            const live = { ...SETTINGS, apps: [{ ...SETTINGS.apps[0], mode: 'live' }], dry_run: false, mode: 'live' };

            fetchStub = mockFetch([live, SETTINGS]);

            await runCommand('asa keyword-autopilot update --disable --yes');

            assertFetch({ base: ASA_API_BASE, body: { dry_run: false, enabled: false }, callIndex: 1, method: 'PUT', path: '/keyword-autopilot/settings/', stub: fetchStub });

            restoreFetch(fetchStub);
            fetchStub = mockFetch([live, SETTINGS]);

            const { stderr } = await runCommand('asa keyword-autopilot update --mode dry_run --all-apps --yes');

            assertFetch({ base: ASA_API_BASE, body: { dry_run: true }, callIndex: 1, method: 'PUT', path: '/keyword-autopilot/apps/settings/', stub: fetchStub });
            expect(stderr).to.not.contain('writes to Apple Ads');
        });

        it('sends no PUT when every app is already Live', async () => {
            fetchStub = mockFetch([{ ...SETTINGS, apps: [{ ...SETTINGS.apps[0], mode: 'live' }], dry_run: false, mode: 'live' }]);

            const { stdout } = await runCommand('asa keyword-autopilot update --mode live --all-apps --yes');

            expect(stdout).to.contain('Nothing to change: the keyword autopilot is already set this way.');
            expect(methods()).to.deep.equal(['GET']);
        });

        it('refuses Live when it is not available, before any write', async () => {
            fetchStub = mockFetch([{ ...SETTINGS, live_available: false }]);

            const { error } = await runCommand('asa keyword-autopilot update --mode live --all-apps --yes');

            expect(error?.message).to.contain('Live mode is not available for this company right now.');
            expect(error?.oclif?.exit).to.equal(1);
            expect(methods()).to.deep.equal(['GET']);
        });

        it('on a stopped company --mode still sets the mode of the app and says it takes effect once on', async () => {
            fetchStub = mockFetch([{ ...SETTINGS, enabled: false }, SETTINGS]);

            const { stderr } = await runCommand('asa keyword-autopilot update --mode live --adam-id 42 --json');

            expect(stderr).to.contain('once the keyword autopilot is turned on');
            expect(methods()).to.deep.equal(['GET']);
        });

        it('refuses no flag, --enable with --disable, a bad mode and a mode with no app or with --enable before any request', async () => {
            fetchStub = mockFetch([SETTINGS]);

            const refusals: (number | undefined)[] = [];

            for (const flags of ['', '--enable --disable', '--mode preview --all-apps', '--mode live', '--enable --mode live --adam-id 42', '--adam-id 42']) {
                refusals.push((await runCommand(`asa keyword-autopilot update ${flags}`)).error?.oclif?.exit);
            }

            expect(refusals).to.deep.equal([2, 2, 2, 2, 2, 2]);
            expect(fetchStub.called).to.equal(false);
        });

        it('says so on a replay and does not claim an update', async () => {
            fetchStub = mockFetchSteps([{ body: SETTINGS }, { body: SETTINGS, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { stdout } = await runCommand('asa keyword-autopilot update --disable --yes');

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.not.contain('Keyword autopilot updated.');
        });
    });

    describe('bulk-enroll and bulk-status', () => {
        const AD_GROUP_ID = '22222222-2222-4222-8222-222222222222';
        const CAMPAIGN_ID = '33333333-3333-4333-8333-333333333333';
        const PATH = '/keyword-autopilot/enrollment-operations/';

        const operation = (status: string, summary: unknown = null, extra: Record<string, unknown> = {}) => ({
            created_at: '2026-12-02T10:00:00Z',
            finished_at: null,
            operation_id: TEST_RESOURCE_ID,
            scope_id: AD_GROUP_ID,
            scope_type: 'ad_group',
            started_at: null,
            status,
            summary,
            ...extra,
        });

        const SUMMARY = {
            company_limit: 1000,
            connected_total: 640,
            considered: 150,
            enrolled: 120,
            ranked_without_spend: 7,
            skipped: { already_enrolled: 20, company_limit_reached: 6, paused_in_apple: 4 },
        };

        const QUEUED = operation('queued');
        const DONE = operation('succeeded', SUMMARY, { finished_at: '2026-12-02T10:03:00Z', started_at: '2026-12-02T10:00:05Z' });

        it('posts an ad group scope with the body fields and Idempotency-Key, then prints the summary by reason', async () => {
            fetchStub = mockFetchSteps([
                { body: QUEUED, status: 202 },
                { body: operation('running') },
                { body: DONE },
            ]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 12.50 --country us --aggressiveness 1.5 --poll-interval 0 --idempotency-key k-9`,
            );

            assertFetch({
                base: ASA_API_BASE,
                body: { aggressiveness: '1.5', ad_group_internal_id: AD_GROUP_ID, country: 'US', target_cpp: '12.50' },
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-9' },
                method: 'POST',
                path: PATH,
                stub: fetchStub,
            });

            assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: `${PATH}${TEST_RESOURCE_ID}/`, stub: fetchStub });
            expect(fetchStub.callCount).to.equal(3);
            expect(stdout).to.contain(`Operation accepted: ${TEST_RESOURCE_ID}`);
            expect(stdout).to.contain('Status: running');
            expect(stdout).to.contain('Status: succeeded');
            expect(stdout).to.contain('Considered: 150');
            expect(stdout).to.contain('Enrolled: 120');
            expect(stdout).to.contain('Ranked without spend: 7');
            expect(stdout).to.contain('Company limit: 1000');
            expect(stdout).to.contain('Connected in total: 640');
            expect(stdout).to.contain('Skipped, already_enrolled: 20');
            expect(stdout).to.contain('Skipped, company_limit_reached: 6');
            expect(stdout).to.contain('Skipped, paused_in_apple: 4');
        });

        it('posts a campaign scope and sends only the required fields when the optional ones are absent', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            await runCommand(`asa keyword-autopilot bulk-enroll --yes --no-wait --campaign ${CAMPAIGN_ID} --target-cpp 5`);

            expect(sentBody(fetchStub, 0)).to.deep.equal({ campaign_internal_id: CAMPAIGN_ID, target_cpp: '5' });
            expect(requestOf(fetchStub, 0).headers.get('Idempotency-Key')).to.match(/^[\da-f-]{36}$/);
        });

        it('posts a keyword list with per-keyword cap and target_cpp from --keywords-file', async () => {
            const keywords = [
                { cap: '4.50', targeting_keyword_internal_id: AD_GROUP_ID, target_cpp: '9' },
                { targeting_keyword_internal_id: CAMPAIGN_ID },
            ];

            const dir = await mkdtemp(join(tmpdir(), 'adapty-kw-enroll-'));
            const path = join(dir, 'keywords.json');

            await writeFile(path, JSON.stringify(keywords));

            const listOperation = operation('queued', null, { scope_id: null, scope_type: 'keywords' });

            fetchStub = mockFetchSteps([{ body: listOperation, status: 202 }]);

            await runCommand(`asa keyword-autopilot bulk-enroll --yes --no-wait --keywords-file ${path} --target-cpp 12.50 --country us`);

            expect(sentBody(fetchStub, 0)).to.deep.equal({ country: 'US', keywords, target_cpp: '12.50' });
        });

        it('refuses a keywords file that is unreadable, not JSON, not a list or empty, and one combined with a scope', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            const dir = await mkdtemp(join(tmpdir(), 'adapty-kw-enroll-'));
            const notJson = join(dir, 'a.json');
            const notList = join(dir, 'b.json');
            const empty = join(dir, 'c.json');

            await writeFile(notJson, 'nope');
            await writeFile(notList, '{}');
            await writeFile(empty, '[]');

            const missing = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file ${join(dir, 'none.json')} --target-cpp 5`);
            const bad = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file ${notJson} --target-cpp 5`);
            const object = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file ${notList} --target-cpp 5`);
            const none = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file ${empty} --target-cpp 5`);
            const both = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file ${empty} --ad-group ${AD_GROUP_ID} --target-cpp 5`);

            expect(missing.error?.oclif?.exit).to.equal(2);
            expect(bad.error?.message).to.contain('not valid JSON');
            expect(object.error?.oclif?.exit).to.equal(2);
            expect(none.error?.oclif?.exit).to.equal(2);
            expect(both.error?.message).to.contain('--ad-group');
            expect(fetchStub.called).to.equal(false);
        });

        it('sends the stated conversions at the top level of a keyword list operation', async () => {
            const keywords = [{ cap: '4.50', targeting_keyword_internal_id: AD_GROUP_ID }];
            const dir = await mkdtemp(join(tmpdir(), 'adapty-kw-enroll-'));
            const path = join(dir, 'keywords.json');

            await writeFile(path, JSON.stringify(keywords));

            fetchStub = mockFetchSteps([{ body: operation('queued', null, { scope_id: null, scope_type: 'keywords' }), status: 202 }]);

            await runCommand(`asa keyword-autopilot bulk-enroll --yes --no-wait --keywords-file ${path} --target-cpp 12.50 --cr2-prior 0.35 --cr3-country 0.4`);

            expect(sentBody(fetchStub, 0)).to.deep.equal({ cr2_prior: '0.35', cr3_country: '0.4', keywords, target_cpp: '12.50' });
        });

        it('refuses the conversions with an ad group or without each other before the network', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            const withGroup = await runCommand(`asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 5 --cr2-prior 0.35 --cr3-country 0.4`);
            const lone = await runCommand(`asa keyword-autopilot bulk-enroll --yes --keywords-file keywords.json --target-cpp 5 --cr2-prior 0.35`);

            expect(withGroup.error?.oclif?.exit).to.equal(2);
            expect(lone.error?.oclif?.exit).to.equal(2);
            expect(fetchStub.called).to.equal(false);
        });

        it('bulk-status prints a keyword list operation with no scope id', async () => {
            fetchStub = mockFetchSteps([{ body: operation('running', null, { scope_id: null, scope_type: 'keywords' }) }]);

            const { stdout } = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);

            expect(stdout).to.contain('Scope: keywords');
            expect(stdout).to.not.contain('null');
        });

        it('refuses both scopes together, neither scope, a bad id and a bad amount before the network', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            const both = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --campaign ${CAMPAIGN_ID} --target-cpp 5`,
            );

            const neither = await runCommand('asa keyword-autopilot bulk-enroll --yes --target-cpp 5');
            const uuid = await runCommand('asa keyword-autopilot bulk-enroll --yes --ad-group nope --target-cpp 5');
            const noTarget = await runCommand(`asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID}`);
            const zero = await runCommand(`asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 0`);

            expect(both.error?.message).to.contain('--campaign');
            expect(neither.error?.message).to.contain('Exactly one');
            expect(uuid.error?.oclif?.exit).to.equal(2);
            expect(noTarget.error?.message).to.contain('target-cpp');
            expect(zero.error?.message).to.contain('positive');
            expect(fetchStub.called).to.equal(false);
        });

        it('refuses to start without --yes under --json and says what the operation does', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            const { stderr } = await runCommand(
                `asa keyword-autopilot bulk-enroll --json --ad-group ${AD_GROUP_ID} --target-cpp 5`,
            );

            const text = unwrap(stderr);

            expect(text).to.contain('--yes');
            expect(stderr).to.contain(`POST ${PATH}`);
            expect(text).to.contain('Connect every eligible keyword of the ad group');
            expect(text).to.contain('changes their bids');
            expect(text).to.contain('company limit');
            expect(text).to.contain('highest 28-day spend');
            expect(text).to.contain('no cancel');
            expect(fetchStub.called).to.equal(false);
        });

        it('returns the operation id at once with --no-wait', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --no-wait --ad-group ${AD_GROUP_ID} --target-cpp 5`,
            );

            expect(fetchStub.callCount).to.equal(1);
            expect(stdout).to.contain(`bulk-status ${TEST_RESOURCE_ID}`);
        });

        it('on timeout names the operation and how to read it, and exits 0 like bulk-create', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }, { body: operation('running') }]);

            const { error, stderr } = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 5 --timeout 0 --poll-interval 0`,
            );

            expect(error).to.equal(undefined);
            expect(unwrap(stderr)).to.contain(`Operation ${TEST_RESOURCE_ID} keeps running`);
            expect(unwrap(stderr)).to.contain(`adapty asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);
        });

        it('exits 1 when the operation ends failed', async () => {
            fetchStub = mockFetchSteps([{ body: QUEUED, status: 202 }, { body: operation('failed') }]);

            const { error, stdout } = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 5 --poll-interval 0`,
            );

            expect(stdout).to.contain('The operation failed.');
            expect(error?.message).to.contain('Enrollment operation failed');
        });

        it('says so on a replay and still waits for the stored operation', async () => {
            fetchStub = mockFetchSteps([
                { body: QUEUED, headers: { 'Idempotency-Replayed': 'true' }, status: 202 },
                { body: DONE },
            ]);

            const { stdout } = await runCommand(
                `asa keyword-autopilot bulk-enroll --yes --ad-group ${AD_GROUP_ID} --target-cpp 5 --poll-interval 0 --idempotency-key k-9`,
            );

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.contain('Enrolled: 120');
            expect(fetchStub.callCount).to.equal(2);
        });

        it('bulk-status prints a succeeded operation and returns the answer unchanged for --json', async () => {
            fetchStub = mockFetchSteps([{ body: DONE }]);

            const human = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: `${PATH}${TEST_RESOURCE_ID}/`, stub: fetchStub });
            expect(human.stdout).to.contain(`Operation ${TEST_RESOURCE_ID}: succeeded`);
            expect(human.stdout).to.contain('Enrolled: 120');
            expect(human.stdout).to.contain('Skipped, already_enrolled: 20');

            const json = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID} --json`);

            expect(JSON.parse(json.stdout)).to.deep.equal(DONE);
        });

        it('bulk-status prints a running operation without a summary yet', async () => {
            fetchStub = mockFetchSteps([{ body: operation('running') }]);

            const { stdout } = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);

            expect(stdout).to.contain(': running');
            expect(stdout).to.contain('No summary yet.');
        });

        it('bulk-status says plainly that a failed operation failed and why a stale one reads that way', async () => {
            fetchStub = mockFetchSteps([{ body: operation('failed') }]);

            const { stdout } = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);

            expect(stdout).to.contain(': failed');
            expect(stdout).to.contain('The operation failed.');
            expect(stdout).to.contain('90 minutes after it was created also reads as failed');
        });

        it('bulk-status shows the server message for an unknown operation and refuses a bad id before the network', async () => {
            fetchStub = mockFetchFailure(
                { errors: [{ error_code: 'enrollment_operation_not_found_error', message: `Keyword enrollment operation ${TEST_RESOURCE_ID} not found` }] },
                { status: 404 },
            );

            const missing = await runCommand(`asa keyword-autopilot bulk-status ${TEST_RESOURCE_ID}`);
            const callsBefore = fetchStub.callCount;
            const bad = await runCommand('asa keyword-autopilot bulk-status nope');

            expect(missing.error?.message).to.contain('not found');
            expect(bad.error?.oclif?.exit).to.equal(2);
            expect(fetchStub.callCount).to.equal(callsBefore);
        });
    });
});
