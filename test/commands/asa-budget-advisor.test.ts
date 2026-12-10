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

const REC_ID = TEST_RESOURCE_ID;
const CAMPAIGN_UUID = '770e8400-e29b-41d4-a716-446655440002';
const RECEIVER_UUID = '880e8400-e29b-41d4-a716-446655440003';
const GROUP_UUID = '990e8400-e29b-41d4-a716-446655440004';
const REFRESHED_AT = '2026-12-09T09:31:12.345678Z';

const FORK = { high: 400, low: 200, mid: 300 };

const ROW = {
    active_days: 30,
    adam_id: '1668337467',
    app: 'Fitness Pro',
    benchmark: 'nonbrand',
    bidding: 'MANUAL',
    budget_use_7d: 0.95,
    capped_days_30: 18,
    capped_days_7: 5,
    countries: ['US'],
    cpp_usd: 24.5,
    currency: 'USD',
    daily_budget: 100,
    hold_reason: null,
    id: '123456789',
    name: 'Generic US',
    paid: 40,
    paid_expected: 42.3,
    roas_actual: 0.9,
    roas_index: 1.31,
    roas_predicted: 1.42,
    spend_30d_usd: 3000,
    type: 'Generic',
    zone: 'add',
};

const DONOR_ROW = { ...ROW, id: '222', name: 'Weak DE', zone: 'move' };
const RECEIVER_ROW = { ...ROW, id: '333', name: 'Strong DE', zone: 'add' };

const ADD = {
    adam_id: 1668337467,
    campaign_external_id: 123456789,
    campaign_group_internal_id: GROUP_UUID,
    campaign_internal_id: CAMPAIGN_UUID,
    card: {
        add: [{
            campaign_id: '123456789',
            confidence: 'high',
            early_next_step: false,
            reasons: ['capped 5 of 7 days', 'ROAS 1.31x your non-brand average'],
            recommended_step: 0.2,
            steps: [],
        }],
        campaigns: [ROW],
        check: [],
        early: [],
        move: [],
    },
    closed_reason: null,
    confidence: 'high',
    currency: 'USD',
    daily_budget: '100.00',
    expires_at: '2026-12-11T09:31:12Z',
    is_applicable: true,
    kind: 'add',
    not_applicable_reason: null,
    receiver_campaign_external_id: null,
    receiver_campaign_internal_id: null,
    receiver_daily_budget: null,
    recommendation_id: REC_ID,
    refreshed_at: REFRESHED_AT,
    resolved_at: null,
    status: 'open',
    variants: [
        { daily_budget: '120.00', extra_spend_month_usd: { high: 800, low: 400, mid: 600 }, revenue_month_usd: FORK, variant_id: 'step_20' },
        { daily_budget: '140.00', extra_spend_month_usd: { high: 1600, low: 800, mid: 1200 }, revenue_month_usd: { high: 700, low: 350, mid: 520 }, variant_id: 'step_40' },
    ],
};

const MOVE = {
    ...ADD,
    adam_id: 1668337467,
    campaign_external_id: 222,
    card: {
        add: [],
        campaigns: [DONOR_ROW, RECEIVER_ROW],
        check: [],
        early: [],
        move: [{
            campaign_id: '222',
            gap_month_usd: 900,
            lost_month_usd: 60,
            move_usd_day: 20,
            new_daily_budget: 64,
            revenue_month_usd: { high: 200, low: 100, mid: 150 },
            to_campaign_id: '333',
            to_new_daily_budget: 120,
            why: { countries: [{ country: 'DE', gap_usd: 300, roas_predicted: 0.31, spend_usd: 900 }], countries_total: 1, type: 'Generic' },
        }],
    },
    confidence: null,
    currency: 'EUR',
    daily_budget: '80.00',
    kind: 'move',
    receiver_campaign_external_id: 333,
    receiver_campaign_internal_id: RECEIVER_UUID,
    receiver_daily_budget: '100.00',
    variants: [{ daily_budget: '64.00', receiver_daily_budget: '120.00', revenue_month_usd: { high: 200, low: 100, mid: 150 }, variant_id: 'move' }],
};

