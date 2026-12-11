import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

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

const DONOR_ROW = { ...ROW, currency: 'EUR', daily_budget: 80, id: '222', name: 'Weak DE', zone: 'move' };
const RECEIVER_ROW = { ...ROW, currency: 'EUR', id: '333', name: 'Strong DE', zone: 'add' };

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

/** A raise issued again since REFRESHED_AT: the new card recommends step_40. */
const REISSUED_AT = '2026-12-10T09:30:00.123456Z';

const ADD_REISSUED = {
    ...ADD,
    card: { ...ADD.card, add: [{ ...ADD.card.add[0], recommended_step: 0.4 }] },
    refreshed_at: REISSUED_AT,
};

/** Under a client CPA target the advisor counts installs where it counts paying users elsewhere. */
const CPA_YARDSTICK = { index: 0.62, metric: 'cpa', scope: 'app', source: 'target', value: 2.5 };
const CPA_ROW = { ...ROW, cpa_usd: 4.03, installs: 31, spend_30d_usd: 125, yardstick: CPA_YARDSTICK, zone: 'early' };

const PIN = `--refreshed-at ${REFRESHED_AT}`;
const STEP_20 = `--variant step_20 ${PIN}`;

const JOURNAL_PAGE = (data: unknown[]) => ({ data, meta: { pagination: { count: data.length, page: 1, pages: 1 } } });

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const sentBody = (stub: sinon.SinonStub, callIndex: number): Record<string, unknown> =>
    JSON.parse(requestOf(stub, callIndex).body ?? '{}') as Record<string, unknown>;

const pathsOf = (stub: sinon.SinonStub): string[] =>
    stub.getCalls().map((_, i) => requestOf(stub, i).url.replace(ASA_API_BASE, ''));

const keyOf = (stub: sinon.SinonStub, callIndex: number): null | string => requestOf(stub, callIndex).headers.get('idempotency-key');

const APPLY_PATH = `/budget-advisor/recommendations/${REC_ID}/apply/`;
const DISMISS_PATH = `/budget-advisor/recommendations/${REC_ID}/dismiss/`;
const READ_PATH = `/budget-advisor/recommendations/${REC_ID}/`;

