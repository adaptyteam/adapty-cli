import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

import { exitCode } from '../../src/cli/errors.js';
import { mockFetch, restoreFetch, TEST_APP_ID } from '../helpers/mock-fetch.js';

const BASE = 'https://api-admin.adapty.io/api/v1/developer';
const FLOW_ID = '0b0c7e9e-3c06-4f7a-9d7e-2f2f6d3c1b11';
const VERSION_ID = '9bcfffcb-46b3-4b67-839a-bc3d00f285b5';
const GOAL = `flow_answer:${FLOW_ID}:goal`;
const AGE = `flow_answer:${FLOW_ID}:age`;
const PLAN = `flow_answer:${FLOW_ID}:plan`;

const outcome = (profiles: number, fields: Record<string, unknown> = {}) => ({
    arpu: profiles === 0 ? null : 0,
    profiles,
    purchase_conversion: profiles === 0 ? null : 0,
    purchasers: 0,
    purchases: 0,
    revenue: 0,
    trial_conversion: profiles === 0 ? null : 0,
    trial_profiles: 0,
    trials: 0,
    ...fields,
});

const CATALOG = {
    data: {
        collect_answers: true,
        flow_id: FLOW_ID,
        flow_version_id: VERSION_ID,
        has_catalog: true,
        questions: [
            {
                fact_key: GOAL,
                options: [{ id: 'lose_weight', title: 'Lose weight' }, { id: 'sleep_better', title: 'Sleep better' }],
                order: 0,
                question_id: 'goal',
                question_type: 'multi_choice',
                reach: 'screen',
                screen_caption: 'Goal',
                screen_id: 'scr_goal',
                screen_order: 1,
                title: 'What is your goal?',
                tracked: true,
                untracked_reason: null,
            },
            {
                fact_key: PLAN,
                options: [{ id: 'monthly', title: 'Monthly' }, { id: 'yearly', title: null }],
                order: 1,
                question_id: 'plan',
                question_type: 'single_choice',
                reach: 'question',
                screen_caption: 'Goal',
                screen_id: 'scr_goal',
                screen_order: 1,
                title: null,
                tracked: false,
                untracked_reason: 'disabled_by_author',
            },
            {
                fact_key: AGE,
                options: [],
                order: 0,
                question_id: 'age',
                question_type: 'number',
                reach: 'screen',
                screen_caption: null,
                screen_id: 'scr_age',
                screen_order: 2,
                title: 'How old are you?',
                tracked: true,
                untracked_reason: null,
            },
        ],
        version: 3,
    },
    meta: null,
};

const goalReport = {
    ...CATALOG.data.questions[0],
    answered: 2,
    defaulted: 0,
    in_catalog: true,
    number_stats: null,
    options: [
        {
            answered: 2,
            defaulted: 0,
            in_catalog: true,
            outcome: outcome(2, { arpu: 5, purchase_conversion: 50, purchasers: 1, purchases: 1, revenue: 9.99 }),
            share_of_respondents: 100,
            title: 'Lose weight',
            value: 'lose_weight',
        },
        {
            answered: 1,
            defaulted: 0,
            in_catalog: true,
            outcome: outcome(1),
            share_of_respondents: 50,
            title: 'Sleep better',
            value: 'sleep_better',
        },
    ],
    reach_basis: 'screen',
    reached: 4,
    reached_outcome: outcome(4, { arpu: 2.5, purchase_conversion: 25, purchasers: 1, purchases: 1, revenue: 9.99 }),
    respondent_outcome: outcome(2, { arpu: 5, purchase_conversion: 50, purchasers: 1, purchases: 1, revenue: 9.99 }),
    respondents: 2,
    response_rate: 50,
    skipped: 2,
};

const planReport = {
    ...CATALOG.data.questions[1],
    answered: 0,
    defaulted: 0,
    in_catalog: true,
    number_stats: null,
    options: [],
    reach_basis: 'question',
    reached: 0,
    reached_outcome: outcome(0),
    respondent_outcome: outcome(0),
    respondents: 0,
    response_rate: null,
    skipped: 0,
};

const ageReport = {
    ...CATALOG.data.questions[2],
    answered: 0,
    defaulted: 1,
    in_catalog: true,
    number_stats: { avg: 34, max: 34, median: 34, min: 34 },
    options: [{ answered: 0, defaulted: 1, in_catalog: false, outcome: outcome(1), share_of_respondents: 100, title: null, value: '34' }],
    reach_basis: 'screen',
    reached: 2,
    reached_outcome: outcome(2),
    respondent_outcome: outcome(1),
    respondents: 1,
    response_rate: 50,
    skipped: 1,
};