const CHECK = {
    ...ADD,
    card: {
        add: [],
        campaigns: [ROW],
        check: [{
            campaign_id: '123456789',
            gap_month_usd: 450,
            why: { countries: [{ country: 'US', gap_usd: 120, roas_predicted: 0.4, spend_usd: 600 }], countries_total: 1, type: 'Generic' },
        }],
        early: [],
        move: [],
    },
    confidence: null,
    is_applicable: false,
    kind: 'check',
    not_applicable_reason: 'advice_only',
    variants: [],
};

const window = (start: string, end: string, spend: string) => ({
    capped_days: 2,
    end,
    installs: 50,
    paid: 4,
    revenue_usd: '210.40',
    spend,
    start,
});

const FOLLOWUP_3D = {
    anchor_date: '2026-12-01',
    horizon: 'day_3',
    is_applied: true,
    legs: [{
        after: window('2026-12-02', '2026-12-04', '330.00'),
        baseline: window('2026-11-24', '2026-11-30', '700.00'),
        campaign_external_id: 123456789,
        campaign_internal_id: CAMPAIGN_UUID,
        currency: 'USD',
        daily_budget_after: '120.00',
        daily_budget_before: '100.00',
        role: 'receiver',
    }],
};

const detail = (recommendation: unknown, extra: Record<string, unknown> = {}) => ({
    followup_3d: null,
    followup_7d: null,
    last_action: null,
    managed_by: [],
    recommendation,
    rule_templates: [],
    ...extra,
});

const ACTION = {
    action_id: '110e8400-e29b-41d4-a716-446655440005',
    action_type: 'apply',
    actor_account_id: null,
    actor_cli_key: 'cli-key',
    campaign_internal_id: CAMPAIGN_UUID,
    comment: null,
    created_at: '2026-12-01T10:00:00Z',
    error_code: null,
    finished_at: '2026-12-01T10:00:03Z',
    has_insurance: false,
    has_season_return: false,
    kind: 'add',
    legs: [{
        campaign_internal_id: CAMPAIGN_UUID,
        currency: 'USD',
        daily_budget_after: '120.00',
        daily_budget_before: '100.00',
        error_code: null,
        outcome: 'applied',
        role: 'receiver',
    }],
    reason: null,
    receiver_campaign_internal_id: null,
    recommendation_id: REC_ID,
    rules: [],
    status: 'applied',
    variant: 'step_20',
    via: 'cli',
};

const APPLIED = {
    action: ACTION,
    errors: [],
    outcome: 'applied',
    recommendation: { ...ADD, resolved_at: '2026-12-01T10:00:03Z', status: 'applied' },
    rules: null,
    warnings: [],
};

const SUMMARY = {
    benchmarks: null,
    budget_history: { days: 180, source: 'apple_change_history', unavailable_campaign_groups: [] },
    campaigns: [ROW],
    company: {
        apps: [{ adam_id: '1668337467', counts: { add: 2, check: 1, early: 0, move: 1 }, name: 'Fitness Pro', spend_30d_usd: 12000 }],
        id: '42',
        title: 'Fitness Pro',
    },
    computed_at: '2026-12-09T09:31:12Z',
    counts: [
        { count: 2, kind: 'add', status: 'open' },
        { count: 1, kind: 'move', status: 'partial' },
        { count: 1, kind: 'check', status: 'open' },
    ],
    headline: {
        check: { campaigns: 1, spend_30d_usd: 4200 },
        from_add: {
            campaigns: 2,
            extra_spend_month_usd: { high: 2000, low: 1000, mid: 1500 },
            high: 1200,
            low: 600,
            mid: 900,
        },
        from_move: { campaigns: 1, high: 400, low: 200, mid: 300 },
        revenue_uplift_month_usd: { high: 1600, low: 800, mid: 1200 },
    },
    past_raises: { items: [], raises: 0, since: '2026-06-12', spend_grew: 0, spend_ratio_median: null },
    period: { data_as_of: '2026-12-09', end: '2026-12-08', start: '2026-11-09' },
    schema: 'budget-advisor/0.1',
    state: 'ready',
    targets: [{
        adam_id: 1668337467,
        campaign_id: null,
        country_or_region: 'US',
        level: 'app_country',
        metric: 'cpp',
        set_at: '2026-12-01T10:00:00Z',
        set_via: 'dashboard',
        unit: 'USD',
        value: '20.00',
    }],
};