const wrote = (stub: sinon.SinonStub): boolean =>
    pathsOf(stub).some(path => path === APPLY_PATH || path === DISMISS_PATH);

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

        it('prints the refusal when the advisor is off for the company, as an API error', async () => {
            fetchStub = mockFetchFailure(
                { errors: [{ error_code: 'budget_advisor_not_enabled_error', message: 'Budget advisor is not enabled for this company' }] },
                { status: 404 },
            );

            const { error } = await runCommand('asa budget-advisor summary');

            expect(error?.message).to.contain('Budget advisor is not enabled for this company');
            expect(error?.oclif?.exit).to.equal(4);
        });

        it('refuses the EU region before any request', async () => {
            fetchStub = mockFetch([SUMMARY]);
            process.env.ADAPTY_REGION = 'eu';

            try {
                const { error } = await runCommand('asa budget-advisor summary');

                expect(error?.oclif?.exit).to.equal(2);
                expect(fetchStub.called).to.equal(false);
            } finally {
                delete process.env.ADAPTY_REGION;
            }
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

        it('shows the receiver of a move in its own currency, not the donor\'s', async () => {
            const crossCurrency = {
                ...MOVE,
                card: { ...MOVE.card, campaigns: [DONOR_ROW, { ...RECEIVER_ROW, currency: 'USD' }] },
                is_applicable: false,
                not_applicable_reason: 'cross_currency',
            };

            fetchStub = mockFetch([{ data: [crossCurrency] }]);

            const { stdout } = await runCommand('asa budget-advisor list');

            expect(stdout).to.contain('From: Weak DE (222): 80.00 -> 64.00 EUR');
            expect(stdout).to.contain('To: Strong DE (333): 100.00 -> 120.00 USD');
            expect(stdout).to.contain('the two campaigns budget in different currencies (EUR and USD)');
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
        it('reads one recommendation and prints its reasons, facts, managers, last action, follow-ups and pinned commands', async () => {
            fetchStub = mockFetch([detail(ADD, { followup_3d: FOLLOWUP_3D, last_action: ACTION })]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: READ_PATH, stub: fetchStub });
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
            expect(stdout).to.contain(`Apply: adapty asa budget-advisor apply ${REC_ID} --variant step_20 ${PIN}`);
            expect(stdout).to.contain(`Dismiss: adapty asa budget-advisor dismiss ${REC_ID} --reason <reason> ${PIN}`);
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
            expect(check.stdout).to.contain('no campaign of the app to move its money to; $450 a month below the average');
            expect(check.stdout).to.contain('Managed by: a budget rule "Night cut"');
            expect(check.stdout).to.contain('Keyword rule templates: 1');
            expect(check.stdout).to.not.contain('Apply:');
            expect(check.stdout).to.not.contain('Day 3');
            expect(JSON.parse(json.stdout)).to.deep.equal(checkDetail);
        });

        it('explains campaigns judged by a cost-per-install target in installs and spend above the target', async () => {
            const early = {
                ...ADD,
                card: {
                    add: [],
                    campaigns: [CPA_ROW],
                    check: [],
                    early: [{
                        campaign_id: '123456789',
                        paid: 6,
                        paid_at_benchmark: 12.4,
                        paid_expected: 9.1,
                        trials: 0,
                        trials_open: 0,
                        verdict: 'too_little_data',
                    }],
                    move: [],
                },
                confidence: null,
                is_applicable: false,
                kind: 'early',
                not_applicable_reason: 'advice_only',
                variants: [],
            };

            const move = {
                ...MOVE,
                card: {
                    ...MOVE.card,
                    campaigns: [{ ...DONOR_ROW, yardstick: CPA_YARDSTICK }, RECEIVER_ROW],
                    move: [{ ...MOVE.card.move[0], installs_month: { high: 40, low: 10, mid: 25 }, why: { countries: [], countries_total: 0, type: 'Generic' } }],
                },
            };

            const check = {
                ...CHECK,
                card: {
                    ...CHECK.card,
                    campaigns: [{ ...ROW, yardstick: CPA_YARDSTICK }],
                    check: [{ campaign_id: '123456789', gap_month_usd: 450, suggested_daily_budget: 64.5, why: { countries: [], countries_total: 0, type: 'Generic' } }],
                },
            };

            fetchStub = mockFetch([detail(early), detail(move), detail(check)]);

            const earlyView = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const moveView = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const checkView = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(earlyView.stdout).to.contain('Why: judged by a cost-per-install target, too early: fewer than 10 installs; installs 6 '
                + '(expected 9.10, at the average 12.40); verdict too_little_data');

            expect(earlyView.stdout).to.not.contain('paying users');
            expect(earlyView.stdout).to.contain('installs 31, cost per install $4.03 (index 0.62 against the target)');
            expect(moveView.stdout).to.contain('it spent $900 a month more than its installs are worth at the target cost per install');
            expect(moveView.stdout).to.not.contain('below the average');
            expect(moveView.stdout).to.contain('Installs a month: 25 (10-40) more');
            expect(checkView.stdout).to.contain('it spent $450 a month more than its installs are worth at the target cost per install');
            expect(checkView.stdout).to.contain('Suggested daily budget: 64.5 USD');
        });

        it('measures the gap of a campaign under a CPP or ROAS target against the average, as the server does', async () => {
            const cppCheck = {
                ...CHECK,
                card: { ...CHECK.card, campaigns: [{ ...ROW, yardstick: { ...CPA_YARDSTICK, metric: 'cpp', value: 20 } }] },
            };

            fetchStub = mockFetch([detail(cppCheck)]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain('$450 a month below the average');
            expect(stdout).to.not.contain('client target');
        });

        it('names the unfinished apply in the apply command it offers', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial' } })]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain(`Apply: adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id}`);
        });

        it('offers no dismissal while an apply is in flight', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, status: 'applying' } })]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain('Apply:');
            expect(stdout).to.not.contain('Dismiss:');
        });

        it('refuses a bad ID before the network', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            const { error } = await runCommand('asa budget-advisor get nope');

            expect(error?.oclif?.exit).to.equal(2);
            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('apply', () => {
        it('applies the named variant with the confirmed version and a key it announces first', async () => {
            fetchStub = mockFetch([detail(ADD), APPLIED]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, APPLY_PATH]);
            expect(sentBody(fetchStub, 1)).to.deep.equal({ refreshed_at: REFRESHED_AT, variant_id: 'step_20' });

            const key = keyOf(fetchStub, 1);

            expect(key).to.match(/^[\da-f-]{36}$/);
            expect(stderr).to.contain(`Sending with the idempotency key ${key}. If the answer is lost, repeat within ten minutes:`);
            expect(stderr).to.contain(`adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key ${key} --yes`);
            expect(stdout).to.contain('Applied in Apple Ads.');
            expect(stdout).to.contain('Generic US (123456789), receiver: 100.00 -> 120.00 USD, applied');
            expect(stdout).to.contain(`Results on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('refuses --yes that does not name the version and the amount, with the preview and the command that does', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            const noVersion = await runCommand(`asa budget-advisor apply ${REC_ID} --variant step_20 --yes`);
            const noAmount = await runCommand(`asa budget-advisor apply ${REC_ID} ${PIN} --yes`);

            for (const { error, stderr } of [noVersion, noAmount]) {
                expect(error?.oclif?.exit).to.equal(2);
                expect(error?.message).to.contain(`adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
                expect(unwrap(stderr)).to.contain('Generic US (123456789) daily budget 100.00 -> 120.00 USD (+20%), with no rules');
                expect(unwrap(stderr)).to.contain(`"refreshed_at": "${REFRESHED_AT}"`);
            }

            expect(wrote(fetchStub)).to.equal(false);
        });

        it('sends nothing when the advice was issued again since the confirmed version, and says what it would do now', async () => {
            fetchStub = mockFetch([detail(ADD_REISSUED)]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.oclif?.exit).to.equal(4);
            expect(unwrap(error?.message ?? '')).to.contain(`issued again since the version you confirmed (${REFRESHED_AT}); it is now ${REISSUED_AT}`);
            expect(unwrap(error?.message ?? '')).to.contain('daily budget 100.00 -> 120.00 USD (+20%)');
            expect(error?.message).to.contain(`adapty asa budget-advisor apply ${REC_ID} --variant step_20 --refreshed-at ${REISSUED_AT} --yes`);
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('tells a re-issue a microsecond later from the confirmed version', async () => {
            fetchStub = mockFetch([detail({ ...ADD, refreshed_at: '2026-12-09T09:31:12.345679Z' })]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.oclif?.exit).to.equal(4);
            expect(error?.message).to.contain('it is now 2026-12-09T09:31:12.345679Z');
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('carries the server code and the new version under --json when the version changed', async () => {
            fetchStub = mockFetch([detail(ADD_REISSUED)]);

            const { stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes --json`);
            const answer = JSON.parse(stdout) as { error: { code: string; data: unknown } };

            expect(answer.error.code).to.equal('budget_advisor_recommendation_not_open_error');
            expect(answer.error.data).to.deep.equal({ refreshed_at: REISSUED_AT });
        });

        it('sends an own budget or another variant, and the rules asked for', async () => {
            fetchStub = mockFetch([detail(ADD), APPLIED, detail(ADD), APPLIED]);

            await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 135.50 --insurance ${PIN} --yes`);
            await runCommand(`asa budget-advisor apply ${REC_ID} --variant step_40 --season-return ${PIN} --yes --idempotency-key k-1`);

            expect(sentBody(fetchStub, 1)).to.deep.equal({ daily_budget: '135.50', insurance: true, refreshed_at: REFRESHED_AT });
            expect(sentBody(fetchStub, 3)).to.deep.equal({ refreshed_at: REFRESHED_AT, season_return: true, variant_id: 'step_40' });
            expect(keyOf(fetchStub, 3)).to.equal('k-1');
        });

        it('keeps the caller\'s own key in the command that confirms, quoted, and sends under it', async () => {
            fetchStub = mockFetch([detail(ADD), detail(ADD), APPLIED]);

            const preview = await runCommand(`asa budget-advisor apply ${REC_ID} --idempotency-key "release 42" --json`);
            const { error } = JSON.parse(preview.stdout) as { error: { message: string } };
            const confirm = `adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key 'release 42' --yes`;

            expect(error.message).to.contain(confirm);

            const sent = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key "release 42" --yes`);

            expect(keyOf(fetchStub, 2)).to.equal('release 42');
            expect(sent.stderr).to.contain(`Sending with the idempotency key release 42.`);
            expect(sent.stderr).to.contain(confirm);
        });

        it('prints the rules it created and the warning above +40%', async () => {
            fetchStub = mockFetch([detail(ADD), {
                ...APPLIED,
                action: {
                    ...ACTION,
                    legs: [{ ...ACTION.legs[0], daily_budget_after: '160.00' }],
                    rules: [{ ends_on: '2026-12-08', role: 'revert', rule_id: GROUP_UUID }],
                },
                rules: { reason: null, rule_ids: [GROUP_UUID], status: 'created' },
                warnings: ['above_step_max'],
            }]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 160 --insurance ${PIN} --yes`);

            expect(stdout).to.contain('Rules created: revert until 2026-12-08');
            expect(unwrap(stderr)).to.contain('The raise is above +40% of the budget before it: it is applied');
        });

        it('previews a move with both campaigns, each in its own currency', async () => {
            const crossDetail = detail({ ...MOVE, card: { ...MOVE.card, campaigns: [DONOR_ROW, { ...RECEIVER_ROW, currency: 'USD' }] } });

            fetchStub = mockFetch([detail(MOVE), crossDetail]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --json`);
            const cross = await runCommand(`asa budget-advisor apply ${REC_ID} --json`);
            const { error } = JSON.parse(stdout) as { error: { code: string; message: string } };

            expect(unwrap(stderr)).to.contain('Weak DE (222) 80.00 -> 64.00 EUR, then Strong DE (333) 100.00 EUR -> 120.00 EUR');
            expect(unwrap(stderr)).to.contain('"variant_id": "move"');
            expect(error.code).to.equal('confirm_required');
            expect(error.message).to.contain(`adapty asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);
            expect(unwrap(cross.stderr)).to.contain('then Strong DE (333) 100.00 USD -> 120.00 USD');
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('tells a receiver Apple refused from one whose answer was lost on a half-done move (207)', async () => {
            const partial = (outcome: string, errorCode: string, warnings: string[] = []) => ({
                ...APPLIED,
                action: {
                    ...ACTION,
                    kind: 'move',
                    legs: [
                        { ...ACTION.legs[0], currency: 'EUR', daily_budget_after: '64.00', daily_budget_before: '80.00', role: 'donor' },
                        { ...ACTION.legs[0], campaign_internal_id: RECEIVER_UUID, currency: 'EUR', error_code: errorCode, outcome },
                    ],
                    status: 'partial',
                },
                errors: [{ campaign_internal_id: RECEIVER_UUID, error_code: errorCode }],
                outcome: 'partial',
                recommendation: { ...MOVE, status: 'partial' },
                warnings,
            });

            const unknown = partial('unknown', 'write_unknown');
            const refused = partial('refused', 'INVALID_BUDGET', ['above_step_max']);
            const MOVE_PIN = `--variant move ${PIN}`;

            fetchStub = mockFetchSteps([
                { body: detail(MOVE) },
                { body: unknown, status: 207 },
                { body: detail(MOVE) },
                { body: refused, status: 207 },
                { body: detail(MOVE) },
                { body: unknown, status: 207 },
            ]);

            const lost = await runCommand(`asa budget-advisor apply ${REC_ID} ${MOVE_PIN} --yes`);
            const apple = await runCommand(`asa budget-advisor apply ${REC_ID} ${MOVE_PIN} --yes`);
            const json = await runCommand(`asa budget-advisor apply ${REC_ID} ${MOVE_PIN} --yes --json`);

            expect(lost.error).to.equal(undefined);
            expect(lost.stdout).to.contain('Weak DE (222), donor: 80.00 -> 64.00 EUR, applied');
            expect(lost.stdout).to.contain('Strong DE (333), receiver: 100.00 -> 120.00 EUR, unknown');
            expect(unwrap(lost.stderr)).to.contain('Half done, or done');
            expect(unwrap(lost.stderr)).to.contain('its budget may have changed');
            expect(unwrap(lost.stderr)).to.not.contain('unchanged');

            expect(apple.stdout).to.contain('Strong DE (333), receiver: 100.00 -> 120.00 EUR, refused by Apple (INVALID_BUDGET)');
            expect(unwrap(apple.stderr)).to.contain('Apple refused the one that receives (INVALID_BUDGET), so its budget is unchanged');
            expect(unwrap(apple.stderr)).to.contain(`adapty asa budget-advisor apply ${REC_ID} --resume ${ACTION.action_id}\` (without --idempotency-key)`);
            expect(unwrap(apple.stderr)).to.contain('The planned raise of the campaign that receives is above +40% of its budget; it is not applied.');
            expect(unwrap(apple.stderr)).to.not.contain('it is applied');

            expect(JSON.parse(json.stdout)).to.deep.equal(unknown);
        });

        it('does not send a confirmed new apply over an apply left unfinished since, and names that apply', async () => {
            // Between the preview and the copied command another call started step_20 with insurance, and lost Apple's
            // answer: a run of the copied command would finish it, insurance rules included
            const unfinished = detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial' } });

            fetchStub = mockFetch([unfinished, unfinished, unfinished, APPLIED]);

            const sameAmount = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
            const otherAmount = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 180.00 ${PIN} --yes --json`);

            expect(sameAmount.error?.oclif?.exit).to.equal(4);
            expect(sameAmount.error?.message).to.contain('An apply of this recommendation is unfinished, at step_20 (120.00 USD).');
            expect(unwrap(sameAmount.error?.message ?? '')).to.contain(`Finish the unfinished apply ${ACTION.action_id} (started 2026-12-01T10:00:00Z via cli, status partial)`);
            expect(sameAmount.error?.message).to.contain('Your command confirms a new apply, and the server would finish that one instead');
            expect(unwrap(sameAmount.error?.message ?? '')).to.contain('creates the rule set that apply asked for (insurance, season return or none), which the service does not show');
            expect(sameAmount.error?.message).to.contain(`${STEP_20} --resume ${ACTION.action_id} --yes`);

            type Refusal = { error: { code: string; data: unknown; message: string } };
            const { error } = JSON.parse(otherAmount.stdout) as Refusal;

            expect(error.code).to.equal('budget_advisor_apply_unfinished_error');
            expect(error.data).to.deep.equal({ unfinished_action_id: ACTION.action_id });
            expect(error.message).to.contain(`${STEP_20} --resume ${ACTION.action_id} --yes`);
            expect(wrote(fetchStub)).to.equal(false);

            const resumed = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --yes`);

            expect(resumed.error).to.equal(undefined);
            expect(sentBody(fetchStub, 3)).to.deep.equal({ refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
        });

        it('previews the finish of an unfinished apply with the apply it finishes, and the same amount given another way', async () => {
            const custom = detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial', variant: 'custom' } });
            const step = detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, status: 'applying' } });

            fetchStub = mockFetch([custom, step, APPLIED]);

            const preview = await runCommand(`asa budget-advisor apply ${REC_ID}`);
            const sameValue = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 120.00 ${PIN} --resume ${ACTION.action_id} --yes`);

            expect(unwrap(preview.error?.message ?? '')).to.contain(`Finish the unfinished apply ${ACTION.action_id} (started 2026-12-01T10:00:00Z via cli, status partial)`);
            expect(unwrap(preview.error?.message ?? '')).to.contain('which the service does not show; only if it asked for none does it create no rules');
            expect(preview.error?.message).to.contain(`--daily-budget 120.00 ${PIN} --resume ${ACTION.action_id} --yes`);
            expect(sameValue.error).to.equal(undefined);
            expect(sentBody(fetchStub, 2)).to.deep.equal({ daily_budget: '120.00', refreshed_at: REFRESHED_AT });
        });

        it('refuses another budget for an unfinished apply, and a resume of an apply that is no longer unfinished', async () => {
            const unfinished = detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, status: 'applying', variant: 'step_40' } });
            const other = '990e8400-e29b-41d4-a716-446655440099';

            fetchStub = mockFetch([
                detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, legs: [{ ...ACTION.legs[0], daily_budget_after: '140.00' }], status: 'applying', variant: 'step_40' } }),
                unfinished,
                detail(ADD),
            ]);

            const otherBudget = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --yes`);
            const otherApply = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${other} --yes`);
            const finished = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --yes`);

            expect(otherBudget.error?.oclif?.exit).to.equal(4);
            expect(unwrap(otherBudget.error?.message ?? '')).to.contain('It is finished only at its own budget, not at the one asked');
            expect(otherBudget.error?.message).to.contain(`--variant step_40 ${PIN} --resume ${ACTION.action_id} --yes`);
            expect(otherApply.error?.oclif?.exit).to.equal(4);
            expect(otherApply.error?.message).to.contain(`The apply you confirmed to finish (${other}) is not the unfinished apply`);
            expect(finished.error?.oclif?.exit).to.equal(4);
            expect(finished.error?.message).to.contain(`As it is now it would do: Apply the budget advisor raise`);
            expect(finished.error?.message).to.contain(`apply ${REC_ID} ${STEP_20} --yes`);
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('says Apple refused and that nothing changed on a 400', async () => {
            fetchStub = mockFetchSteps([
                { body: detail(ADD) },
                { body: { errors: [{ apple_error_code: 'INVALID_DAILY_BUDGET', campaign_internal_id: CAMPAIGN_UUID }] }, status: 400 },
            ]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.oclif?.exit).to.equal(4);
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

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.message).to.contain('The recommendation is not open');
            expect(error?.oclif?.exit).to.equal(4);
        });

        it('says the outcome is unknown when the answer is cut short', async () => {
            fetchStub = mockFetchSteps([{ body: detail(ADD) }, { body: { outcome: 'applied' } }]);

            const { error, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.oclif?.exit).to.equal(4);
            expect(error?.message).to.contain('Whether the change was made is unknown');
            expect(stdout).to.not.contain('Applied in Apple Ads.');
        });

        it('notes a replay and does not claim a fresh apply', async () => {
            fetchStub = mockFetchSteps([{ body: detail(ADD) }, { body: APPLIED, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(stdout).to.contain('Already applied earlier — showing the stored result.');
            expect(stdout).to.not.contain('Applied in Apple Ads.');
        });

        it('sends a repeat under the same key even when the advice is applied by now, for the server to replay', async () => {
            const applied = detail({ ...ADD, resolved_at: '2026-12-01T10:00:03Z', status: 'applied' }, { last_action: ACTION });

            fetchStub = mockFetchSteps([{ body: applied }, { body: APPLIED, headers: { 'Idempotency-Replayed': 'true' } }]);

            const { error, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key k-1 --yes`);

            expect(error).to.equal(undefined);
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, APPLY_PATH]);
            expect(keyOf(fetchStub, 1)).to.equal('k-1');
            expect(sentBody(fetchStub, 1)).to.deep.equal({ refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
            expect(stdout).to.contain('Already applied earlier — showing the stored result.');
        });

        it('sends no apply for advice only, closed advice, managed budgets, a variant not offered or rules on a move', async () => {
            fetchStub = mockFetch([
                detail(CHECK),
                detail({ ...ADD, closed_reason: 'ttl', status: 'expired' }),
                detail(ADD, { managed_by: [{ campaign_internal_id: CAMPAIGN_UUID, kind: 'budget_autopilot' }] }),
                detail(MOVE),
                detail(MOVE),
                detail({ ...MOVE, is_applicable: false, not_applicable_reason: 'cross_currency' }),
            ]);

            const check = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
            const closed = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
            const managed = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
            const variant = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes --json`);
            const insurance = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move --insurance ${PIN} --yes`);
            const cross = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes --json`);

            expect(check.error?.message).to.contain('a check recommendation is advice only');
            expect(check.error?.oclif?.exit).to.equal(4);
            expect(closed.error?.message).to.contain('The recommendation is expired (ttl)');
            expect(closed.error?.oclif?.exit).to.equal(4);
            expect(managed.error?.message).to.contain('also managed by the budget autopilot');

            const offered = JSON.parse(variant.stdout) as { error: { code: string; message: string } };

            expect(offered.error.code).to.equal('budget_advisor_variant_not_offered_error');
            expect(offered.error.message).to.contain('does not offer step_20; it offers move');
            expect(insurance.error?.message).to.contain('go only with a raise');
            expect((JSON.parse(cross.stdout) as { error: { code: string } }).error.code).to.equal('budget_advisor_not_applicable_error');
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('asks for a variant when the advice names none', async () => {
            const noStep = { ...ADD, card: { ...ADD.card, add: [] } };

            fetchStub = mockFetch([detail(noStep)]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID}`);

            expect(error?.oclif?.exit).to.equal(2);
            expect(error?.message).to.contain('Pass --variant (step_20, step_40) or --daily-budget');
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            for (const amount of ['10.555', '0', '-5', '1e3']) {
                const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget=${amount} --yes`);

                expect(error?.message, amount).to.contain('at most two decimals');
                expect(error?.oclif?.exit, amount).to.equal(2);
            }

            for (const command of [
                'asa budget-advisor apply nope --yes',
                `asa budget-advisor apply ${REC_ID} --daily-budget 120 --variant step_20 --yes`,
                `asa budget-advisor apply ${REC_ID} --insurance --season-return --yes`,
                `asa budget-advisor apply ${REC_ID} --variant custom --yes`,
                `asa budget-advisor apply ${REC_ID} --refreshed-at yesterday --yes`,
                `asa budget-advisor apply ${REC_ID} --refreshed-at 2026-12-09T09:31:12 --yes`,
                `asa budget-advisor apply ${REC_ID} --resume nope --yes`,
            ]) {
                const { error } = await runCommand(command);

                expect(error?.oclif?.exit, command).to.equal(2);
            }

            expect(fetchStub.called).to.equal(false);
        });
    });

    describe('dismiss', () => {
        it('reads the recommendation and posts the reason, the comment and the confirmed version with the key', async () => {
            fetchStub = mockFetch([detail(ADD), { ...ADD, status: 'dismissed' }]);

            const { stdout } = await runCommand(
                `asa budget-advisor dismiss ${REC_ID} --reason no_budget --comment "Not this month" ${PIN} --yes --idempotency-key k-2`,
            );

            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, DISMISS_PATH]);
            expect(keyOf(fetchStub, 1)).to.equal('k-2');
            expect(sentBody(fetchStub, 1)).to.deep.equal({ comment: 'Not this month', reason: 'no_budget', refreshed_at: REFRESHED_AT });
            expect(stdout).to.contain('Dismissed (no_budget). The same advice is not shown again for 14 days.');
            expect(stdout).to.contain(`on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('asks first under --json, says the cut of a half-done move stays, and gives the command that confirms it', async () => {
            fetchStub = mockFetch([detail({ ...MOVE, status: 'partial' })]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason disagree --comment "It's seasonal" --json`);
            const { error } = JSON.parse(stdout) as { error: { message: string } };

            expect(unwrap(stderr)).to.contain('the cut already made stays');
            expect(error.message).to.contain(`adapty asa budget-advisor dismiss ${REC_ID} --reason disagree ${PIN} --comment 'It'\\''s seasonal' --yes`);
            expect(fetchStub.callCount).to.equal(1);
        });

        it('sends nothing while an apply is in flight, for closed advice, or for a version issued again since', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'applying' }), detail({ ...ADD, status: 'applied' }), detail(ADD_REISSUED)]);

            const applying = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const closed = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const changed = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(applying.error?.oclif?.exit).to.equal(4);
            expect(applying.error?.message).to.contain('An apply of this recommendation is in flight (status applying)');
            expect(closed.error?.message).to.contain('already applied');
            expect(changed.error?.oclif?.exit).to.equal(4);
            expect(changed.error?.message).to.contain(`dismiss ${REC_ID} --reason other --refreshed-at ${REISSUED_AT}`);
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('sends a repeat under the same key even when the advice is dismissed by now', async () => {
            fetchStub = mockFetchSteps([
                { body: detail({ ...ADD, status: 'dismissed' }) },
                { body: { ...ADD, status: 'dismissed' }, headers: { 'Idempotency-Replayed': 'true' } },
            ]);

            const { error, stdout } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --idempotency-key k-2 --yes`);

            expect(error).to.equal(undefined);
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, DISMISS_PATH]);
            expect(stdout).to.contain('Already applied earlier — showing the stored result.');
        });

        it('keeps the caller\'s own key in the command that confirms, quoted', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            const { stdout } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other --idempotency-key "release 42" --json`);
            const { error } = JSON.parse(stdout) as { error: { message: string } };

            expect(error.message).to.contain(`dismiss ${REC_ID} --reason other ${PIN} --idempotency-key 'release 42' --yes`);
        });

        it('reports what the answer says, and an error for an answer cut short', async () => {
            fetchStub = mockFetchSteps([{ body: detail(ADD) }, { body: { ...ADD, status: 'expired' } }]);

            const other = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(other.stdout).to.contain('The recommendation is expired.');
            expect(other.stdout).to.not.contain('Dismissed');

            restoreFetch(fetchStub);

            fetchStub = sinon.stub(globalThis, 'fetch');
            fetchStub.onCall(0).resolves(new Response(JSON.stringify(detail(ADD)), { headers: { 'content-type': 'application/json' } }));
            fetchStub.onCall(1).resolves(new Response('{"recommendation":', { headers: { 'content-type': 'application/json' } }));

            const cut = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(cut.error?.oclif?.exit).to.equal(4);
            expect(cut.error?.message).to.contain('Whether the change was made is unknown');
            expect(cut.stdout).to.not.contain('Dismissed');
        });

        it('counts the comment in characters, as the server does', async () => {
            fetchStub = mockFetch([detail(ADD), { ...ADD, status: 'dismissed' }]);

            const fits = await runCommand(['asa', 'budget-advisor', 'dismiss', REC_ID, '--reason', 'other', '--comment', '😀'.repeat(500), '--refreshed-at', REFRESHED_AT, '--yes']);

            expect(fits.error).to.equal(undefined);
            expect(sentBody(fetchStub, 1).comment).to.equal('😀'.repeat(500));

            const long = await runCommand(['asa', 'budget-advisor', 'dismiss', REC_ID, '--reason', 'other', '--comment', '😀'.repeat(501), '--yes']);

            expect(long.error?.oclif?.exit).to.equal(2);
            expect(long.error?.message).to.contain('is 501 characters long');
            expect(fetchStub.callCount).to.equal(2);
        });

        it('refuses bad input before the network', async () => {
            fetchStub = mockFetch([detail(ADD)]);

            for (const command of [
                `asa budget-advisor dismiss ${REC_ID} --yes`,
                `asa budget-advisor dismiss ${REC_ID} --reason bored --yes`,
                'asa budget-advisor dismiss nope --reason other --yes',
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