const REPORT = {
    data: {
        baseline: null,
        collect_answers: true,
        entered: 4,
        flow_id: FLOW_ID,
        flow_version_id: VERSION_ID,
        has_catalog: true,
        questions: [goalReport, planReport, ageReport],
        screens: [
            { screen_id: 'scr_goal', step_orders: [2], viewers: 4 },
            { screen_id: 'scr_age', step_orders: [3, 4], viewers: 2 },
        ],
        version: 3,
    },
    meta: null,
};

// The same report among the users who chose lose_weight, with the figures of all users beside it
const FILTERED_REPORT = {
    data: {
        ...REPORT.data,
        baseline: {
            entered: 10,
            questions: [{
                answered: 6,
                defaulted: 0,
                fact_key: GOAL,
                number_stats: null,
                options: [
                    { answered: 2, defaulted: 0, outcome: outcome(2), share_of_respondents: 33.33, value: 'lose_weight' },
                    { answered: 5, defaulted: 0, outcome: outcome(5), share_of_respondents: 83.33, value: 'sleep_better' },
                ],
                reached: 9,
                respondent_outcome: outcome(6),
                respondents: 6,
                response_rate: 66.67,
                skipped: 3,
            }],
        },
        questions: [goalReport],
    },
};

const step = (order: number, reached: number, rate: null | number, title: string, dropRate: null | number = null) => ({
    completed: 0,
    completion_rate: 0,
    conversion_from_previous: null,
    drop_off: 0,
    drop_off_rate: dropRate,
    has_paywall: false,
    purchases: null,
    reached,
    reached_rate: rate,
    revenue: null,
    screens: [{
        completed: 0,
        completed_share_of_step: null,
        completion_rate: null,
        drop_off: 0,
        drop_off_rate: null,
        drop_off_share_of_step: null,
        is_last_screen: false,
        paywall_ids: [],
        purchases: null,
        reached,
        revenue: null,
        screen_id: title.toLowerCase(),
        screen_type: 'onboarding',
        share_of_step: null,
        title,
        trials: null,
    }],
    step_order: order,
    trials: null,
});

const summary = (entered: number) =>
    ({ completed: 0, completion_rate: 0, drop_rate: 0, dropped: 0, entered, revenue: null });

const SEGMENT_OUTCOME = outcome(6, {
    arpu: 1.67, purchase_conversion: 16.67, purchasers: 1, purchases: 1, revenue: 9.99,
});

const SPLIT_FUNNEL = {
    data: {
        fact_segments: [
            {
                outcome: SEGMENT_OUTCOME,
                steps: [step(1, 6, 100, 'Welcome', 16.67), step(2, 5, 83.33, 'Goal')],
                summary: summary(6),
                value: 'lose_weight',
            },
            { outcome: outcome(4), steps: [step(1, 4, 100, 'Welcome', 100)], summary: summary(4), value: 'sleep_better' },
            {
                outcome: outcome(3),
                steps: [step(1, 3, 100, 'Welcome', 66.67), step(2, 1, 33.33, 'Goal')],
                summary: summary(3),
                value: '__no_answer__',
            },
        ],
        flow_id: FLOW_ID,
        flow_version_id: VERSION_ID,
        group_by_fact: GOAL,
        outcome: outcome(12, { arpu: 0.83, purchase_conversion: 8.33, purchasers: 1, purchases: 1, revenue: 9.99 }),
        steps: [step(1, 12, 100, 'Welcome', 33.33), step(2, 8, 66.67, 'Goal')],
        summary: { completed: 8, completion_rate: 66.67, drop_rate: 33.33, dropped: 4, entered: 12, revenue: 9.99 },
        version: 3,
        version_screens: [],
    },
    meta: null,
};

type Call = { body: unknown; headers: Headers; method: string; url: URL };

const callOf = (stub: sinon.SinonStub, index = 0): Call => {
    const [url, init] = stub.getCall(index).args as [string, RequestInit];

    return {
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        headers: new Headers(init.headers),
        method: init.method ?? 'GET',
        url: new URL(url),
    };
};

const calls = (stub: sinon.SinonStub): Call[] => stub.getCalls().map((_, index) => callOf(stub, index));

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, status });

/** Answers by path: the split funnel reads the funnel and the catalog at once, in no fixed order. */
const routedFetch = (routes: Record<string, () => Response>): sinon.SinonStub =>
    sinon.stub(globalThis, 'fetch').callsFake((input: Request | string | URL) => {
        const path = new URL(input instanceof Request ? input.url : input).pathname.replace('/api/v1/developer', '');
        const route = Object.entries(routes).find(([suffix]) => path.endsWith(suffix));

        return Promise.resolve(route === undefined ? json({ error_code: 'not_found', errors: {} }, 404) : route[1]());
    });

const refusal = (errors: Record<string, string[]>, code: string) =>
    json({ error_code: code, errors, status_code: 400 }, 400);