const JOURNAL_PAGE = (data: unknown[]) => ({ data, meta: { pagination: { count: data.length, page: 1, pages: 1 } } });

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const sentBody = (stub: sinon.SinonStub, callIndex: number): Record<string, unknown> =>
    JSON.parse(requestOf(stub, callIndex).body ?? '{}') as Record<string, unknown>;

const pathsOf = (stub: sinon.SinonStub): string[] =>
    stub.getCalls().map((_, i) => requestOf(stub, i).url.replace(ASA_API_BASE, ''));

describe('asa budget-advisor', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        process.env.ADAPTY_NO_AUTOPILOT_NOTICE = '1';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
        delete process.env.ADAPTY_NO_AUTOPILOT_NOTICE;
    });

    describe('summary', () => {
        it('posts without a body, prints the headline, counts, apps and targets, and keeps --json unchanged', async () => {
            fetchStub = mockFetch([SUMMARY]);

            const { stdout } = await runCommand('asa budget-advisor summary');

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/budget-advisor/summary/', stub: fetchStub });
            expect(requestOf(fetchStub, 0).body).to.equal(undefined);
            expect(stdout).to.contain('Period: 2026-11-09 to 2026-12-08, data as of 2026-12-09');
            expect(stdout).to.contain('State: ready, recommendations are ready: adapty asa budget-advisor list');
            expect(stdout).to.contain('Expected revenue a month (USD, predicted 180-day revenue): $1,200 ($800-$1,600)');
            expect(stdout).to.contain('Raises: 2 campaigns, $900 ($600-$1,200); extra spend $1,500 ($1,000-$2,000) a month');
            expect(stdout).to.contain('To check: 1 campaign that spent $4,200 in 30 days');
            expect(stdout).to.contain('Live recommendations: add 2 open; move 1 partial; check 1 open');
            expect(stdout).to.contain('Fitness Pro (1668337467): $12,000 spent in 30 days; add 2, move 1, check 1, early 0');
            expect(stdout).to.contain('app 1668337467 in US: cpp 20.00 USD');

            const json = await runCommand('asa budget-advisor summary --json');

            expect(JSON.parse(json.stdout)).to.deep.equal(SUMMARY);
        });

        it('warns about campaign groups without budget history and shows an empty count', async () => {
            fetchStub = mockFetch([{
                ...SUMMARY,
                budget_history: { ...SUMMARY.budget_history, unavailable_campaign_groups: [GROUP_UUID] },
                counts: [],
                state: 'no_recommendations',
            }]);

            const { stderr, stdout } = await runCommand('asa budget-advisor summary');

            expect(stdout).to.contain('Live recommendations: none');
            expect(stdout).to.contain('no live recommendations');
            expect(unwrap(stderr)).to.contain(`Apple did not give the budget history of 1 campaign group (${GROUP_UUID})`);
        });

        it('prints the refusal when the advisor is off for the company', async () => {
            fetchStub = mockFetchFailure(
                { errors: [{ error_code: 'budget_advisor_not_enabled_error', message: 'Budget advisor is not enabled for this company' }] },
                { status: 404 },
            );

            const { error } = await runCommand('asa budget-advisor summary');

            expect(error?.message).to.contain('Budget advisor is not enabled for this company');
        });
    });

    describe('list', () => {
        it('sends every filter in the body and prints one block per recommendation', async () => {
            fetchStub = mockFetch([{ data: [ADD, MOVE] }]);

            const { stdout } = await runCommand(
                `asa budget-advisor list --kind add --kind move --status open --confidence high --adam-id 1668337467 --campaign-group ${GROUP_UUID}`,
            );

            assertFetch({
                base: ASA_API_BASE,
                body: {
                    adam_id: 1668337467,
                    campaign_group_id: GROUP_UUID,
                    confidences: ['high'],
                    kinds: ['add', 'move'],
                    statuses: ['open'],
                },
                callIndex: 0,
                method: 'POST',
                path: '/budget-advisor/recommendations/',
                stub: fetchStub,
            });

            expect(stdout).to.contain(`${REC_ID}  add  open  confidence high`);
            expect(stdout).to.contain('Campaign: Generic US (123456789), app Fitness Pro');
            expect(stdout).to.contain('step_20: 120.00 USD (+20%, recommended), revenue $300 ($200-$400) a month');
            expect(stdout).to.contain('step_40: 140.00 USD (+40%), revenue $520 ($350-$700) a month');
            expect(stdout).to.contain('From: Weak DE (222): 80.00 -> 64.00 EUR');
            expect(stdout).to.contain('To: Strong DE (333): 100.00 -> 120.00 EUR');
            expect(stdout).to.contain('Shown: 2.');
        });

        it('sends an empty body without filters, says when nothing is live, and keeps --json unchanged', async () => {
            fetchStub = mockFetch([{ data: [] }]);

            const { stdout } = await runCommand('asa budget-advisor list');

            expect(sentBody(fetchStub, 0)).to.deep.equal({});
            expect(stdout).to.contain('No live recommendations.');

            const json = await runCommand('asa budget-advisor list --json');

            expect(JSON.parse(json.stdout)).to.deep.equal({ data: [] });
        });

        it('says when the filters match nothing and marks advice-only kinds', async () => {
            fetchStub = mockFetch([{ data: [] }, { data: [CHECK] }]);

            const filtered = await runCommand('asa budget-advisor list --kind check');
            const checks = await runCommand('asa budget-advisor list');

            expect(filtered.stdout).to.contain('No live recommendations match these filters.');
            expect(checks.stdout).to.contain('Advice only: check the keywords and bids of this campaign');
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([{ data: [] }]);

            for (const command of [
                'asa budget-advisor list --campaign-group nope',
                'asa budget-advisor list --kind fine',
                'asa budget-advisor list --status applied',
                'asa budget-advisor list --confidence certain',
            ]) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('get', () => {
        it('reads one recommendation and prints its reasons, facts, managers, last action and follow-ups', async () => {
            fetchStub = mockFetch([detail(ADD, { followup_3d: FOLLOWUP_3D, last_action: ACTION })]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: `/budget-advisor/recommendations/${REC_ID}/`, stub: fetchStub });
            expect(stdout).to.contain('Why:');
            expect(stdout).to.contain('- ROAS 1.31x your non-brand average');
            expect(stdout).to.contain('Generic US (123456789), Fitness Pro, Generic, zone add: $3,000 spent in 30 days, ROAS 1.42 predicted (index 1.31)');
            expect(stdout).to.contain('Managed by: nothing else');
            expect(stdout).to.contain('Last action: apply applied via cli at 2026-12-01T10:00:00Z, variant step_20');
            expect(stdout).to.contain('Day 3 (applied, counted from 2026-12-01):');
            expect(stdout).to.contain('Generic US (123456789), receiver: budget 100.00 -> 120.00 USD');
            expect(stdout).to.contain('Before (2026-11-24 to 2026-11-30, 7 days): spend 700.00 USD (100.00 a day), installs 50, paid 4, revenue $210, capped days 2');
            expect(stdout).to.contain('After (2026-12-02 to 2026-12-04, 3 days): spend 330.00 USD (110.00 a day)');
            expect(stdout).to.contain('Day 7: not written yet');
            expect(stdout).to.contain(`Apply: adapty asa budget-advisor apply ${REC_ID}`);
        });

        it('explains a move and a check, names the managers, and keeps --json unchanged', async () => {
            const checkDetail = detail(CHECK, {
                managed_by: [{ campaign_internal_id: CAMPAIGN_UUID, kind: 'rule', name: 'Night cut', rule_id: GROUP_UUID }],
                rule_templates: [{ name: 'Lower bids' }],
            });

            fetchStub = mockFetch([detail(MOVE), checkDetail, checkDetail]);

            const move = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const check = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const json = await runCommand(`asa budget-advisor get ${REC_ID} --json`);

            expect(move.stdout).to.contain('$20 a day goes to Strong DE (333), the donor loses $60 of revenue a month; $900 a month below the average');
            expect(move.stdout).to.contain('- DE: $900 spent, ROAS 0.31, $300 below the average');
            expect(check.stdout).to.contain('no campaign of the app to move its money to, $450 a month below the average');
            expect(check.stdout).to.contain('Managed by: a budget rule "Night cut"');
            expect(check.stdout).to.contain('Keyword rule templates: 1');
            expect(check.stdout).to.not.contain('Apply:');
            expect(check.stdout).to.not.contain('Day 3');
            expect(JSON.parse(json.stdout)).to.deep.equal(checkDetail);
        });

        it('refuses a bad ID before the network', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            const { error } = await runCommand('asa budget-advisor get nope');

            expect(error?.oclif?.exit).to.equal(2);
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('apply', () => {
        it('reads the recommendation, then applies the recommended variant with its refreshed_at and the key', async () => {
            fetchStub = mockFetch([detail(ADD), APPLIED]);

            const { stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --yes --idempotency-key k-1`);

            expect(pathsOf(fetchStub)).to.deep.equal([
                `/budget-advisor/recommendations/${REC_ID}/`,
                `/budget-advisor/recommendations/${REC_ID}/apply/`,
            ]);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 1,
                headers: { 'Idempotency-Key': 'k-1' },
                method: 'POST',
                path: `/budget-advisor/recommendations/${REC_ID}/apply/`,
                stub: fetchStub,
            });

            expect(sentBody(fetchStub, 1)).to.deep.equal({ refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
            expect(stdout).to.contain('Applied in Apple Ads.');
            expect(stdout).to.contain('Generic US (123456789), receiver: 100.00 -> 120.00 USD, applied');
            expect(stdout).to.contain(`Results on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('sends an own budget or another variant, and the rules asked for', async () => {
            fetchStub = mockFetch([detail(ADD), APPLIED, detail(ADD), APPLIED]);

            await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 135.50 --insurance --yes`);
            await runCommand(`asa budget-advisor apply ${REC_ID} --variant step_40 --season-return --yes`);

            expect(sentBody(fetchStub, 1)).to.deep.equal({ daily_budget: '135.50', insurance: true, refreshed_at: REFRESHED_AT });
            expect(sentBody(fetchStub, 3)).to.deep.equal({ refreshed_at: REFRESHED_AT, season_return: true, variant_id: 'step_40' });
        });

        it('prints the rules it created and the warning above +40%', async () => {
            fetchStub = mockFetch([detail(ADD), {
                ...APPLIED,
                action: { ...ACTION, rules: [{ ends_on: '2026-12-08', role: 'revert', rule_id: GROUP_UUID }] },
                rules: { reason: null, rule_ids: [GROUP_UUID], status: 'created' },
                warnings: ['above_step_max'],
            }]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 160 --insurance --yes`);

            expect(stdout).to.contain('Rules created: revert until 2026-12-08');
            expect(unwrap(stderr)).to.contain('The raise is above +40%');
        });

        it('applies a move with its one variant and shows both campaigns in the preview', async () => {
            fetchStub = mockFetch([detail(MOVE)]);

            const { stderr } = await runCommand(`asa budget-advisor apply ${REC_ID} --json`);

            expect(unwrap(stderr)).to.contain('Weak DE (222) 80.00 -> 64.00 EUR, then Strong DE (333) 100.00 EUR -> 120.00 EUR');
            expect(unwrap(stderr)).to.contain('"variant_id": "move"');
            expect(unwrap(stderr)).to.contain('--yes');
            expect(fetchStub.callCount).to.equal(1);
        });

        it('warns on a half-done move (207) and returns the answer for --json', async () => {
            const partial = {
                ...APPLIED,
                action: {
                    ...ACTION,
                    kind: 'move',
                    legs: [
                        { ...ACTION.legs[0], currency: 'EUR', daily_budget_after: '64.00', daily_budget_before: '80.00', role: 'donor' },
                        { ...ACTION.legs[0], campaign_internal_id: RECEIVER_UUID, currency: 'EUR', error_code: 'write_unknown', outcome: 'unknown' },
                    ],
                    status: 'partial',
                },
                errors: [{ campaign_internal_id: RECEIVER_UUID, error_code: 'write_unknown' }],
                outcome: 'partial',
                recommendation: { ...MOVE, status: 'partial' },
            };

            const run = [{ body: detail(MOVE) }, { body: partial, status: 207 }];
            fetchStub = mockFetchSteps([...run, ...run]);

            const human = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);
            const json = await runCommand(`asa budget-advisor apply ${REC_ID} --yes --json`);

            expect(human.error).to.equal(undefined);
            expect(human.stdout).to.contain('Weak DE (222), donor: 80.00 -> 64.00 EUR, applied');
            expect(human.stdout).to.contain('Strong DE (333), receiver: 100.00 -> 120.00 EUR, unknown (write_unknown)');
            expect(unwrap(human.stderr)).to.contain('Half done');
            expect(unwrap(human.stderr)).to.contain('Run the same command again');
            expect(JSON.parse(json.stdout)).to.deep.equal(partial);
        });

        it('finishes an unfinished apply at its own budget', async () => {
            const unfinished = detail({ ...ADD, status: 'partial' }, {
                last_action: { ...ACTION, status: 'partial', variant: 'custom' },
            });

            fetchStub = mockFetch([unfinished, APPLIED, detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, variant: 'step_40' } }), APPLIED]);

            const custom = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);
            await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);

            expect(custom.stdout).to.contain('The last apply of this recommendation is unfinished');
            expect(sentBody(fetchStub, 1)).to.deep.equal({ daily_budget: '120.00', refreshed_at: REFRESHED_AT });
            expect(sentBody(fetchStub, 3)).to.deep.equal({ refreshed_at: REFRESHED_AT, variant_id: 'step_40' });
        });

        it('says Apple refused and that nothing changed on a 400', async () => {
            fetchStub = mockFetchSteps([
                { body: detail(ADD) },
                { body: { ...APPLIED, errors: [{ campaign_internal_id: CAMPAIGN_UUID, error_code: 'INVALID_DAILY_BUDGET' }], outcome: 'refused' }, status: 400 },
            ]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);

            expect(error?.message).to.contain('Refused: INVALID_DAILY_BUDGET. Nothing was changed and the recommendation stays open.');
        });

        it('prints the server refusal of a recommendation changed since it was read', async () => {
            fetchStub = mockFetchSteps([
                { body: detail(ADD) },
                {
                    body: { errors: [{ error_code: 'budget_advisor_recommendation_not_open_error', message: 'The recommendation is not open' }] },
                    status: 409,
                },
            ]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);

            expect(error?.message).to.contain('The recommendation is not open');
        });

        it('notes a replay and does not claim a fresh apply', async () => {
            fetchStub = mockFetchSteps([{ body: detail(ADD) }, { body: APPLIED, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);

            expect(stdout).to.contain('Already applied earlier');
            expect(stdout).to.not.contain('Applied in Apple Ads.');
        });

        it('sends no apply for advice only, closed advice, managed budgets or a variant not offered', async () => {
            fetchStub = mockFetch([
                detail(CHECK),
                detail({ ...ADD, closed_reason: 'ttl', status: 'expired' }),
                detail(ADD, { managed_by: [{ campaign_internal_id: CAMPAIGN_UUID, kind: 'budget_autopilot' }] }),
                detail(MOVE),
                detail(MOVE),
            ]);

            const check = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);
            const closed = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);
            const managed = await runCommand(`asa budget-advisor apply ${REC_ID} --yes`);
            const variant = await runCommand(`asa budget-advisor apply ${REC_ID} --variant step_20 --yes`);
            const insurance = await runCommand(`asa budget-advisor apply ${REC_ID} --insurance --yes`);

            expect(check.error?.message).to.contain('a check recommendation is advice only');
            expect(check.error?.oclif?.exit).to.equal(1);
            expect(closed.error?.message).to.contain('The recommendation is expired (ttl)');
            expect(managed.error?.message).to.contain('also managed by the budget autopilot');
            expect(variant.error?.message).to.contain('does not offer step_20; it offers move');
            expect(variant.error?.oclif?.exit).to.equal(2);
            expect(insurance.error?.message).to.contain('go only with a raise');
            expect(fetchStub.getCalls().every((_, i) => !requestOf(fetchStub, i).url.endsWith('/apply/'))).to.equal(true);
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            for (const amount of ['10.555', '0', '-5', '1e3']) {
                const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget ${amount} --yes`);

                expect(error?.message, amount).to.contain('at most two decimals');
            }

            for (const command of [
                'asa budget-advisor apply nope --yes',
                `asa budget-advisor apply ${REC_ID} --daily-budget 120 --variant step_20 --yes`,
                `asa budget-advisor apply ${REC_ID} --insurance --season-return --yes`,
                `asa budget-advisor apply ${REC_ID} --variant custom --yes`,
            ]) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('dismiss', () => {
        it('reads the recommendation and posts the reason, the comment and refreshed_at with the key', async () => {
            fetchStub = mockFetch([detail(ADD), { ...ADD, status: 'dismissed' }]);

            const { stdout } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason no_budget --comment "Not this month" --yes --idempotency-key k-2`);

            assertFetch({
                base: ASA_API_BASE,
                callIndex: 1,
                headers: { 'Idempotency-Key': 'k-2' },
                method: 'POST',
                path: `/budget-advisor/recommendations/${REC_ID}/dismiss/`,
                stub: fetchStub,
            });

            expect(sentBody(fetchStub, 1)).to.deep.equal({ comment: 'Not this month', reason: 'no_budget', refreshed_at: REFRESHED_AT });
            expect(stdout).to.contain('Dismissed (no_budget). The same advice is not shown again for 14 days.');
            expect(stdout).to.contain(`on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('asks first under --json, and says the cut of a half-done move stays', async () => {
            fetchStub = mockFetch([detail({ ...MOVE, status: 'partial' })]);

            const { stderr } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason disagree --json`);

            expect(unwrap(stderr)).to.contain('the cut already made stays');
            expect(unwrap(stderr)).to.contain('--yes');
            expect(fetchStub.callCount).to.equal(1);
        });

        it('sends nothing for closed advice and refuses bad input before the network', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'applied' })]);

            const closed = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other --yes`);

            expect(closed.error?.message).to.contain('already applied');
            expect(fetchStub.callCount).to.equal(1);

            restoreFetch(fetchStub);
            fetchStub = mockFetch([detail(ADD)]);

            for (const command of [
                `asa budget-advisor dismiss ${REC_ID} --yes`,
                `asa budget-advisor dismiss ${REC_ID} --reason bored --yes`,
                `asa budget-advisor dismiss nope --reason other --yes`,
                `asa budget-advisor dismiss ${REC_ID} --reason other --comment ${'x'.repeat(501)} --yes`,
            ]) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('journal', () => {
        const DISMISS_ROW = {
            ...ACTION,
            action_id: '220e8400-e29b-41d4-a716-446655440006',
            action_type: 'dismiss',
            comment: 'Not now',
            kind: 'check',
            legs: [],
            reason: 'no_budget',
            recommendation_id: GROUP_UUID,
            status: 'dismissed',
            variant: null,
        };

        it('sends the filters and the page, and prints the rows with the page line', async () => {
            fetchStub = mockFetch([JOURNAL_PAGE([ACTION, DISMISS_ROW])]);

            const { stdout } = await runCommand(
                `asa budget-advisor journal --date-from 2026-12-01 --date-to 2026-12-09 --campaign ${CAMPAIGN_UUID} --action-type apply --action-type dismiss --page 2 --page-size 20`,
            );

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/budget-advisor/journal/', stub: fetchStub });

            expect(sentBody(fetchStub, 0)).to.deep.equal({
                action_types: ['apply', 'dismiss'],
                campaign_internal_id: CAMPAIGN_UUID,
                date_from: '2026-12-01',
                date_to: '2026-12-09',
                pagination: { number: 2, size: 20 },
            });

            expect(stdout).to.contain('2026-12-01T10:00:00Z  apply  applied  via cli');
            expect(stdout).to.contain(`Recommendation: ${REC_ID} (add, variant step_20)`);
            expect(stdout).to.contain(`campaign ${CAMPAIGN_UUID}, receiver: 100.00 -> 120.00 USD, applied`);
            expect(stdout).to.contain('Reason: no_budget: Not now');
            expect(stdout).to.contain('Page 1 of 1 (2 total)');
            expect(stdout).to.not.contain('Day 3');
            expect(fetchStub.callCount).to.equal(1);
        });

        it('with --followups reads each raise or move once and adds its day-3 and day-7 results', async () => {
            const rows = [ACTION, { ...ACTION, action_type: 'rules_closed', legs: [] }, DISMISS_ROW];
            fetchStub = mockFetch([JOURNAL_PAGE(rows), detail(ADD, { followup_3d: FOLLOWUP_3D })]);

            const { stdout } = await runCommand('asa budget-advisor journal --followups');

            expect(pathsOf(fetchStub)).to.deep.equal(['/budget-advisor/journal/', `/budget-advisor/recommendations/${REC_ID}/`]);
            expect(stdout).to.contain('Generic US (123456789), receiver: 100.00 -> 120.00 USD, applied');
            expect(stdout).to.contain('the advisor rules of the apply ended');
            expect(stdout.match(/Day 3 \(applied, counted from 2026-12-01\)/g)).to.have.length(1);
            expect(stdout).to.contain('Day 7: not written yet');
        });

        it('adds the follow-ups to each row under --json and keeps rows whose recommendation is gone', async () => {
            const other = { ...ACTION, recommendation_id: RECEIVER_UUID };

            fetchStub = mockFetchSteps([
                { body: JOURNAL_PAGE([ACTION, other]) },
                { body: detail(ADD, { followup_3d: FOLLOWUP_3D }) },
                { body: { errors: [{ error_code: 'budget_advisor_recommendation_not_found_error', message: 'Not found' }] }, status: 404 },
            ]);

            const { stdout } = await runCommand('asa budget-advisor journal --followups --json');
            const result = JSON.parse(stdout) as { data: Record<string, unknown>[] };

            expect(result.data[0]).to.deep.equal({ ...ACTION, followup_3d: FOLLOWUP_3D, followup_7d: null });
            expect(result.data[1]).to.deep.equal(other);
        });

        it('says when nothing matches and refuses bad input before the network', async () => {
            fetchStub = mockFetch([JOURNAL_PAGE([])]);

            const empty = await runCommand('asa budget-advisor journal');

            expect(empty.stdout).to.contain('No journal rows match.');

            restoreFetch(fetchStub);
            fetchStub = mockFetch([JOURNAL_PAGE([])]);

            const day = await runCommand('asa budget-advisor journal --date-from 2026-02-30');

            expect(day.error?.message).to.contain('YYYY-MM-DD');

            for (const command of [
                'asa budget-advisor journal --date-from 2026-12-09 --date-to 2026-12-01',
                'asa budget-advisor journal --campaign nope',
                'asa budget-advisor journal --page-size 201',
                'asa budget-advisor journal --action-type undo',
            ]) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });
});
