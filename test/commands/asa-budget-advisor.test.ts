import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

import {
    ACTION,
    ADD,
    ADD_PREVIEW,
    ADD_REISSUED,
    APPLIED,
    CAMPAIGN_UUID,
    CHECK,
    CPA_ROW,
    CPA_YARDSTICK,
    detail,
    DONOR_ROW,
    FOLLOWUP_3D,
    GROUP_UUID,
    INSURANCE_RULES,
    JOURNAL_PAGE,
    MOVE,
    MOVE_PREVIEW,
    preview,
    previewLeg,
    REC_ID,
    RECEIVER_ROW,
    RECEIVER_UUID,
    REFRESHED_AT,
    REISSUED_AT,
    ROW,
    SUMMARY,
} from '../helpers/budget-advisor.js';
import {
    ASA_API_BASE,
    assertFetch,
    mockFetch,
    mockFetchFailure,
    mockFetchSteps,
    requestOf,
    restoreFetch,
} from '../helpers/mock-fetch.js';
import { useStreams } from '../helpers/retention-messaging.js';

const PIN = `--refreshed-at ${REFRESHED_AT}`;
const STEP_20 = `--variant step_20 ${PIN}`;

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const sentBody = (stub: sinon.SinonStub, callIndex: number): Record<string, unknown> =>
    JSON.parse(requestOf(stub, callIndex).body ?? '{}') as Record<string, unknown>;

const pathsOf = (stub: sinon.SinonStub): string[] =>
    stub.getCalls().map((_, i) => requestOf(stub, i).url.replace(ASA_API_BASE, ''));

const keyOf = (stub: sinon.SinonStub, callIndex: number): null | string => requestOf(stub, callIndex).headers.get('idempotency-key');

const APPLY_PATH = `/budget-advisor/recommendations/${REC_ID}/apply/`;
const PREVIEW_PATH = `/budget-advisor/recommendations/${REC_ID}/apply/preview/`;
const DISMISS_PATH = `/budget-advisor/recommendations/${REC_ID}/dismiss/`;
const READ_PATH = `/budget-advisor/recommendations/${REC_ID}/`;

const wrote = (stub: sinon.SinonStub): boolean =>
    pathsOf(stub).some(path => path === APPLY_PATH || path === DISMISS_PATH);

/** A person at a terminal who types `typed` at the question. */
const atTerminal = async <T>(typed: string, body: () => Promise<T>): Promise<T> => {
    const restore = useStreams({ terminal: true, typed });

    try {
        return await body();
    } finally {
        restore();
    }
};

/** The card after another call started step_20 and lost Apple's answer: the apply is unfinished at 120. */
const UNFINISHED = detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial' } });

/** A card that says an apply is unfinished but names none: the service lost the action it should carry. */
const NAMELESS = detail({ ...MOVE, status: 'partial' }, { last_action: null });