describe('flows answers', () => {
    let fetchStub: sinon.SinonStub | undefined;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        if (fetchStub !== undefined) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }
    });

    const url = (call: Call): string => call.url.origin + call.url.pathname;
    const PERIOD = '--date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date';

    describe('flows answers catalog', () => {
        const CATALOG_CMD = `flows answers catalog ${FLOW_ID} --app ${TEST_APP_ID}`;

        it('reads the published version without a query, and the named one with flow_version_id', async () => {
            fetchStub = mockFetch([CATALOG]);

            await runCommand(`${CATALOG_CMD} --json`);
            await runCommand(`${CATALOG_CMD} --flow-version-id ${VERSION_ID} --json`);

            const [published, named] = calls(fetchStub) as [Call, Call];

            expect(published.method).to.equal('GET');
            expect(url(published)).to.equal(`${BASE}/apps/${TEST_APP_ID}/flows/${FLOW_ID}/answers/catalog/`);
            expect(published.url.search).to.equal('');
            expect(named.url.searchParams.get('flow_version_id')).to.equal(VERSION_ID);
        });

        it('--json prints the answer unchanged', async () => {
            fetchStub = mockFetch([CATALOG]);

            const { stdout } = await runCommand(`${CATALOG_CMD} --json`);

            expect(JSON.parse(stdout)).to.deep.equal(CATALOG);
        });

        it('prints a table of the questions, each with the answers --answer takes and whether it is counted', async () => {
            fetchStub = mockFetch([CATALOG]);

            const { stdout } = await runCommand(CATALOG_CMD);

            expect(stdout).to.equal([
                'Flow version 3 (published) · answer collection on',
                '',
                'Screen     Question            Type           Counted                 Fact key',
                `1 Goal     What is your goal?  multi choice   yes                     ${GOAL}`,
                '           answers: lose_weight (Lose weight), sleep_better (Sleep better)',
                `           plan                single choice  no: disabled by author  ${PLAN}`,
                '           answers: monthly (Monthly), yearly',
                `2 scr_age  How old are you?    number         yes                     ${AGE}`,
                '           answers: a number as text, e.g. 34 or 12.5',
                '',
            ].join('\n'));
        });

        it('gives a toggle the values true (On) and false (Off), not the toggle title its catalog options carry', async () => {
            const toggle = {
                ...CATALOG.data.questions[0],
                fact_key: `flow_answer:${FLOW_ID}:terms`,
                options: [{ id: 'true', title: 'Accept terms' }, { id: 'false', title: null }],
                question_id: 'terms',
                question_type: 'toggle',
                title: 'Accept terms',
            };

            fetchStub = mockFetch([{ data: { ...CATALOG.data, questions: [toggle] }, meta: null }]);

            const { stdout } = await runCommand(CATALOG_CMD);

            expect(stdout).to.match(/^ +answers: true \(On\), false \(Off\)$/m);
        });

        it('says when the version has no catalog, and when answer collection is off', async () => {
            fetchStub = mockFetch([
                { data: { ...CATALOG.data, collect_answers: false, has_catalog: false, questions: [] }, meta: null },
                { data: { ...CATALOG.data, collect_answers: false }, meta: null },
            ]);

            const none = await runCommand(CATALOG_CMD);
            const off = await runCommand(CATALOG_CMD);

            // Collection off comes first: it is what to fix before anything else
            expect(none.stdout.split('\n').slice(0, 5)).to.deep.equal([
                'Flow version 3 (published) · answer collection off',
                '',
                'Answers are not collected in this version: set analytics.collectAnswers to true in the draft '
                + '(`flows draft update`) and publish; counting starts with the next published version.',
                '',
                'This version has no catalog of questions: it was published before answers were collected. '
                + '`flows answers get` still lists the answered questions under their ids.',
            ]);

            expect(off.stdout.split('\n')[0]).to.equal('Flow version 3 (published) · answer collection off');
            expect(off.stdout.split('\n')[2]).to.contain('set analytics.collectAnswers to true in the draft');
            expect(off.stdout.split('\n')[4]).to.match(/^Screen /);
        });
    });

    describe('flows answers get', () => {
        const GET_BARE = `flows answers get ${FLOW_ID} --app ${TEST_APP_ID}`;
        const GET = `${GET_BARE} ${PERIOD}`;

        it('sends the funnel body with the answer filters, one entry per question, and --json prints the answer unchanged', async () => {
            fetchStub = mockFetch([REPORT]);

            const { stdout } = await runCommand([
                ...GET.split(' '),
                '--answer', `${GOAL}=lose_weight,sleep_better`,
                '--answer', `${AGE}=34`,
                '--answer', `${GOAL}=sleep_better,other`,
                '--filter', 'platform=iOS',
                '--flow-version-id', VERSION_ID,
                '--timezone', 'Europe/Berlin',
                '--json',
            ]);

            expect(JSON.parse(stdout)).to.deep.equal(REPORT);

            const call = callOf(fetchStub);

            expect(call.method).to.equal('POST');
            expect(url(call)).to.equal(`${BASE}/apps/${TEST_APP_ID}/flows/${FLOW_ID}/answers/`);
            expect(call.headers.get('adapty-tz')).to.equal('Europe/Berlin');

            expect(call.body).to.deep.equal({
                date_type: 'purchase_date',
                fact_filters: [
                    { fact_key: GOAL, values: ['lose_weight', 'sleep_better', 'other'] },
                    { fact_key: AGE, values: ['34'] },
                ],
                filters: { date: ['2026-11-01', '2026-11-30'], platform: ['iOS'] },
                flow_version_id: VERSION_ID,
            });
        });

        it('sends no fact_filters and no group_by_fact without --answer', async () => {
            fetchStub = mockFetch([REPORT]);

            await runCommand(`${GET} --json`);

            expect(callOf(fetchStub).body).to.deep.equal({ date_type: 'purchase_date', filters: { date: ['2026-11-01', '2026-11-30'] } });
        });

        it('prints the summary, then each question with its counts and a table of its answers', async () => {
            fetchStub = mockFetch([REPORT]);

            const { stdout } = await runCommand(GET);

            expect(stdout).to.equal([
                'Flow version 3 (published) · 2026-11-01 to 2026-11-30 · purchase date',
                'Entered 4',
                '',
                '1. What is your goal? · multi choice · screen 1 Goal, step 2',
                'Saw the screen 4 · Answered 2 · Left the default 0 · Skipped 2 · Response rate 50%',
                'Respondents: CR purchases 50% · CR trials 0% · ARPU 5.00 · Revenue 9.99',
                'Answer        Users  Share  CR purchases  CR trials  ARPU  Revenue',
                'Lose weight       2   100%           50%         0%  5.00     9.99',
                'Sleep better      1    50%            0%         0%  0.00     0.00',
                '',
                '2. plan · single choice · screen 1 Goal, step 2',
                'Not counted: disabled by author',
                '',
                '3. How old are you? · number · screen 2 scr_age',
                'Saw the screen 2 · Answered 0 · Left the default 1 · Skipped 1 · Response rate 50%',
                'Respondents: CR purchases 0% · CR trials 0% · ARPU 0.00 · Revenue 0.00',
                'Min 34 · Max 34 · Average 34 · Median 34',
                'Answer  Users  Share  CR purchases  CR trials  ARPU  Revenue',
                '34          1   100%            0%         0%  0.00     0.00',
                '',
            ].join('\n'));
        });

        it('with answer filters names the population and puts the share among all users beside each answer', async () => {
            fetchStub = mockFetch([FILTERED_REPORT]);

            const { stdout } = await runCommand(`${GET} --answer ${GOAL}=lose_weight`);
            const lines = stdout.split('\n');

            expect(lines[1]).to.equal('Entered 4 with the answers asked for, of 10 users');

            expect(lines.slice(6, 9)).to.deep.equal([
                'Answer        Users  Share  Share (all)  CR purchases  CR trials  ARPU  Revenue',
                'Lose weight       2   100%       33.33%           50%         0%  5.00     9.99',
                'Sleep better      1    50%       83.33%            0%         0%  0.00     0.00',
            ]);
        });

        it('--csv prints a total row, a row per question and a row per answer, with baseline columns under answer filters', async () => {
            fetchStub = mockFetch([REPORT, FILTERED_REPORT]);

            const plain = (await runCommand(`${GET} --csv`)).stdout.split('\n');
            const filtered = (await runCommand(`${GET} --csv --answer ${GOAL}=lose_weight`)).stdout.split('\n');

            const COLUMNS = 'level,fact_key,question_id,question_type,title,value,in_catalog,tracked,untracked_reason,reach_basis,'
                + 'screen_id,screen_order,screen_caption,order,screen_viewers,screen_step_orders,entered,reached,answered,defaulted,'
                + 'skipped,respondents,response_rate,share_of_respondents,profiles,trials,purchases,revenue,trial_profiles,purchasers,'
                + 'trial_conversion,purchase_conversion,arpu,number_stats.min,number_stats.max,number_stats.avg,number_stats.median,'
                + 'reached_outcome.profiles,reached_outcome.trials,reached_outcome.purchases,reached_outcome.revenue,'
                + 'reached_outcome.trial_profiles,reached_outcome.purchasers,reached_outcome.trial_conversion,'
                + 'reached_outcome.purchase_conversion,reached_outcome.arpu,flow_id,flow_version_id,version,has_catalog,collect_answers';

            expect(plain[0]).to.equal(COLUMNS);

            expect(plain.slice(1, 4)).to.deep.equal([
                `total,,,,,,,,,,,,,,,,4,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,${FLOW_ID},${VERSION_ID},3,true,true`,
                `question,${GOAL},goal,multi_choice,What is your goal?,,true,true,,screen,scr_goal,1,Goal,0,4,2,,4,2,0,2,2,50,,`
                + '2,0,1,9.99,0,1,0,50,5,,,,,4,0,1,9.99,0,1,0,25,2.5,,,,,',
                `answer,${GOAL},goal,multi_choice,Lose weight,lose_weight,true,,,,,,,,,,,,2,0,,,,100,`
                + '2,0,1,9.99,0,1,0,50,5,,,,,,,,,,,,,,,,,,',
            ]);

            // A number question has its stats; a screen at two funnel steps lists both
            expect(plain[6]).to.equal(`question,${AGE},age,number,How old are you?,,true,true,,screen,scr_age,2,,0,2,3 4,,2,0,1,1,1,50,,`
                + '1,0,0,0,0,0,0,0,0,34,34,34,34,2,0,0,0,0,0,0,0,0,,,,,');

            expect(plain).to.include(`question,${PLAN},plan,single_choice,,,true,false,disabled_by_author,question,scr_goal,1,Goal,1,4,2,,`
                + '0,0,0,0,0,,,0,0,0,0,0,0,,,,,,,,0,0,0,0,0,0,,,,,,,,');

            expect(plain).to.have.length(1 + 1 + 3 + 1 + 2 + 1);

            const baseColumns = ['entered', 'reached', 'answered', 'defaulted', 'skipped', 'respondents', 'response_rate',
                'share_of_respondents', 'profiles', 'trials', 'purchases', 'revenue', 'trial_profiles', 'purchasers',
                'trial_conversion', 'purchase_conversion', 'arpu', 'number_stats.min', 'number_stats.max', 'number_stats.avg',
                'number_stats.median'].map(name => `baseline.${name}`);

            expect(filtered[0]).to.equal([COLUMNS, ...baseColumns].join(','));
            expect(filtered[1]).to.match(/,true,true,10(?:,){20}$/);
            expect(filtered[2]).to.match(/,,9,6,0,3,6,66\.67,,6,0,0,0,0,0,0,0,0,,,,$/);
            expect(filtered[3]).to.match(/,,,2,0,,,,33\.33,2,0,0,0,0,0,0,0,0,,,,$/);
        });

        it('exits 2 and sends no request for an --answer without a key or with an empty value, and for --csv with --json', async () => {
            fetchStub = mockFetch([REPORT]);

            for (const answer of ['goal', '=x', `${GOAL}=`, `${GOAL}=a,`]) {
                const { error } = await runCommand([...GET.split(' '), '--answer', answer]);

                expect(error?.oclif?.exit, answer).to.equal(exitCode.usage);
                expect(error?.message, answer).to.contain('<fact_key>=<value>[,<value>]');
            }

            process.exitCode = undefined;
            await runCommand(`${GET} --csv --json`);

            const exit = process.exitCode;

            process.exitCode = 0;

            expect(exit).to.equal(exitCode.usage);
            expect(fetchStub.callCount).to.equal(0);
        });

        it('names the refused --answer by the errors key of the server, and keeps the server errors in --json', async () => {
            fetchStub = routedFetch({
                '/answers/': () => refusal({ 'fact_filters.1.fact_key': ['Not a question of this flow.'] }, 'profile_fact_key_not_of_flow'),
            });

            const args = [...GET.split(' '), '--answer', `${GOAL}=lose_weight`, '--answer', 'flow_answer:other:age=34'];
            const { error } = await runCommand(args);

            expect(error?.oclif?.exit).to.equal(exitCode.api);

            expect(error?.message).to.equal([
                '--answer flow_answer:other:age: Not a question of this flow.',
                'Take the question keys of this flow from `adapty flows answers catalog`; never build one.',
            ].join('\n'));

            const { stdout } = await runCommand([...args, '--json']);
            const answer = JSON.parse(stdout) as { error: Record<string, unknown> };

            expect(answer.error.errors).to.deep.equal({ 'fact_filters.1.fact_key': ['Not a question of this flow.'] });
            expect(answer.error.error_code).to.equal('profile_fact_key_not_of_flow');
            process.exitCode = 0;
        });

        it('with two refused keys (base_error) names both and says where the keys come from', async () => {
            fetchStub = routedFetch({
                '/answers/': () => refusal({
                    'fact_filters.0.fact_key': ['Not a question of this flow.'],
                    'fact_filters.1.fact_key': ['Not a question of this flow.'],
                }, 'base_error'),
            });

            const { error } = await runCommand([...GET.split(' '), '--answer', 'a=1', '--answer', 'b=2', '--answer', 'a=3']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);

            expect(error?.message).to.equal([
                '--answer a: Not a question of this flow.',
                '--answer b: Not a question of this flow.',
                'Take the question keys from `adapty flows answers catalog`; never build one.',
            ].join('\n'));
        });

        it('lists an answered question that the catalog does not have under its id, with no screen number', async () => {
            const offCatalog = {
                ...planReport,
                fact_key: `flow_answer:${FLOW_ID}:q9`,
                in_catalog: false,
                order: null,
                question_id: 'q9',
                screen_caption: null,
                screen_id: 'scr_quiz',
                screen_order: null,
                title: null,
                tracked: true,
                untracked_reason: null,
            };

            const data = { ...REPORT.data, has_catalog: false, questions: [offCatalog], screens: [] };

            fetchStub = mockFetch([{ data, meta: null }]);

            const lines = (await runCommand(GET)).stdout.split('\n');

            expect(lines.slice(1, 5)).to.deep.equal([
                'Entered 4',
                'This version has no catalog of questions: the answered questions are listed under their ids.',
                '',
                '1. q9 (not in the catalog) · single choice · screen scr_quiz',
            ]);

            expect(lines[5]).to.equal('Saw the question 0 · Answered 0 · Left the default 0 · Skipped 0 · Response rate —');
        });

        it('names the answers of a toggle On and Off, and keeps true and false in --json', async () => {
            const toggle = {
                ...goalReport,
                options: goalReport.options.map((option, index) => ({ ...option, title: null, value: index === 0 ? 'true' : 'false' })),
                question_type: 'toggle',
            };

            const answer = { data: { ...REPORT.data, questions: [toggle] }, meta: null };

            fetchStub = mockFetch([answer]);

            const { stdout } = await runCommand(GET);
            const json = await runCommand(`${GET} --json`);

            expect(stdout).to.match(/^On +2 +100% /m);
            expect(stdout).to.match(/^Off +1 +50% /m);
            expect(JSON.parse(json.stdout)).to.deep.equal(answer);
        });

        it('says when no user entered and the version has no questions', async () => {
            fetchStub = mockFetch([{ data: { ...REPORT.data, entered: 0, questions: [], screens: [] }, meta: null }]);

            const { stdout } = await runCommand(GET);

            expect(stdout).to.equal([
                'Flow version 3 (published) · 2026-11-01 to 2026-11-30 · purchase date',
                'Entered 0',
                'No users entered this flow in this period.',
                '',
                'No questions.',
                '',
            ].join('\n'));
        });

        it('says when answer collection is off, with and without questions in the version', async () => {
            const off = { ...REPORT.data, collect_answers: false };
            const untracked = { ...planReport, tracked: false, untracked_reason: 'flow_collection_off' };

            fetchStub = mockFetch([
                { data: { ...off, questions: [], screens: [] }, meta: null },
                { data: { ...off, questions: [untracked] }, meta: null },
            ]);

            const none = (await runCommand(GET)).stdout.split('\n');
            const listed = (await runCommand(GET)).stdout.split('\n');

            const note = 'Answers are not collected in this version: set analytics.collectAnswers to true in the draft '
                + '(`flows draft update`) and publish; counting starts with the next published version.';

            expect(none.slice(1)).to.deep.equal(['Entered 4', note, '', 'No questions.', '']);
            expect(listed.slice(1, 4)).to.deep.equal(['Entered 4', note, '']);
            expect(listed[5]).to.equal('Not counted: flow collection off');
        });

        it('gives the catalog hint in --json too when two keys are refused under base_error', async () => {
            fetchStub = routedFetch({
                '/answers/': () => refusal({
                    'fact_filters.0.fact_key': ['Not a question of this flow.'],
                    'fact_filters.1.fact_key': ['Not a question of this flow.'],
                }, 'base_error'),
            });

            const { stdout } = await runCommand([...GET.split(' '), '--answer', 'a=1', '--answer', 'b=2', '--json']);
            const { error } = JSON.parse(stdout) as { error: Record<string, unknown> };

            process.exitCode = 0;

            expect(error.hint).to.equal('Take the question keys from `adapty flows answers catalog`; never build one.');
            expect(error.error_code).to.equal('base_error');
            expect(error.message).to.equal('--answer a: Not a question of this flow.\n--answer b: Not a question of this flow.');
        });

        it('names a validation_error under dotted keys and under fact_filters by the flag, with no catalog hint', async () => {
            fetchStub = routedFetch({
                '/answers/': () => json({
                    error_code: 'validation_error',
                    errors: {
                        'fact_filters': ['Value error, Every filter must name another question'],
                        'fact_filters.0.values': ['Value error, __no_answer__ is reserved'],
                        'fact_filters.1.values.0': ['String should have at most 128 characters'],
                    },
                    status_code: 400,
                }, 400),
            });

            const { error } = await runCommand([...GET.split(' '), '--answer', 'a=__no_answer__', '--answer', 'b=x']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);

            expect(error?.message).to.equal([
                '--answer: Value error, Every filter must name another question',
                '--answer a (values): Value error, __no_answer__ is reserved',
                '--answer b (values.0): String should have at most 128 characters',
            ].join('\n'));
        });

        it('leaves any other error as the server words it', async () => {
            fetchStub = routedFetch({
                '/answers/': () => json({ error_code: 'not_found', errors: { non_field_errors: ['Flow does not exist.'] }, status_code: 404 }, 404),
            });

            const { error } = await runCommand(GET);

            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error?.message).to.equal('Flow does not exist.');
        });
    });

    describe('flows funnel get with answers', () => {
        const FUNNEL = `flows funnel get ${FLOW_ID} --app ${TEST_APP_ID} ${PERIOD}`;

        it('sends the answer filters and the split question', async () => {
            fetchStub = mockFetch([SPLIT_FUNNEL]);

            await runCommand([...FUNNEL.split(' '), '--answer', `${AGE}=34,35`, '--split-by-answer', GOAL, '--json']);

            expect(fetchStub.callCount, 'no catalog read for --json').to.equal(1);

            expect(callOf(fetchStub).body).to.deep.equal({
                date_type: 'purchase_date',
                fact_filters: [{ fact_key: AGE, values: ['34', '35'] }],
                filters: { date: ['2026-11-01', '2026-11-30'] },
                group_by_fact: GOAL,
            });
        });

        it('prints what each segment bought and its users at each step, the answers named as the catalog names them', async () => {
            fetchStub = routedFetch({ '/answers/catalog/': () => json(CATALOG), '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            const { stderr, stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(stderr).to.equal('');

            expect(stdout).to.equal([
                'Flow version 3 (published) · 2026-11-01 to 2026-11-30 · purchase date',
                'Entered 12 · Completed 8 (66.67%) · Drop rate 4 (33.33%) · Revenue 9.99',
                '',
                'Split by the answer to: What is your goal? (a multiple choice: a user is in the segment of each answer)',
                '',
                'Segment       Users  CR purchases  CR trials  ARPU  Revenue',
                'All users        12         8.33%         0%  0.83     9.99',
                'Lose weight       6        16.67%         0%  1.67     9.99',
                'Sleep better      4            0%         0%  0.00     0.00',
                'No answer         3            0%         0%  0.00     0.00',
                '',
                '           All users        Lose weight      Sleep better   No answer',
                'Step       Reached    Drop  Reached    Drop  Reached  Drop  Reached    Drop',
                '1 Welcome       12  33.33%        6  16.67%        4  100%        3  66.67%',
                '2 Goal           8       —        5       —        0     —        1       —',
                '',
            ].join('\n'));

            const catalogRead = calls(fetchStub).find(call => call.method === 'GET');

            expect(catalogRead?.url.search).to.equal('');
        });

        const TITLES_UNREAD = 'Note: the answer titles could not be read (`flows answers catalog` failed), '
            + 'so the table shows the answer ids.\n';

        it('prints no note under --json, nor when the funnel itself is refused', async () => {
            fetchStub = routedFetch({ '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            const asJson = await runCommand(`${FUNNEL} --split-by-answer ${GOAL} --json`);

            expect(asJson.stderr).to.equal('');
            expect(JSON.parse(asJson.stdout)).to.deep.equal(SPLIT_FUNNEL);

            restoreFetch(fetchStub);
            fetchStub = routedFetch({});

            const refused = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(refused.error?.oclif?.exit).to.equal(exitCode.api);
            expect(refused.stderr).to.not.contain('answer titles');
        });

        it('labels the segments with the answer values and says so on stderr when the catalog cannot be read', async () => {
            fetchStub = routedFetch({ '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            const { stderr, stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(stderr).to.equal(TITLES_UNREAD);
            expect(stdout).to.contain(`Split by the answer to: ${GOAL}\n`);
            expect(stdout).to.contain('lose_weight       6        16.67%         0%  1.67     9.99');
            expect(stdout).to.match(/^ +All users +lose_weight +sleep_better +No answer$/m);
        });

        it('names a refused split by the flag', async () => {
            fetchStub = routedFetch({
                '/screen-funnel/': () => refusal({ group_by_fact: ['Only a choice or toggle question can split the funnel.'] }, 'profile_fact_not_groupable'),
            });

            const { error } = await runCommand(`${FUNNEL} --split-by-answer ${AGE}`);

            expect(error?.oclif?.exit).to.equal(exitCode.api);

            expect(error?.message).to.equal([
                `--split-by-answer ${AGE}: Only a choice or toggle question can split the funnel.`,
                '--split-by-answer takes a choice or toggle question; filter a number question with --answer.',
            ].join('\n'));
        });

        it('--csv with --answer sends the answer filters with format=csv', async () => {
            fetchStub = sinon.stub(globalThis, 'fetch').callsFake(() =>
                Promise.resolve(new Response('level,title\n', { headers: { 'Content-Type': 'text/csv' }, status: 200 })));

            const { stdout } = await runCommand([...FUNNEL.split(' '), '--answer', `${GOAL}=lose_weight`, '--csv']);
            const call = callOf(fetchStub);

            expect(stdout).to.equal('level,title\n');
            expect(call.url.search).to.equal('?format=csv');

            expect(call.body).to.deep.equal({
                date_type: 'purchase_date',
                fact_filters: [{ fact_key: GOAL, values: ['lose_weight'] }],
                filters: { date: ['2026-11-01', '2026-11-30'] },
            });
        });

        it('reads the catalog of the version asked for, to label the segments', async () => {
            fetchStub = routedFetch({ '/answers/catalog/': () => json(CATALOG), '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            await runCommand(`${FUNNEL} --split-by-answer ${GOAL} --flow-version-id ${VERSION_ID}`);

            const catalogRead = calls(fetchStub).find(call => call.method === 'GET');

            expect(catalogRead?.url.searchParams.get('flow_version_id')).to.equal(VERSION_ID);
        });

        it('with no segments prints all users alone', async () => {
            const funnel = { ...SPLIT_FUNNEL, data: { ...SPLIT_FUNNEL.data, fact_segments: [] } };

            fetchStub = routedFetch({ '/answers/catalog/': () => json(CATALOG), '/screen-funnel/': () => json(funnel) });

            const lines = (await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`)).stdout.split('\n');

            expect(lines.slice(5)).to.deep.equal([
                'Segment    Users  CR purchases  CR trials  ARPU  Revenue',
                'All users     12         8.33%         0%  0.83     9.99',
                '',
                '           All users',
                'Step       Reached    Drop',
                '1 Welcome       12  33.33%',
                '2 Goal           8       —',
                '',
            ]);
        });

        it('names the segments of a toggle On and Off', async () => {
            const terms = `flow_answer:${FLOW_ID}:terms`;

            const toggle = {
                ...CATALOG.data.questions[0],
                fact_key: terms,
                options: [{ id: 'true', title: 'Accept terms' }, { id: 'false', title: null }],
                question_id: 'terms',
                question_type: 'toggle',
            };

            const segments = SPLIT_FUNNEL.data.fact_segments.slice(0, 2).map((segment, index) => ({ ...segment, value: index === 0 ? 'true' : 'false' }));
            const data = { ...SPLIT_FUNNEL.data, fact_segments: segments, group_by_fact: terms };
            const funnel = { ...SPLIT_FUNNEL, data };

            fetchStub = routedFetch({
                '/answers/catalog/': () => json({ data: { ...CATALOG.data, questions: [toggle] }, meta: null }),
                '/screen-funnel/': () => json(funnel),
            });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${terms}`);

            expect(stdout).to.match(/^On +6 /m);
            expect(stdout).to.match(/^Off +4 /m);
            expect(stdout).to.match(/^ +All users +On +Off$/m);
        });

        it('cuts a long answer title in the split header by characters, never inside an emoji', async () => {
            // A family emoji is one character of several code points joined: it stays whole too
            const title = `${'A'.repeat(18)}👨‍👩‍👧😴😴`;

            const catalog = {
                data: {
                    ...CATALOG.data,
                    questions: [{ ...CATALOG.data.questions[0], options: [{ id: 'lose_weight', title }] }],
                },
                meta: null,
            };

            fetchStub = routedFetch({ '/answers/catalog/': () => json(catalog), '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);
            const header = stdout.split('\n').find(line => line.includes('All users') && !line.startsWith('All users')) ?? '';

            expect(header).to.contain(`${'A'.repeat(18)}👨‍👩‍👧…  sleep_better`);
            expect(header).to.not.contain('\uFFFD');
        });

        it('exits 2 and sends nothing for an empty --split-by-answer', async () => {
            fetchStub = mockFetch([SPLIT_FUNNEL]);

            for (const value of ['', ' ']) {
                const { error } = await runCommand([...FUNNEL.split(' '), '--split-by-answer', value]);

                expect(error?.oclif?.exit, JSON.stringify(value)).to.equal(exitCode.usage);
                expect(error?.message, JSON.stringify(value)).to.contain('--split-by-answer');
            }

            expect(fetchStub.callCount).to.equal(0);
        });

        it('exits 2 for --csv with --split-by-answer: the CSV is the whole funnel only', async () => {
            fetchStub = mockFetch([SPLIT_FUNNEL]);

            const { error } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL} --csv`);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(error?.message).to.contain('--split-by-answer');
            expect(fetchStub.callCount).to.equal(0);
        });
    });
});
