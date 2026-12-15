import { runCommand } from '@oclif/test';
import { expect } from 'chai';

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

const STATUS = {
    apps: [{ adam_id: 42, mode: 'dry_run', updated_at: null, updated_by: null }],
    dry_run: true,
    effective_enabled: true,
    enabled: true,
    enrolled: true,
    excluded_campaigns: 0,
    last_run: { run_id: TEST_RESOURCE_ID, status: 'applied' },
    live_available: true,
    mode: 'dry_run',
    open_decisions: { planned: 1, retry_wait: 0, sending: 0 },
};

const FRONT = {
    adam_id: 42,
    campaign_id: TEST_RESOURCE_ID,
    campaign_name: 'Brand US',
    country_or_region: 'US',
    currency: 'USD',
    excluded: null,
    monthly_budget: '3000.00',
    pending_change: { decision_id: TEST_RESOURCE_ID, execution_status: 'planned', monthly_budget_to: '3300.00' },
};

const DECISION = {
    budget_change: { campaign_monthly_from: '3000', campaign_monthly_to: '3300', currency: 'USD', receiver_monthly_from: null, receiver_monthly_to: null },
    campaign: { campaign_id: TEST_RESOURCE_ID, campaign_name: 'Brand US' },
    created_at: '2026-09-09T08:00:00Z',
    decision_kind: 'transfer',
    execution_status: 'applied',
    mode: 'live',
    needs_attention: false,
    receiver_campaign: { campaign_id: TEST_RESOURCE_ID, campaign_name: 'Generic US' },
    severity: 'notable',
    text: { decision: 'Move 300 USD', saw: 'Cheap payers', title: 'Budget moved', why: 'Below target' },
};

const CANDIDATES = {
    campaigns: [
        {
            adam_id: 1668337467,
            campaign_id: TEST_RESOURCE_ID,
            campaign_name: 'Brand US',
            campaign_type: 'search',
            country_or_region: 'US',
            cpp: '14.20',
            currency: 'USD',
            daily_budget: '100.00',
            eligible: false,
            excluded: null,
            monthly_budget: '3000.00',
            payers: 12,
            skip_kind: 'skipped_locked',
            spend: '170.40',
        },
    ],
    data_complete_through: '2026-11-22',
    rows: [
        {
            adam_id: 1668337467,
            client_target_cpp: '20.00',
            country_or_region: 'US',
            cpp: '14.20',
            currency: 'USD',
            eligible_campaign_count: 2,
            eligible_keyword_count: 31,
            payers: 12,
            spend: '170.40',
            target_cpp: '18.50',
            target_cpp_reason: null,
        },
        {
            adam_id: 1668337467,
            client_target_cpp: null,
            country_or_region: 'DE',
            cpp: null,
            currency: 'EUR',
            eligible_campaign_count: 1,
            eligible_keyword_count: 4,
            payers: 0,
            spend: '20.00',
            target_cpp: null,
            target_cpp_reason: 'thin_cohort',
        },
    ],
};

const NO_CONTENT = { body: undefined, status: 204 };

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const sentBody = (stub: sinon.SinonStub, callIndex: number): unknown =>
    JSON.parse(requestOf(stub, callIndex).body ?? '{}');

const queryOf = (stub: sinon.SinonStub, callIndex: number): URLSearchParams =>
    new URLSearchParams(requestOf(stub, callIndex).url.split('?')[1] ?? '');

const methodsOf = (stub: sinon.SinonStub): (string | undefined)[] =>
    stub.getCalls().map((_, i) => requestOf(stub, i).method);