const HALF_DONE_MOVE = detail(
    { ...MOVE, status: 'partial' },
    { last_action: { ...ACTION, kind: 'move', legs: [{ ...ACTION.legs[0], role: 'donor' }], status: 'partial', variant: 'move' } },
);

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

        it('names the unfinished apply in the dismiss command it offers for a half-done move', async () => {
            fetchStub = mockFetch([HALF_DONE_MOVE]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain(`Dismiss: adapty asa budget-advisor dismiss ${REC_ID} --reason <reason> ${PIN} --abandon ${ACTION.action_id}`);
        });

        it('offers no dismissal while an apply is in flight', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, status: 'applying' } })]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain('Apply:');
            expect(stdout).to.not.contain('Dismiss:');
        });

        it('offers neither apply nor dismiss for a card that says an apply is unfinished but names none', async () => {
            fetchStub = mockFetch([NAMELESS]);

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);

            expect(stdout).to.contain('An apply is unfinished, but the service did not name it: apply and dismiss wait until it does.');
            expect(stdout).to.not.contain('Apply:');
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
            expect(sentBody(fetchStub, 1)).to.deep.equal({ expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });

            const key = keyOf(fetchStub, 1);

            expect(key).to.match(/^[\da-f-]{36}$/);
            expect(stderr).to.contain(`Sending with the idempotency key ${key}. If no answer comes back at all, repeat within ten minutes:`);
            expect(stderr).to.contain(`adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key ${key} --yes`);
            expect(stdout).to.contain('Applied in Apple Ads.');
            expect(stdout).to.contain('Generic US (123456789), receiver: 100.00 -> 120.00 USD, applied');
            expect(stdout).to.contain(`Results on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('refuses --yes that does not name the version and the amount, with the preview and the command that does', async () => {
            fetchStub = mockFetch([detail(ADD), ADD_PREVIEW, detail(ADD), ADD_PREVIEW]);

            const noVersion = await runCommand(`asa budget-advisor apply ${REC_ID} --variant step_20 --yes`);
            const noAmount = await runCommand(`asa budget-advisor apply ${REC_ID} ${PIN} --yes`);

            for (const { error, stderr } of [noVersion, noAmount]) {
                expect(error?.oclif?.exit).to.equal(2);
                expect(error?.message).to.contain(`adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
                expect(unwrap(stderr)).to.contain('Generic US (123456789) daily budget 100.00 -> 120.00 USD (+20%), with no rules');
                expect(unwrap(stderr)).to.contain(`"refreshed_at": "${REFRESHED_AT}"`);
            }

            // The budgets shown are the server's answer for the very body the apply would send
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, PREVIEW_PATH, READ_PATH, PREVIEW_PATH]);
            expect(sentBody(fetchStub, 1)).to.deep.equal({ expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('sends nothing when the advice was issued again since the confirmed version, and says what it would do now', async () => {
            fetchStub = mockFetch([detail(ADD_REISSUED)]);

            const { error } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);

            expect(error?.oclif?.exit).to.equal(4);
            expect(unwrap(error?.message ?? '')).to.contain(`issued again since the version you confirmed (${REFRESHED_AT}); it is now ${REISSUED_AT}`);

            expect(unwrap(error?.message ?? '')).to.contain('As it is now it would apply step_20 (120.00 USD). To see the budgets and '
                + 'rules it sets and confirm them, run:');

            // Without --yes: the command shows the server's budgets for the new version before anything is confirmed
            expect(error?.message).to.match(new RegExp(`adapty asa budget-advisor apply ${REC_ID} --variant step_20 --refreshed-at ${REISSUED_AT}$`));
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

            expect(sentBody(fetchStub, 1)).to.deep.equal({ expected_unfinished_action_id: null, daily_budget: '135.50', insurance: true, refreshed_at: REFRESHED_AT });
            expect(sentBody(fetchStub, 3)).to.deep.equal({ expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT, season_return: true, variant_id: 'step_40' });
            expect(keyOf(fetchStub, 3)).to.equal('k-1');
        });

        it('keeps the caller\'s own key in the command that confirms, quoted, and sends under it', async () => {
            fetchStub = mockFetch([detail(ADD), ADD_PREVIEW, detail(ADD), APPLIED]);

            const asked = await runCommand(`asa budget-advisor apply ${REC_ID} --idempotency-key "release 42" --json`);
            const { error } = JSON.parse(asked.stdout) as { error: { message: string } };
            const confirm = `adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key 'release 42' --yes`;

            expect(error.message).to.contain(confirm);

            const sent = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key "release 42" --yes`);

            expect(keyOf(fetchStub, 3)).to.equal('release 42');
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

        it('shows the budgets the server works out for an own-amount move and for the finish of a half-done one', async () => {
            // The advice moves 80 -> 64 and 50 -> 66; an own 72 for the donor gives the receiver 58, by the server's
            // rule
            const move = { ...MOVE, receiver_daily_budget: '50.00', variants: [{ ...MOVE.variants[0], receiver_daily_budget: '66.00' }] };

            const legs = [
                { ...ACTION.legs[0], currency: 'EUR', daily_budget_after: '72.00', daily_budget_before: '80.00', role: 'donor' },
                { ...ACTION.legs[0], campaign_internal_id: RECEIVER_UUID, currency: 'EUR', daily_budget_after: '58.00', daily_budget_before: '50.00', outcome: 'refused', role: 'receiver' },
            ];

            const half = detail({ ...move, status: 'partial' }, {
                last_action: { ...ACTION, kind: 'move', legs, receiver_campaign_internal_id: RECEIVER_UUID, status: 'partial', variant: 'custom' },
            });

            const ownPreview = preview(
                [previewLeg(CAMPAIGN_UUID, 'donor', 'EUR', '80.00', '72.00'), previewLeg(RECEIVER_UUID, 'receiver', 'EUR', '50.00', '58.00')],
                { variant: 'custom' },
            );

            const finishPreview = preview(
                [previewLeg(CAMPAIGN_UUID, 'donor', 'EUR', '80.00', '72.00', 'applied'), previewLeg(RECEIVER_UUID, 'receiver', 'EUR', '50.00', '58.00')],
                { unfinished_action_id: ACTION.action_id, variant: 'custom' },
            );

            fetchStub = mockFetch([detail(move), ownPreview, half, half, finishPreview]);

            const own = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 72.00 ${PIN} --json`);

            expect(unwrap(own.stderr)).to.contain('Weak DE (222) 80.00 -> 72.00 EUR, then Strong DE (333) 50.00 -> 58.00 EUR');
            expect(sentBody(fetchStub, 1)).to.deep.equal({ daily_budget: '72.00', expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT });

            const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const finish = `apply ${REC_ID} --daily-budget 72.00 ${PIN} --resume ${ACTION.action_id}`;

            expect(stdout).to.contain('Weak DE (222), donor: 80.00 -> 72.00 EUR: already changed; the apply checks it is still there');
            expect(stdout).to.contain('Strong DE (333), receiver: 50.00 -> 58.00 EUR: still to do');
            expect(stdout).to.contain(`Apply: adapty asa budget-advisor ${finish}`);

            const shown = await runCommand(`asa budget-advisor ${finish} --json`);

            expect(unwrap(shown.stderr)).to.contain('Weak DE (222), donor: 80.00 -> 72.00 EUR: already changed');
            expect(unwrap(shown.stderr)).to.contain('Strong DE (333), receiver: 50.00 -> 58.00 EUR: still to do');
            expect(unwrap(shown.stderr)).to.not.contain('66.00 EUR');
            expect(sentBody(fetchStub, 4)).to.include({ expected_unfinished_action_id: ACTION.action_id });
            expect(wrote(fetchStub)).to.equal(false);
        });

        const LOST = 'Apple\'s answer was lost, so it may have changed; the apply reads it at Apple';
        const DONE = 'already changed; the apply checks it is still there';

        // As the journal recorded the leg (get), and as the server's preview settles it for the finish
        for (const [outcome, state, settled, settledState] of [
            [null, 'no answer recorded (that apply stopped or is still running), so it may have changed; the apply reads it at Apple', 'unknown', LOST],
            ['unknown', LOST, 'unknown', LOST],
            ['refused', 'still to do', null, 'still to do'],
            ['not_sent', 'still to do', null, 'still to do'],
            ['applied', DONE, 'applied', DONE],
        ] as const) {
            it(`shows a leg of an apply that stopped with outcome ${outcome}: as recorded in get, as the server settles it in the preview`, async () => {
                const move = { ...MOVE, receiver_daily_budget: '50.00', status: 'applying', variants: [{ ...MOVE.variants[0], receiver_daily_budget: '66.00' }] };

                const legs = [
                    { ...ACTION.legs[0], currency: 'EUR', daily_budget_after: '64.00', daily_budget_before: '80.00', outcome, role: 'donor' },
                    { ...ACTION.legs[0], campaign_internal_id: RECEIVER_UUID, currency: 'EUR', daily_budget_after: '66.00', daily_budget_before: '50.00', outcome: 'not_sent', role: 'receiver' },
                ];

                const stopped = detail(move, {
                    last_action: { ...ACTION, finished_at: null, kind: 'move', legs, receiver_campaign_internal_id: RECEIVER_UUID, status: 'applying', variant: 'move' },
                });

                const finishPreview = preview(
                    [previewLeg(CAMPAIGN_UUID, 'donor', 'EUR', '80.00', '64.00', settled), previewLeg(RECEIVER_UUID, 'receiver', 'EUR', '50.00', '66.00')],
                    { unfinished_action_id: ACTION.action_id, variant: 'move' },
                );

                fetchStub = mockFetch([stopped, stopped, finishPreview]);

                const { stdout } = await runCommand(`asa budget-advisor get ${REC_ID}`);
                const shown = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --resume ${ACTION.action_id} --json`);

                for (const [view, leg] of [[stdout, state], [unwrap(shown.stderr), settledState]] as const) {
                    expect(unwrap(view)).to.contain(`Weak DE (222), donor: 80.00 -> 64.00 EUR: ${leg}`);
                    expect(unwrap(view)).to.contain('Strong DE (333), receiver: 50.00 -> 66.00 EUR: still to do');
                }

                expect(wrote(fetchStub)).to.equal(false);
            });
        }

        it('shows the receiver\'s new budget from the server, also when the card does not carry it', async () => {
            const noReceiver = detail({
                ...MOVE,
                receiver_daily_budget: null,
                variants: [{ ...MOVE.variants[0], receiver_daily_budget: null }],
            });

            fetchStub = mockFetch([noReceiver, MOVE_PREVIEW]);

            const { stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 64.00 ${PIN} --json`);
            const { error } = JSON.parse(stdout) as { error: { code: string; message: string } };

            expect(error.code).to.equal('confirm_required');
            expect(unwrap(error.message)).to.contain('then Strong DE (333) 100.00 -> 120.00 EUR');
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('previews a move with both campaigns, each in its own currency', async () => {
            const crossDetail = detail({ ...MOVE, card: { ...MOVE.card, campaigns: [DONOR_ROW, { ...RECEIVER_ROW, currency: 'USD' }] } });

            const crossPreview = preview(
                [previewLeg(CAMPAIGN_UUID, 'donor', 'EUR', '80.00', '64.00'), previewLeg(RECEIVER_UUID, 'receiver', 'USD', '100.00', '120.00')],
                { variant: 'move' },
            );

            fetchStub = mockFetch([detail(MOVE), MOVE_PREVIEW, crossDetail, crossPreview]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} --json`);
            const cross = await runCommand(`asa budget-advisor apply ${REC_ID} --json`);
            const { error } = JSON.parse(stdout) as { error: { code: string; message: string } };

            expect(unwrap(stderr)).to.contain('Weak DE (222) 80.00 -> 64.00 EUR, then Strong DE (333) 100.00 -> 120.00 EUR');
            expect(unwrap(stderr)).to.contain('"variant_id": "move"');
            expect(error.code).to.equal('confirm_required');
            expect(error.message).to.contain(`adapty asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);
            expect(unwrap(cross.stderr)).to.contain('then Strong DE (333) 100.00 -> 120.00 USD');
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
            expect(unwrap(sameAmount.error?.message ?? '')).to.contain(`it would finish the unfinished apply ${ACTION.action_id} (started 2026-12-01T10:00:00Z via cli, status partial) at step_20 (120.00 USD)`);
            expect(sameAmount.error?.message).to.contain('Your command confirms a new apply, and the server would finish that one instead');
            expect(unwrap(sameAmount.error?.message ?? '')).to.contain('Generic US (123456789), receiver: 100.00 -> 120.00 USD: already changed');

            // The rules that apply asked for are the server's to show: the command without --yes previews them and asks
            expect(unwrap(sameAmount.error?.message ?? '')).to.contain('To see the budgets and rules it sets and confirm them, run:');
            expect(sameAmount.error?.message).to.match(new RegExp(`${STEP_20} --resume ${ACTION.action_id}$`));

            type Refusal = { error: { code: string; data: unknown; message: string } };
            const { error } = JSON.parse(otherAmount.stdout) as Refusal;

            expect(error.code).to.equal('budget_advisor_apply_unfinished_error');
            expect(error.data).to.deep.equal({ unfinished_action_id: ACTION.action_id });
            expect(error.message).to.contain(`${STEP_20} --resume ${ACTION.action_id}`);
            expect(wrote(fetchStub)).to.equal(false);

            const resumed = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --yes`);

            expect(resumed.error).to.equal(undefined);
            expect(sentBody(fetchStub, 3)).to.deep.equal({ expected_unfinished_action_id: ACTION.action_id, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
        });

        it('previews the finish of an unfinished apply with the apply it finishes, and the same amount given another way', async () => {
            const custom = detail({ ...ADD, status: 'partial' }, { last_action: { ...ACTION, status: 'partial', variant: 'custom' } });
            const step = detail({ ...ADD, status: 'applying' }, { last_action: { ...ACTION, status: 'applying' } });

            // The apply it finishes asked for insurance: the server's preview names the rules it will still create
            const finishPreview = { ...ADD_PREVIEW, rules: INSURANCE_RULES, unfinished_action_id: ACTION.action_id, variant: 'custom' };

            fetchStub = mockFetch([custom, finishPreview, step, APPLIED]);

            const asked = await runCommand(`asa budget-advisor apply ${REC_ID}`);
            const sameValue = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 120.00 ${PIN} --resume ${ACTION.action_id} --yes`);

            expect(unwrap(asked.error?.message ?? '')).to.contain(`Finish the unfinished apply ${ACTION.action_id} (started 2026-12-01T10:00:00Z via cli, status partial)`);

            expect(unwrap(asked.error?.message ?? '')).to.contain('With the rules "Budget advisor: campaign 123456789, back to 100.00 if '
                + 'ROAS < 45.0%" (revert, until 2026-12-08); "Budget advisor: campaign 123456789, +20% up to 140.00" (ladder, until 2026-12-08).');

            expect(asked.error?.message).to.contain(`--daily-budget 120.00 ${PIN} --resume ${ACTION.action_id} --yes`);
            expect(sentBody(fetchStub, 1)).to.include({ expected_unfinished_action_id: ACTION.action_id });
            expect(sameValue.error).to.equal(undefined);
            expect(sentBody(fetchStub, 3)).to.deep.equal({ expected_unfinished_action_id: ACTION.action_id, daily_budget: '120.00', refreshed_at: REFRESHED_AT });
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
            expect(otherBudget.error?.message).to.match(new RegExp(`--variant step_40 ${PIN} --resume ${ACTION.action_id}$`));
            expect(otherApply.error?.oclif?.exit).to.equal(4);
            expect(otherApply.error?.message).to.contain(`The apply you confirmed to finish (${other}) is not the unfinished apply`);
            expect(finished.error?.oclif?.exit).to.equal(4);
            expect(finished.error?.message).to.contain('As it is now it would apply step_20 (120.00 USD).');
            expect(finished.error?.message).to.match(new RegExp(`apply ${REC_ID} ${STEP_20}$`));
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('reads the card again after the person answers, and sends nothing when an apply was left unfinished meanwhile', async () => {
            // The reviewer's case: shown a new raise with no rules; while the question waited, another call started
            // step_20 with insurance and lost Apple's answer. Sent now, the server would finish it, rules included
            fetchStub = mockFetch([
                detail(ADD),
                ADD_PREVIEW,
                UNFINISHED,
                detail(ADD),
                ADD_PREVIEW,
                detail(ADD),
                APPLIED,
            ]);

            const late = await atTerminal('y', async () => runCommand(`asa budget-advisor apply ${REC_ID}`));

            expect(late.stderr).to.contain('Apply? [y/N]');
            expect(late.error?.oclif?.exit).to.equal(4);
            expect(late.error?.message).to.contain('Your command confirms a new apply, and the server would finish that one instead');
            expect(late.error?.message).to.contain(`${STEP_20} --resume ${ACTION.action_id}`);
            expect(wrote(fetchStub)).to.equal(false);

            const intime = await atTerminal('y', async () => runCommand(`asa budget-advisor apply ${REC_ID}`));

            expect(intime.error).to.equal(undefined);
            expect(pathsOf(fetchStub).slice(3)).to.deep.equal([READ_PATH, PREVIEW_PATH, READ_PATH, APPLY_PATH]);
            expect(sentBody(fetchStub, 6)).to.deep.equal({ expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
        });

        it('finishes, under a new key, the apply a lost resume went on to, and names it in the body for the server to check', async () => {
            // The lost answer of a resume of ACTION: that call made an apply of its own, unfinished at the same amount
            const next = { ...ACTION, action_id: '220e8400-e29b-41d4-a716-446655440006', created_at: '2026-12-11T10:00:00Z', status: 'partial' };
            const card = detail({ ...ADD, status: 'partial' }, { last_action: next });
            const repeat = `asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --idempotency-key k-7 --yes`;

            fetchStub = mockFetchSteps([{ body: card }, { body: card }, { body: APPLIED }]);

            const stopped = await runCommand(repeat);
            const goOn = `adapty asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${next.action_id}`;

            expect(stopped.error?.oclif?.exit).to.equal(4);
            expect(stopped.error?.message).to.contain(`The apply you confirmed to finish (${ACTION.action_id}) is not the unfinished apply`);
            expect(stopped.error?.message).to.contain(goOn);
            expect(stopped.error?.message).to.not.contain('k-7');
            expect(wrote(fetchStub)).to.equal(false);

            await runCommand(`${goOn.replace('adapty ', '')} --yes`);

            expect(keyOf(fetchStub, 2)).to.not.equal('k-7');
            expect(sentBody(fetchStub, 2)).to.deep.equal({ expected_unfinished_action_id: next.action_id, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
        });

        for (const [write, closed, run] of [
            ['apply', 'applied', `apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --idempotency-key k-8 --yes`],
            ['dismiss', 'dismissed', `dismiss ${REC_ID} --reason other ${PIN} --abandon ${ACTION.action_id} --idempotency-key k-8 --yes`],
        ] as const) {
            it(`prints, for a lost ${write} on a closed card, the repeat that sends the same body under the key`, async () => {
                // The first call finished and closed the card, its answer lost; each repeat's answer is lost again
                const card = detail({ ...ADD, status: closed }, { last_action: { ...ACTION, status: closed } });
                const lost = new TypeError('fetch failed');
                const steps = [card, lost, lost, card, lost, lost];
                let call = 0;

                fetchStub = sinon.stub(globalThis, 'fetch').callsFake(() => {
                    const step = steps[call++];

                    return step instanceof Error
                        ? Promise.reject(step)
                        : Promise.resolve(new Response(JSON.stringify(step), { headers: { 'content-type': 'application/json' } }));
                });

                const first = await runCommand(`asa budget-advisor ${run}`);
                const printed = /repeat within ten minutes:\s+adapty (asa budget-advisor [^\n]+)/.exec(first.stderr)?.[1] ?? '';
                const second = await runCommand(printed);

                expect(first.error?.oclif?.exit).to.equal(5);
                expect(printed).to.contain(`--${write === 'apply' ? 'resume' : 'abandon'} ${ACTION.action_id}`);
                expect(second.error?.oclif?.exit).to.equal(5);

                // Calls 1, 2 and 4, 5 are the writes (the transport sends a lost one once more): one path, key and body
                const writes = [1, 2, 4, 5].map(index => requestOf(fetchStub, index));

                expect(new Set(writes.map(request => request.url))).to.have.length(1);
                expect(new Set(writes.map(request => request.headers.get('idempotency-key')))).to.deep.equal(new Set(['k-8']));
                expect(new Set(writes.map(request => request.body))).to.have.length(1);
                expect(sentBody(fetchStub, 1)).to.include({ expected_unfinished_action_id: ACTION.action_id });
            });
        }

        it('says the card changed after the read when the server finds another unfinished apply than the body names', async () => {
            const changed = 'The unfinished apply of this advice is not the one confirmed (unfinished now: '
                + `${ACTION.action_id}); nothing was changed, read the advice again`;

            fetchStub = mockFetchSteps([
                { body: detail(MOVE) },
                { body: { errors: [{ error_code: 'budget_advisor_unfinished_apply_changed_error', message: changed }] }, status: 409 },
                { body: detail(MOVE) },
                { body: { errors: [{ error_code: 'budget_advisor_unfinished_apply_changed_error', message: changed }] }, status: 409 },
            ]);

            const apply = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);
            const dismiss = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes --json`);

            expect(sentBody(fetchStub, 1)).to.include({ expected_unfinished_action_id: null });
            expect(apply.error?.oclif?.exit).to.equal(4);

            expect(unwrap(apply.error?.message ?? '')).to.contain('The card changed after it was read: nothing was sent to Apple. Read it '
                + `again and confirm what it shows now: adapty asa budget-advisor get ${REC_ID}`);

            expect((JSON.parse(dismiss.stdout) as { error: { code: string } }).error.code).to.equal('budget_advisor_unfinished_apply_changed_error');
            expect(sentBody(fetchStub, 3)).to.include({ expected_unfinished_action_id: null });
        });

        it('writes the ids one way however they were typed, so a repeat goes to the path and body of the first call', async () => {
            const upper = REC_ID.toUpperCase();

            fetchStub = mockFetchSteps([{ body: UNFINISHED }, { body: APPLIED }, { body: UNFINISHED }]);

            // The unfinished apply named in capitals is the one on the card, not a different one
            const resumed = await runCommand(`asa budget-advisor apply ${upper} ${STEP_20} --resume ${ACTION.action_id.toUpperCase()} `
                + '--idempotency-key k-9 --yes');

            expect(resumed.error).to.equal(undefined);
            expect(pathsOf(fetchStub).slice(0, 2)).to.deep.equal([READ_PATH, APPLY_PATH]);
            expect(unwrap(resumed.stderr)).to.contain(`apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --idempotency-key k-9 --yes`);
            expect(resumed.stderr).to.not.contain(upper);

            // A refusal prints the ids as the first call sent them
            const stopped = await runCommand(`asa budget-advisor apply ${upper} ${STEP_20} --idempotency-key k-9 --yes`);

            expect(stopped.error?.message).to.match(new RegExp(`apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id}$`));
            expect(pathsOf(fetchStub)[2]).to.equal(READ_PATH);
        });

        it('sends nothing for a card that says an apply is unfinished but names none', async () => {
            const raise = detail({ ...ADD, status: 'applying' }, { last_action: null });

            fetchStub = mockFetch([NAMELESS, raise]);

            const move = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);
            const json = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes --json`);

            expect(move.error?.oclif?.exit).to.equal(4);

            expect(unwrap(move.error?.message ?? '')).to.contain('The recommendation is partial: an apply changed some of its budgets '
                + 'and did not finish, but the service did not name that apply, so what an apply would finish cannot be shown. '
                + 'Nothing was sent.');

            expect((JSON.parse(json.stdout) as { error: { code: string } }).error.code).to.equal('unfinished_apply_unknown');
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('does not call a raise applied, or not applied, while Apple\'s answer for it is lost (207)', async () => {
            const unknown = {
                ...APPLIED,
                action: {
                    ...ACTION,
                    kind: 'move',
                    legs: [
                        { ...ACTION.legs[0], currency: 'EUR', daily_budget_after: '16.00', daily_budget_before: '20.00', role: 'donor' },
                        {
                            ...ACTION.legs[0],
                            campaign_internal_id: RECEIVER_UUID,
                            currency: 'EUR',
                            daily_budget_after: '36.00',
                            daily_budget_before: '20.00',
                            error_code: 'write_unknown',
                            outcome: 'unknown',
                        },
                    ],
                    status: 'partial',
                },
                errors: [{ campaign_internal_id: RECEIVER_UUID, error_code: 'write_unknown' }],
                outcome: 'partial',
                recommendation: { ...MOVE, status: 'partial' },
                warnings: ['above_step_max'],
            };

            fetchStub = mockFetchSteps([{ body: detail(MOVE) }, { body: unknown, status: 207 }]);

            const { stderr } = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);

            expect(unwrap(stderr)).to.contain('its budget may have changed');

            expect(unwrap(stderr)).to.contain('above +40% of its budget; whether it is applied is not known until the apply that '
                + 'finishes this one reads its budget at Apple');

            expect(unwrap(stderr)).to.not.contain('not applied');
            expect(unwrap(stderr)).to.not.contain(': it is applied');
        });

        it('refuses an answer without a field the view reads in both the human view and --json', async () => {
            const { rules: _rules, ...withoutRules } = ACTION;
            const broken = { ...APPLIED, action: withoutRules };

            fetchStub = mockFetch([detail(ADD), broken, detail(ADD), broken]);

            const human = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes`);
            const json = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --yes --json`);
            const { error } = JSON.parse(json.stdout) as { error: { code: string; message: string } };

            expect(human.error?.oclif?.exit).to.equal(4);
            expect(human.error?.message).to.contain('action.rules is missing or not what the service sends');
            expect(human.error?.message).to.contain('Whether the change was made is unknown');
            expect(error.code).to.equal('malformed_response');
            expect(error.message).to.contain('action.rules');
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

        it('does not offer a repeat after a 5xx of the write, and sends to the card and the journal first', async () => {
            // The service's 503 as it was before it told a lost answer apart: "nothing was changed" even after a write.
            const unavailable = {
                errors: [{
                    error_code: 'budget_advisor_apple_unavailable_error',
                    message: 'Apple did not accept the budget change for now; nothing was changed, try again',
                }],
            };

            fetchStub = mockFetchSteps([
                { body: detail(MOVE) },
                { body: unavailable, headers: { 'Retry-After': '1' }, status: 503 },
                { body: detail(ADD) },
                { body: { errors: [{ error_code: 'internal_error', message: 'Gateway timeout' }] }, status: 504 },
            ]);

            const apply = await runCommand(`asa budget-advisor apply ${REC_ID} --variant move ${PIN} --yes`);
            const dismiss = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(apply.error?.oclif?.exit).to.equal(4);

            const applyMessage = unwrap(apply.error?.message ?? '');

            expect(applyMessage).to.contain('Apple did not take the budget change, or its answer was lost, so a budget may '
                + 'already have changed. The service keeps no record of a call that failed, so a repeat runs the apply again. '
                + `Before any repeat, read the recommendation, which tells whether a budget changed: adapty asa budget-advisor get ${REC_ID}`);

            expect(applyMessage).to.contain('a recommendation still open with no unfinished apply changed nothing');
            expect(applyMessage).not.to.contain('nothing was changed');
            expect(applyMessage).not.to.contain('try again');

            expect(dismiss.error?.oclif?.exit).to.equal(4);

            expect(unwrap(dismiss.error?.message ?? '')).to.contain('Gateway timeout. The service keeps no record of a call that '
                + `failed, so a repeat runs the dismissal again. Before any repeat, read the recommendation: adapty asa budget-advisor get ${REC_ID}`);

            // The 503 named a one-second wait: the write was still sent once, never repeated on its own
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, APPLY_PATH, READ_PATH, DISMISS_PATH]);
        });

        it('names the rules the server says the apply creates, or why it creates none', async () => {
            const insured = { ...ADD_PREVIEW, rules: INSURANCE_RULES };
            const notYours = { ...ADD_PREVIEW, rules_skipped: 'not_the_author', unfinished_action_id: ACTION.action_id };

            fetchStub = mockFetch([detail(ADD), insured, UNFINISHED, notYours]);

            const asked = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --insurance --json`);
            const finish = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --resume ${ACTION.action_id} --insurance --json`);

            expect(unwrap(asked.stderr)).to.contain('Generic US (123456789) daily budget 100.00 -> 120.00 USD (+20%), with the rules '
                + '"Budget advisor: campaign 123456789, back to 100.00 if ROAS < 45.0%" (revert, until 2026-12-08); "Budget advisor: '
                + 'campaign 123456789, +20% up to 140.00" (ladder, until 2026-12-08)');

            expect(sentBody(fetchStub, 1)).to.include({ insurance: true });

            expect(unwrap(finish.stderr)).to.contain('With no rules: the rules asked for are not created, since rules run as the '
                + 'account that asked for them, and that is not you.');

            expect(wrote(fetchStub)).to.equal(false);
        });

        it('stops at the server\'s refusal of the preview, with its code, and sends nothing', async () => {
            const changed = 'The unfinished apply of this advice is not the one confirmed (unfinished now: '
                + `${ACTION.action_id}); nothing was changed, read the advice again`;

            fetchStub = mockFetchSteps([
                { body: detail(ADD) },
                {
                    body: { errors: [{ error_code: 'budget_advisor_daily_budget_out_of_bounds_error', message: 'Daily budget 250 is out of bounds' }] },
                    status: 422,
                },
                { body: detail(ADD) },
                { body: { errors: [{ error_code: 'budget_advisor_unfinished_apply_changed_error', message: changed }] }, status: 409 },
            ]);

            const bounds = await runCommand(`asa budget-advisor apply ${REC_ID} --daily-budget 250 ${PIN} --json`);
            const moved = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20}`);

            expect((JSON.parse(bounds.stdout) as { error: { code: string } }).error.code).to.equal('budget_advisor_daily_budget_out_of_bounds_error');
            expect(moved.error?.oclif?.exit).to.equal(4);
            expect(unwrap(moved.error?.message ?? '')).to.contain('The card changed after it was read: nothing was sent to Apple.');
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, PREVIEW_PATH, READ_PATH, PREVIEW_PATH]);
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

            fetchStub = mockFetchSteps([{ body: applied }, { body: applied }, { body: APPLIED, headers: { 'Idempotency-Replayed': 'true' } }]);

            // Unconfirmed: the server answers a repeat from its first call, so there is no preview to show
            const asked = await runCommand(`asa budget-advisor apply ${REC_ID} --idempotency-key k-1 --json`);

            expect(unwrap(asked.stderr)).to.contain('Repeat the budget advisor apply sent earlier with this key (step_20 (120.00 USD)): '
                + 'the recommendation is applied now, so the server answers from that call, or refuses it.');

            const { error, stdout } = await runCommand(`asa budget-advisor apply ${REC_ID} ${STEP_20} --idempotency-key k-1 --yes`);

            expect(error).to.equal(undefined);
            expect(pathsOf(fetchStub)).to.deep.equal([READ_PATH, READ_PATH, APPLY_PATH]);
            expect(keyOf(fetchStub, 2)).to.equal('k-1');
            expect(sentBody(fetchStub, 2)).to.deep.equal({ expected_unfinished_action_id: null, refreshed_at: REFRESHED_AT, variant_id: 'step_20' });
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
                // November has 30 days: Date.parse would read this as December 1 and the body would carry it as typed
                `asa budget-advisor apply ${REC_ID} --variant step_20 --refreshed-at 2026-11-31T09:31:12.345678Z --yes`,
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
            expect(sentBody(fetchStub, 1)).to.deep.equal({ expected_unfinished_action_id: null, comment: 'Not this month', reason: 'no_budget', refreshed_at: REFRESHED_AT });
            expect(stdout).to.contain('Dismissed (no_budget). The same advice is not shown again for 14 days.');
            expect(stdout).to.contain(`on day 3 and day 7: adapty asa budget-advisor get ${REC_ID}`);
        });

        it('asks first under --json, says the cut of a half-done move stays, and gives the command that confirms it', async () => {
            fetchStub = mockFetch([HALF_DONE_MOVE]);

            const { stderr, stdout } = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason disagree --comment "It's seasonal" --json`);
            const { error } = JSON.parse(stdout) as { error: { message: string } };

            expect(unwrap(stderr)).to.contain('the budgets it changed stay as they are, nothing is reverted');

            expect(error.message).to.contain(`adapty asa budget-advisor dismiss ${REC_ID} --reason disagree ${PIN} --abandon ${ACTION.action_id} `
                + `--comment 'It'\\''s seasonal' --yes`);

            expect(fetchStub.callCount).to.equal(1);
        });

        it('sends nothing while an apply is in flight, for closed advice, or for a version issued again since', async () => {
            fetchStub = mockFetch([detail({ ...ADD, status: 'applying' }), detail({ ...ADD, status: 'applied' }), detail(ADD_REISSUED)]);

            const applying = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const closed = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const changed = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(applying.error?.oclif?.exit).to.equal(4);
            expect(applying.error?.message).to.contain('An apply of this recommendation is in flight, or ended with Apple\'s answer lost');
            expect(closed.error?.message).to.contain('already applied');
            expect(changed.error?.oclif?.exit).to.equal(4);
            expect(changed.error?.message).to.contain(`dismiss ${REC_ID} --reason other --refreshed-at ${REISSUED_AT}`);
            expect(wrote(fetchStub)).to.equal(false);
        });

        it('does not close a move left half done since the preview, and names the apply it would end', async () => {
            // The reviewer's case: the command copied from the preview of an open card, run once a move went half done
            fetchStub = mockFetch([HALF_DONE_MOVE, HALF_DONE_MOVE, HALF_DONE_MOVE, { ...MOVE, status: 'dismissed' }]);

            const copied = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const json = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes --json`);
            const confirm = `dismiss ${REC_ID} --reason other ${PIN} --abandon ${ACTION.action_id} --yes`;

            expect(copied.error?.oclif?.exit).to.equal(4);
            expect(copied.error?.message).to.contain('An apply of this recommendation is unfinished now, and your command does not name it');

            expect(unwrap(copied.error?.message ?? '')).to.contain(`it ends the unfinished apply ${ACTION.action_id} (started `
                + '2026-12-01T10:00:00Z via cli, status partial): the budgets it changed stay as they are');

            expect(copied.error?.message).to.contain(confirm);

            const { error } = JSON.parse(json.stdout) as { error: { code: string; data: unknown } };

            expect(error.code).to.equal('budget_advisor_recommendation_not_open_error');
            expect(error.data).to.deep.equal({ unfinished_action_id: ACTION.action_id });
            expect(wrote(fetchStub)).to.equal(false);

            const named = await runCommand(`asa budget-advisor ${confirm}`);

            expect(named.error).to.equal(undefined);
            expect(sentBody(fetchStub, 3)).to.deep.equal({ expected_unfinished_action_id: ACTION.action_id, reason: 'other', refreshed_at: REFRESHED_AT });
        });

        it('does not close a half-done move whose apply the card does not name, nor take an id in capitals for another', async () => {
            fetchStub = mockFetch([NAMELESS, HALF_DONE_MOVE, { ...MOVE, status: 'dismissed' }]);

            const nameless = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);

            expect(nameless.error?.oclif?.exit).to.equal(4);
            expect(unwrap(nameless.error?.message ?? '')).to.contain('so what a dismissal would end cannot be shown. Nothing was sent.');
            expect(wrote(fetchStub)).to.equal(false);

            const upper = await runCommand(`asa budget-advisor dismiss ${REC_ID.toUpperCase()} --reason other ${PIN} `
                + `--abandon ${ACTION.action_id.toUpperCase()} --yes`);

            expect(upper.error).to.equal(undefined);
            expect(pathsOf(fetchStub)[2]).to.equal(DISMISS_PATH);
        });

        it('refuses to end an apply that is no longer the unfinished one, and reads the card again after the answer', async () => {
            const other = '990e8400-e29b-41d4-a716-446655440099';

            fetchStub = mockFetch([HALF_DONE_MOVE, detail(MOVE), HALF_DONE_MOVE]);

            const gone = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --abandon ${other} --yes`);

            expect(gone.error?.oclif?.exit).to.equal(4);
            expect(gone.error?.message).to.contain(`The apply you confirmed to leave half done (${other}) is not the unfinished apply`);

            // Shown open; while the question waited, a move went half done
            const late = await atTerminal('y', async () => runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other`));

            expect(late.error?.oclif?.exit).to.equal(4);
            expect(late.error?.message).to.contain(`--abandon ${ACTION.action_id} --yes`);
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

        it('promises no day-3 and day-7 results for a move between currencies: the dismissal, get and the journal', async () => {
            const crossCurrency = {
                ...MOVE,
                card: { ...MOVE.card, campaigns: [DONOR_ROW, { ...RECEIVER_ROW, currency: 'USD' }] },
                is_applicable: false,
                not_applicable_reason: 'cross_currency',
            };

            const dismissed = { ...crossCurrency, resolved_at: '2026-12-10T10:00:00Z', status: 'dismissed' };
            const row = { ...DISMISS_ROW, kind: 'move', recommendation_id: REC_ID };

            const after = detail(dismissed);

            fetchStub = mockFetch([detail(crossCurrency), dismissed, after, JOURNAL_PAGE([row]), after]);

            const dismissal = await runCommand(`asa budget-advisor dismiss ${REC_ID} --reason other ${PIN} --yes`);
            const card = await runCommand(`asa budget-advisor get ${REC_ID}`);
            const journal = await runCommand('asa budget-advisor journal --followups');

            expect(dismissal.stdout).to.contain('Dismissed (other).');
            expect(dismissal.stdout).to.not.contain('day 3 and day 7');

            for (const view of [card.stdout, journal.stdout]) {
                expect(view).to.contain('Day 3 and day 7: not counted for a move between campaigns in different currencies');
                expect(view).to.not.contain('not written yet');
            }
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