describe('asa budget-autopilot', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    describe('status', () => {
        it('reads the status and returns it unchanged for --json', async () => {
            fetchStub = mockFetch([STATUS]);

            const human = await runCommand('asa budget-autopilot status');

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/budget-autopilot/status/', stub: fetchStub });
            expect(human.stdout).to.contain('Mode: dry_run');
            expect(human.stdout).to.contain('Planned: 1');
            expect(human.stdout).to.contain('Adam ID: 42');
            expect(human.stdout).to.not.contain('not connected');

            const json = await runCommand('asa budget-autopilot status --json');

            expect(JSON.parse(json.stdout)).to.deep.equal(STATUS);
        });

        it('says so when the company is not enrolled', async () => {
            fetchStub = mockFetch([{ ...STATUS, enrolled: false }]);

            const { stdout } = await runCommand('asa budget-autopilot status');

            expect(stdout).to.contain('The company is not connected to the budget autopilot.');
        });
    });

    describe('update', () => {
        it('--mode live --adam-id: status, fronts of that app only, then the PUT of that app with dry_run only', async () => {
            const other = { ...FRONT, adam_id: 7, campaign_name: 'Other app' };
            const excluded = { ...FRONT, campaign_name: 'Out', excluded: { reason: 'manual' } };

            fetchStub = mockFetch([STATUS, { items: [FRONT, other, excluded] }, STATUS]);

            const { stderr, stdout } = await runCommand('asa budget-autopilot update --mode live --adam-id 42 --yes --idempotency-key k-1');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'GET', 'PUT']);
            assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: '/budget-autopilot/fronts/', stub: fetchStub });

            assertFetch({
                base: ASA_API_BASE,
                body: { dry_run: false },
                callIndex: 2,
                headers: { 'Idempotency-Key': 'k-1' },
                method: 'PUT',
                path: '/budget-autopilot/apps/42/settings/',
                stub: fetchStub,
            });

            expect(stderr).to.contain('Brand US, US, 3000.00 USD a month');
            expect(stderr).to.not.contain('Other app');
            expect(stderr).to.not.contain('Out,');
            expect(stderr).to.contain('never changes bids');
            expect(stdout).to.contain('Budget autopilot updated.');
        });

        it('--enable on a stopped company with an app in Live previews the managed campaigns and keeps app modes', async () => {
            const stopped = { ...STATUS, dry_run: false, enabled: false };

            fetchStub = mockFetch([stopped, { items: [FRONT] }, STATUS]);

            const { stderr } = await runCommand('asa budget-autopilot update --enable --yes');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'GET', 'PUT']);
            assertFetch({ base: ASA_API_BASE, body: { dry_run: false, enabled: true }, callIndex: 2, method: 'PUT', path: '/budget-autopilot/settings/', stub: fetchStub });
            expect(stderr).to.contain('Campaigns that go live if their app is in Live:');
            expect(stderr).to.contain('Brand US, US, 3000.00 USD a month');
        });

        it('--mode dry_run --all-apps from Live reads no fronts and sends the PUT of all apps', async () => {
            fetchStub = mockFetch([{ ...STATUS, apps: [{ ...STATUS.apps[0], mode: 'live' }], dry_run: false, mode: 'live' }, STATUS]);

            await runCommand('asa budget-autopilot update --mode dry_run --all-apps --yes');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'PUT']);
            assertFetch({ base: ASA_API_BASE, body: { dry_run: true }, callIndex: 1, method: 'PUT', path: '/budget-autopilot/apps/settings/', stub: fetchStub });
        });

        it('--mode live --adam-id when that app is already Live changes nothing', async () => {
            fetchStub = mockFetch([{ ...STATUS, apps: [{ ...STATUS.apps[0], mode: 'live' }], dry_run: false, mode: 'live' }]);

            const { stdout } = await runCommand('asa budget-autopilot update --mode live --adam-id 42 --yes');

            expect(stdout).to.contain('Nothing to change');
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('--mode live on a stopped company reads no fronts and says it takes effect once on', async () => {
            const off = { ...STATUS, enabled: false };

            fetchStub = mockFetch([off, STATUS]);

            await runCommand('asa budget-autopilot update --mode live --adam-id 42 --yes');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'PUT']);
            expect(sentBody(fetchStub, 1)).to.deep.equal({ dry_run: false });

            restoreFetch(fetchStub);
            fetchStub = mockFetch([off]);

            const { stderr } = await runCommand('asa budget-autopilot update --mode live --adam-id 42 --json');

            expect(stderr).to.contain('once the budget autopilot is turned on');
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('--mode live on an app in Off sends enabled true; on a stopped company it reads no fronts', async () => {
            fetchStub = mockFetch([{ ...STATUS, apps: [{ ...STATUS.apps[0], mode: 'off' }], enabled: false }, STATUS]);

            await runCommand('asa budget-autopilot update --mode live --adam-id 42 --yes');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'PUT']);
            assertFetch({ base: ASA_API_BASE, body: { dry_run: false, enabled: true }, callIndex: 1, method: 'PUT', path: '/budget-autopilot/apps/42/settings/', stub: fetchStub });
        });

        it('keeps the turn-off summary for a company that was on', async () => {
            fetchStub = mockFetch([STATUS]);

            const { stderr } = await runCommand('asa budget-autopilot update --disable --json');

            expect(stderr).to.contain('Turn the budget autopilot off: budgets stay as they are');
        });

        it('lists at most 20 campaigns in the Live preview and counts the rest', async () => {
            const items = Array.from({ length: 23 }, (_, i) => ({ ...FRONT, campaign_name: `C${i}` }));

            fetchStub = mockFetch([STATUS, { items }, STATUS]);

            const { stderr } = await runCommand('asa budget-autopilot update --mode live --all-apps --yes');

            expect(stderr).to.contain('C19, US');
            expect(stderr).to.not.contain('C20, US');
            expect(stderr).to.contain('and 3 more');
            assertFetch({ base: ASA_API_BASE, body: { dry_run: false }, callIndex: 2, method: 'PUT', path: '/budget-autopilot/apps/settings/', stub: fetchStub });
        });

        it('tells when no campaign is managed yet', async () => {
            fetchStub = mockFetch([STATUS, { items: [] }, STATUS]);

            const { stderr } = await runCommand('asa budget-autopilot update --mode live --all-apps --yes');

            expect(stderr).to.contain('No campaigns are managed yet');
        });

        it('--disable keeps the current mode and reads no fronts', async () => {
            fetchStub = mockFetch([{ ...STATUS, dry_run: false }, STATUS]);

            await runCommand('asa budget-autopilot update --disable --yes');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'PUT']);
            expect(sentBody(fetchStub, 1)).to.deep.equal({ dry_run: false, enabled: false });
        });

        it('sends no PUT when the company is not enrolled', async () => {
            fetchStub = mockFetch([{ ...STATUS, enrolled: false }]);

            const { error } = await runCommand('asa budget-autopilot update --enable --yes');

            expect(error?.message).to.contain('so there is nothing to update');
            expect(error?.message).to.contain('adapty asa budget-autopilot enroll');
            expect(error?.oclif?.exit).to.equal(1);
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('--mode dry_run is sent even when the app reads dry_run: a stopped company shows no app in Live', async () => {
            fetchStub = mockFetch([{ ...STATUS, dry_run: false, enabled: false }, STATUS]);

            await runCommand('asa budget-autopilot update --mode dry_run --adam-id 42 --yes');

            assertFetch({ base: ASA_API_BASE, body: { dry_run: true }, callIndex: 1, method: 'PUT', path: '/budget-autopilot/apps/42/settings/', stub: fetchStub });
        });

        it('sends no PUT when Live is not available', async () => {
            fetchStub = mockFetch([{ ...STATUS, live_available: false }]);

            const { error } = await runCommand('asa budget-autopilot update --mode live --all-apps --yes');

            expect(error?.message).to.contain('Live mode is not available for this company right now.');
            expect(error?.oclif?.exit).to.equal(1);
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('says so on a replay and does not claim an update', async () => {
            fetchStub = mockFetchSteps([{ body: STATUS }, { body: STATUS, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { stdout } = await runCommand('asa budget-autopilot update --disable --yes');

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.not.contain('Budget autopilot updated.');
        });

        it('refuses no flag, --enable with --disable, a bad mode and a mode with no app or with --enable before any request', async () => {
            fetchStub = mockFetch([STATUS]);

            const refusals: (number | undefined)[] = [];

            for (const flags of ['', '--enable --disable', '--mode preview --all-apps', '--mode live', '--enable --mode live --adam-id 42', '--adam-id 42']) {
                refusals.push((await runCommand(`asa budget-autopilot update ${flags}`)).error?.oclif?.exit);
            }

            expect(refusals).to.deep.equal([2, 2, 2, 2, 2, 2]);
            expect(fetchStub.called).to.equal(false);
        });

        it('writes nothing without --yes under --json', async () => {
            fetchStub = mockFetch([STATUS]);

            const { stderr } = await runCommand('asa budget-autopilot update --disable --json');

            expect(unwrap(stderr)).to.contain('--yes');
            expect(stderr).to.contain('PUT /budget-autopilot/settings/');
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });
    });

    describe('enroll', () => {
        it('connects a company that is not connected: status read, then a POST without a body', async () => {
            fetchStub = mockFetch([{ ...STATUS, enabled: false, enrolled: false }, STATUS]);

            const { stdout } = await runCommand('asa budget-autopilot enroll --yes --idempotency-key k-1');

            expect(methodsOf(fetchStub)).to.deep.equal(['GET', 'POST']);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 1,
                headers: { 'Idempotency-Key': 'k-1' },
                method: 'POST',
                path: '/budget-autopilot/enrollment/',
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 1).body).to.equal(undefined);
            expect(stdout).to.contain('Budget autopilot connected in dry run. Campaigns are picked at the next weekly run.');
            expect(stdout).to.contain('Mode: dry_run');
        });

        it('sends nothing when the company is already connected', async () => {
            fetchStub = mockFetch([STATUS]);

            const { stdout } = await runCommand('asa budget-autopilot enroll --yes');

            expect(stdout).to.contain('The company is already connected to the budget autopilot.');
            expect(stdout).to.contain('Mode: dry_run');
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('asks first and sends nothing under --json without --yes', async () => {
            fetchStub = mockFetch([{ ...STATUS, enrolled: false }]);

            const { stderr } = await runCommand('asa budget-autopilot enroll --json');

            expect(unwrap(stderr)).to.contain('Connect the company to the budget autopilot in dry run');
            expect(methodsOf(fetchStub)).to.deep.equal(['GET']);
        });

        it('says so on a replay and does not claim a connection', async () => {
            fetchStub = mockFetchSteps([
                { body: { ...STATUS, enrolled: false } },
                { body: STATUS, headers: { 'Idempotency-Replayed': 'true' } },
            ]);

            const { stdout } = await runCommand('asa budget-autopilot enroll --yes');

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.not.contain('connected in dry run');
        });
    });

    describe('fronts', () => {
        it('sends the scope filters and prints one block per campaign', async () => {
            fetchStub = mockFetch([{ items: [FRONT] }]);

            const { stdout } = await runCommand(`asa budget-autopilot fronts --campaign-group ${TEST_RESOURCE_ID} --adam-id 1668337467`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/budget-autopilot/fronts/',
                query: { adam_id: '1668337467', campaign_group_id: TEST_RESOURCE_ID },
                stub: fetchStub,
            });

            expect(stdout).to.contain('Campaign Name: Brand US');
            expect(stdout).to.contain('Monthly Budget To: 3300.00');
        });

        it('tells when the list is empty and keeps --json unchanged', async () => {
            fetchStub = mockFetch([{ items: [] }]);

            const human = await runCommand('asa budget-autopilot fronts');
            const json = await runCommand('asa budget-autopilot fronts --json');

            expect(human.stdout).to.contain('No campaigns are managed by the budget autopilot yet.');
            expect(JSON.parse(json.stdout)).to.deep.equal({ items: [] });
        });

        it('refuses a bad campaign group ID', async () => {
            fetchStub = mockFetch([{ items: [] }]);

            const { error } = await runCommand('asa budget-autopilot fronts --campaign-group nope');

            expect(error?.oclif?.exit).to.equal(2);
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('candidates', () => {
        it('reads the candidates and prints one line per app and country, then the campaigns', async () => {
            fetchStub = mockFetch([CANDIDATES]);

            const { stdout } = await runCommand('asa budget-autopilot candidates');

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/budget-autopilot/candidates/', stub: fetchStub });

            expect(stdout).to.contain('Data complete through 2026-11-22.');
            expect(stdout).to.contain('1668337467 US: estimated target 18.50 USD; your target 20.00 USD; cost per paying user 14.20 USD; spend 170.40 USD; paying users 12; eligible campaigns 2; eligible keywords 31');
            expect(stdout).to.contain('1668337467 DE: no estimated target (thin_cohort); your target not set');
            expect(stdout).to.contain('cost per paying user n/a; spend 20.00 EUR');
            expect(stdout).to.contain('Brand US [1668337467 US]: not eligible (skipped_locked)');
            expect(stdout).to.contain('spend 170.40 USD, paying users 12, cost per paying user 14.20 USD');
        });

        it('prints amounts in the row currency, reads null as USD and shows mixed roles and the new skip kind', async () => {
            const row = { ...CANDIDATES.rows[0], client_target_cpp: '16.00', country_or_region: 'FR', currency: 'EUR', target_cpp: '15.00' };
            const noCurrencyRow = { ...CANDIDATES.rows[0], client_target_cpp: '21.00', country_or_region: 'CA', currency: null, target_cpp: '19.00' };

            const mixed = {
                ...CANDIDATES.campaigns[0],
                campaign_name: 'Mixed FR',
                currency: 'EUR',
                eligible: true,
                mixed_roles: true,
                mixed_roles_reasons: ['search_match', 'broad_keywords'],
                skip_kind: null,
            };

            const unsupported = { ...CANDIDATES.campaigns[0], campaign_name: 'Max Conv', currency: null, eligible: false, skip_kind: 'skipped_unsupported_setup' };
            const clean = { ...CANDIDATES.campaigns[0], campaign_name: 'Clean', eligible: true, skip_kind: null };

            const campaigns = [mixed, unsupported, clean];

            fetchStub = mockFetch([{ ...CANDIDATES, campaigns, rows: [row, noCurrencyRow] }]);

            const { stdout } = await runCommand('asa budget-autopilot candidates');

            expect(stdout).to.contain('1668337467 FR: estimated target 15.00 EUR; your target 16.00 EUR; cost per paying user 14.20 EUR; spend 170.40 EUR;');
            expect(stdout).to.contain('1668337467 CA: estimated target 19.00 USD; your target 21.00 USD; cost per paying user 14.20 USD; spend 170.40 USD;');
            expect(stdout).to.contain('Mixed FR [1668337467 US]: eligible; spend 170.40 EUR');
            expect(stdout).to.contain('mixed roles (search_match, broad_keywords)');
            expect(stdout).to.contain('Max Conv [1668337467 US]: not eligible (skipped_unsupported_setup); spend 170.40 USD');
            expect(stdout).to.match(/Clean \[[^\n]*\n?/);
            expect(stdout.split('\n').find(line => line.includes('Clean ['))).to.not.contain('mixed roles');
        });

        it('sends the filters and drops the campaigns with --no-campaigns', async () => {
            fetchStub = mockFetch([{ ...CANDIDATES, campaigns: [] }]);

            const { stdout } = await runCommand('asa budget-autopilot candidates --adam-id 1668337467 --country us --no-campaigns');

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/budget-autopilot/candidates/',
                query: { adam_id: '1668337467', country_or_region: 'US', include_campaigns: 'false' },
                stub: fetchStub,
            });

            expect(stdout).to.contain('1668337467 US: estimated target 18.50 USD');
            expect(stdout).to.not.contain('Campaigns:');
        });

        it('rejects a country that is not two letters before any request', async () => {
            fetchStub = mockFetch([CANDIDATES]);

            const { error } = await runCommand('asa budget-autopilot candidates --country USA');

            expect(error?.message).to.contain('Country must be a two-letter code');
            expect(fetchStub.called).to.equal(false);
        });

        it('keeps --json unchanged', async () => {
            fetchStub = mockFetch([CANDIDATES]);

            const { stdout } = await runCommand('asa budget-autopilot candidates --json');

            expect(JSON.parse(stdout)).to.deep.equal(CANDIDATES);
        });

        it('tells when there is nothing to show', async () => {
            fetchStub = mockFetch([{ campaigns: [], data_complete_through: '2026-11-22', rows: [] }]);

            const { stdout } = await runCommand('asa budget-autopilot candidates');

            expect(stdout).to.contain('No apps or campaigns to show yet.');
        });
    });

    describe('decisions', () => {
        const FEED = { has_more: true, items: [DECISION], limit: 20, offset: 0 };

        it('sends the window, every filter, limit and offset and prints the blocks and the next offset', async () => {
            fetchStub = mockFetch([FEED]);

            const { stdout } = await runCommand(
                `asa budget-autopilot decisions --date-from 2026-09-01 --date-to 2026-09-07 --severity critical --severity notable --decision-kind transfer --execution-status failed --campaign ${TEST_RESOURCE_ID} --campaign-group ${TEST_RESOURCE_ID} --adam-id 42 --limit 50 --offset 100`,
            );

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                method: 'GET',
                path: '/budget-autopilot/decisions/',
                query: {
                    adam_id: '42',
                    campaign_group_id: TEST_RESOURCE_ID,
                    campaign_id: TEST_RESOURCE_ID,
                    date_from: '2026-09-01T00:00:00Z',
                    date_to: '2026-09-08T00:00:00Z',
                    decision_kind: 'transfer',
                    execution_status: 'failed',
                    limit: '50',
                    offset: '100',
                },
                stub: fetchStub,
            });

            expect(queryOf(fetchStub, 0).getAll('severity')).to.deep.equal(['critical', 'notable']);
            expect(stdout).to.contain('Receiver campaign: Generic US');
            expect(stdout).to.contain('Title: Budget moved');
            expect(stdout).to.contain('Monthly budget: 3000 -> 3300 USD');
            expect(stdout).to.contain('Needs attention: false');
            expect(stdout).to.contain('--offset 20');
        });

        it('pins the default end in the next-page hint', async () => {
            fetchStub = mockFetch([FEED]);

            const { stdout } = await runCommand('asa budget-autopilot decisions');

            expect(stdout).to.contain(`use --date-to ${queryOf(fetchStub, 0).get('date_to')} --offset 20 for the next page`);
        });

        it('tells when the feed is empty, says no more rows past the first page, and keeps --json unchanged', async () => {
            const empty = { has_more: false, items: [], limit: 20, offset: 0 };

            fetchStub = mockFetch([empty]);
            const first = await runCommand('asa budget-autopilot decisions');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([{ ...empty, offset: 20 }]);
            const later = await runCommand('asa budget-autopilot decisions --offset 20');
            restoreFetch(fetchStub);
            fetchStub = mockFetch([empty]);
            const json = await runCommand('asa budget-autopilot decisions --json');

            expect(first.stdout).to.contain('No decisions match in this window.');
            expect(later.stdout).to.contain('No more rows.');
            expect(later.stdout).to.not.contain('No decisions match');
            expect(JSON.parse(json.stdout)).to.deep.equal(empty);
        });

        it('defaults to 7 days, limit 20 and offset 0, and keeps --json unchanged', async () => {
            fetchStub = mockFetch([{ ...FEED, has_more: false }]);

            const { stdout } = await runCommand('asa budget-autopilot decisions --json');
            const query = queryOf(fetchStub, 0);

            expect(Date.parse(query.get('date_to') ?? '') - Date.parse(query.get('date_from') ?? '')).to.equal(7 * 86_400_000);
            expect(query.get('limit')).to.equal('20');
            expect(query.get('offset')).to.equal('0');
            expect(JSON.parse(stdout)).to.deep.equal({ ...FEED, has_more: false });
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([FEED]);

            const cases = [
                'asa budget-autopilot decisions --limit 201',
                'asa budget-autopilot decisions --campaign nope',
                'asa budget-autopilot decisions --campaign-group nope',
                'asa budget-autopilot decisions --date-from 2026-09-07 --date-to 2026-09-01',
                'asa budget-autopilot decisions --severity info',
                'asa budget-autopilot decisions --decision-kind nope',
                'asa budget-autopilot decisions --decision-kind campaign_enrolled',
                'asa budget-autopilot decisions --execution-status nope',
            ];

            for (const command of cases) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('exclude', () => {
        it('posts without a body and prints the item, with a note on a replay', async () => {
            fetchStub = mockFetchSteps([
                { body: FRONT, status: 201 },
                { body: FRONT, headers: { 'Idempotency-Replayed': 'true' } },
            ]);

            const first = await runCommand(`asa budget-autopilot exclude --yes ${TEST_RESOURCE_ID} --idempotency-key k-2`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-2' },
                method: 'POST',
                path: `/budget-autopilot/campaigns/${TEST_RESOURCE_ID}/exclusion/`,
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 0).body).to.equal(undefined);
            expect(first.stdout).to.contain('Campaign excluded.');
            expect(first.stdout).to.contain('Campaign Name: Brand US');

            const replay = await runCommand(`asa budget-autopilot exclude --yes ${TEST_RESOURCE_ID}`);

            expect(replay.stdout).to.contain('Already applied earlier');
            expect(replay.stdout).to.not.contain('Campaign excluded.');
        });

        it('refuses a bad UUID and a write without --yes under --json', async () => {
            fetchStub = mockFetch([FRONT]);

            const bad = await runCommand('asa budget-autopilot exclude --yes nope');
            const unconfirmed = await runCommand(`asa budget-autopilot exclude --json ${TEST_RESOURCE_ID}`);

            expect(bad.error?.oclif?.exit).to.equal(2);
            expect(unwrap(unconfirmed.stderr)).to.contain('--yes');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('include', () => {
        it('posts without a body, accepts the 204 and prints one line', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const { stdout } = await runCommand(`asa budget-autopilot include --yes ${TEST_RESOURCE_ID} --idempotency-key k-3`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-3' },
                method: 'POST',
                path: `/budget-autopilot/campaigns/${TEST_RESOURCE_ID}/include/`,
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 0).body).to.equal(undefined);
            expect(stdout.trim()).to.equal('Exclusion lifted. The next weekly run decides whether the campaign is managed again.');
        });

        it('returns an acknowledgement for --json and notes a replayed 204', async () => {
            fetchStub = mockFetchSteps([{ ...NO_CONTENT, headers: { 'Idempotency-Replayed': 'true' } }]);

            const human = await runCommand(`asa budget-autopilot include --yes ${TEST_RESOURCE_ID}`);

            expect(human.stdout).to.contain('Already applied earlier');

            restoreFetch(fetchStub);
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const json = await runCommand(`asa budget-autopilot include --yes --json ${TEST_RESOURCE_ID}`);

            expect(JSON.parse(json.stdout)).to.deep.equal({ campaign_id: TEST_RESOURCE_ID, included: true });
        });

        it('refuses a bad UUID and a write without --yes under --json', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const bad = await runCommand('asa budget-autopilot include --yes nope');
            const unconfirmed = await runCommand(`asa budget-autopilot include --json ${TEST_RESOURCE_ID}`);

            expect(bad.error?.oclif?.exit).to.equal(2);
            expect(unwrap(unconfirmed.stderr)).to.contain('--yes');
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('set-target', () => {
        const TARGET = { adam_id: 1668337467, country_or_region: 'US', currency: 'EUR', set_at: '2026-12-02T10:00:00Z', target_cpp: '18.50' };

        it('puts the target with the given currency and prints the stored target', async () => {
            fetchStub = mockFetch([TARGET]);

            const { stdout } = await runCommand('asa budget-autopilot set-target --adam-id 1668337467 --country us --target-cpp 18.50 --currency EUR --yes --idempotency-key k-4');

            expect(methodsOf(fetchStub)).to.deep.equal(['PUT']);

            assertFetch({
                base: ASA_API_BASE,
                body: { currency: 'EUR', target_cpp: '18.50' },
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-4' },
                method: 'PUT',
                path: '/budget-autopilot/targets/1668337467/US/',
                stub: fetchStub,
            });

            expect(stdout).to.contain('Target set to 18.50 EUR. Keyword bids follow it from their next check, budgets from the next weekly review.');
            expect(stdout).to.contain('Target Cpp: 18.50');
        });

        it('fails before any request when --currency is missing', async () => {
            fetchStub = mockFetch([TARGET]);

            const { error } = await runCommand('asa budget-autopilot set-target --adam-id 1668337467 --country US --target-cpp 18.50 --yes');

            expect(error?.message).to.contain('currency');
            expect(fetchStub.called).to.equal(false);
        });

        it('refuses without --yes under --json and says when the target applies', async () => {
            fetchStub = mockFetch([TARGET]);

            const { stderr } = await runCommand('asa budget-autopilot set-target --json --adam-id 1668337467 --country US --target-cpp 18.50 --currency EUR');

            expect(unwrap(stderr)).to.contain('keyword autopilot bids of this app and country move toward it from each keyword\'s next check');
            expect(unwrap(stderr)).to.contain('from the next weekly review');
            expect(unwrap(stderr)).to.contain('18.50 EUR');
            expect(unwrap(stderr)).to.contain('--yes');
            expect(fetchStub.called).to.equal(false);
        });

        it('refuses a bad country, a zero amount and an unknown currency before any request', async () => {
            fetchStub = mockFetch([TARGET]);

            const country = await runCommand('asa budget-autopilot set-target --adam-id 1 --country USA --target-cpp 5 --currency EUR --yes');
            const amount = await runCommand('asa budget-autopilot set-target --adam-id 1 --country US --target-cpp 0 --currency EUR --yes');
            const currency = await runCommand('asa budget-autopilot set-target --adam-id 1 --country US --target-cpp 5 --currency CNY --yes');

            expect(country.error?.message).to.contain('two-letter');
            expect(amount.error?.message).to.contain('positive');
            expect(currency.error?.message).to.contain('CNY');
            expect(fetchStub.called).to.equal(false);
        });

        it('says so on a replay and returns the answer unchanged for --json', async () => {
            fetchStub = mockFetchSteps([{ body: TARGET, headers: { 'Idempotency-Replayed': 'true' } }]);

            const human = await runCommand('asa budget-autopilot set-target --adam-id 1668337467 --country US --target-cpp 18.50 --currency EUR --yes');

            expect(human.stdout).to.contain('Already applied earlier');
            expect(human.stdout).to.not.contain('Target set to');

            restoreFetch(fetchStub);
            fetchStub = mockFetch([TARGET]);

            const json = await runCommand('asa budget-autopilot set-target --json --adam-id 1668337467 --country US --target-cpp 18.50 --currency EUR --yes');

            expect(JSON.parse(json.stdout)).to.deep.equal(TARGET);
        });

        it('prints the not-enrolled refusal of the backend', async () => {
            fetchStub = mockFetchFailure(
                { errors: [{ error_code: 'budget_autopilot_not_enrolled_error', message: 'Company is not connected to the budget autopilot' }] },
                { status: 404 },
            );

            const { error } = await runCommand('asa budget-autopilot set-target --adam-id 1668337467 --country US --target-cpp 18.50 --currency EUR --yes');

            expect(error?.message).to.contain('Company is not connected to the budget autopilot');
            expect(fetchStub.callCount).to.equal(1);
        });
    });

    describe('reset-target', () => {
        it('posts to the reset route without a body and accepts the 204', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const { stdout } = await runCommand('asa budget-autopilot reset-target --adam-id 1668337467 --country us --yes --idempotency-key k-5');

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 0,
                headers: { 'Idempotency-Key': 'k-5' },
                method: 'POST',
                path: '/budget-autopilot/targets/1668337467/US/reset/',
                stub: fetchStub,
            });

            expect(requestOf(fetchStub, 0).body).to.equal(undefined);
            expect(stdout).to.contain('Target reset. Keyword bids return to their enrolled targets from their next check, budgets to the estimated target from the next weekly review.');
        });

        it('returns an acknowledgement for --json and notes a replayed 204', async () => {
            fetchStub = mockFetchSteps([{ ...NO_CONTENT, headers: { 'Idempotency-Replayed': 'true' } }]);

            const human = await runCommand('asa budget-autopilot reset-target --adam-id 1668337467 --country US --yes');

            expect(human.stdout).to.contain('Already applied earlier');

            restoreFetch(fetchStub);
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const json = await runCommand('asa budget-autopilot reset-target --json --adam-id 1668337467 --country US --yes');

            expect(JSON.parse(json.stdout)).to.deep.equal({ adam_id: 1668337467, country_or_region: 'US', reset: true });
        });

        it('refuses without --yes under --json and says when it applies', async () => {
            fetchStub = mockFetchSteps([NO_CONTENT]);

            const { stderr } = await runCommand('asa budget-autopilot reset-target --json --adam-id 1668337467 --country US');

            expect(unwrap(stderr)).to.contain('keyword autopilot bids return to each keyword\'s enrolled target from its next check');
            expect(unwrap(stderr)).to.contain('from the next weekly review');
            expect(unwrap(stderr)).to.contain('--yes');
            expect(fetchStub.called).to.equal(false);
        });

        it('prints the not-enrolled refusal of the backend', async () => {
            fetchStub = mockFetchFailure(
                { errors: [{ error_code: 'budget_autopilot_not_enrolled_error', message: 'Company is not connected to the budget autopilot' }] },
                { status: 404 },
            );

            const { error } = await runCommand('asa budget-autopilot reset-target --adam-id 1668337467 --country US --yes');

            expect(error?.message).to.contain('Company is not connected to the budget autopilot');
        });
    });
});
