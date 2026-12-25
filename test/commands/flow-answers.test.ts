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
                title: 'Lose weight',
                value: 'lose_weight',
            },
            {
                outcome: outcome(4),
                steps: [step(1, 4, 100, 'Welcome', 100)],
                summary: summary(4),
                title: 'Sleep better',
                value: 'sleep_better',
            },
            {
                outcome: outcome(3),
                steps: [step(1, 3, 100, 'Welcome', 66.67), step(2, 1, 33.33, 'Goal')],
                summary: summary(3),
                title: null,
                value: '__no_answer__',
            },
        ],
        flow_id: FLOW_ID,
        flow_version_id: VERSION_ID,
        group_by_fact: GOAL,
        group_by_question: {
            question_id: 'goal',
            question_type: 'multi_choice',
            screen_caption: 'Goal',
            title: 'What is your goal?',
        },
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

/** Answers by path; a request to any other path gets a 404. */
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

        it('says when the version has no catalog, and nothing about answer collection, which it does not tell', async () => {
            fetchStub = mockFetch([
                { data: { ...CATALOG.data, collect_answers: true, has_catalog: false, questions: [] }, meta: null },
            ]);

            const { stdout } = await runCommand(CATALOG_CMD);

            expect(stdout).to.equal([
                'Flow version 3 (published)',
                '',
                'This version has no catalog of questions. `flows answers get` still lists the answered questions under their ids, '
                + 'and its --json has their keys.',
                '',
            ].join('\n'));
        });

        it('says when answer collection is off, before the questions', async () => {
            fetchStub = mockFetch([{ data: { ...CATALOG.data, collect_answers: false }, meta: null }]);

            const lines = (await runCommand(CATALOG_CMD)).stdout.split('\n');

            expect(lines[0]).to.equal('Flow version 3 (published) · answer collection off');
            expect(lines[2]).to.contain('set analytics.collectAnswers to true in the draft');
            expect(lines[4]).to.match(/^Screen /);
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

        it('exits 2 and sends no request for an --answer without a key or with an empty value', async () => {
            fetchStub = mockFetch([REPORT]);

            for (const answer of ['goal', '=x', `${GOAL}=`, `${GOAL}=a,`]) {
                const { error } = await runCommand([...GET.split(' '), '--answer', answer]);

                expect(error?.oclif?.exit, answer).to.equal(exitCode.usage);
                expect(error?.message, answer).to.contain('<fact_key>=<value>[,<value>]');
            }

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
                'Take the question keys of this flow from `adapty flows answers catalog`, or from '
                + '`adapty flows answers get --json` for a question it does not list; never build one.',
            ].join('\n'));

            const { stdout } = await runCommand([...args, '--json']);
            const answer = JSON.parse(stdout) as { error: Record<string, unknown> };

            expect(answer.error.errors).to.deep.equal({ 'fact_filters.1.fact_key': ['Not a question of this flow.'] });
            expect(answer.error.error_code).to.equal('profile_fact_key_not_of_flow');
            process.exitCode = 0;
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

        it('says that the answers asked for left no users, unless nobody entered at all', async () => {
            const report = (all: number) => ({
                data: {
                    ...REPORT.data,
                    baseline: { entered: all, questions: [] },
                    entered: 0,
                    questions: [],
                    screens: [],
                },
                meta: null,
            });

            fetchStub = mockFetch([report(10), report(0)]);

            const filtered = (await runCommand(`${GET} --answer ${GOAL}=typo`)).stdout.split('\n');
            const empty = (await runCommand(`${GET} --answer ${GOAL}=typo`)).stdout.split('\n');

            expect(filtered.slice(1, 3)).to.deep.equal([
                'Entered 0 with the answers asked for, of 10 users',
                'No users with these answers in this period.',
            ]);

            expect(empty.slice(1, 3)).to.deep.equal([
                'Entered 0 with the answers asked for, of 0 users',
                'No users entered this flow in this period.',
            ]);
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

        it('names a validation_error under dotted keys and under fact_filters by the flag, with no hint', async () => {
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
                '--answer a: Value error, __no_answer__ is reserved',
                '--answer b: String should have at most 128 characters',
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

            expect(callOf(fetchStub).body).to.deep.equal({
                date_type: 'purchase_date',
                fact_filters: [{ fact_key: AGE, values: ['34', '35'] }],
                filters: { date: ['2026-11-01', '2026-11-30'] },
                group_by_fact: GOAL,
            });
        });

        it('prints what each segment bought and its users at each step, the answers named by their titles, with one request', async () => {
            fetchStub = routedFetch({ '/screen-funnel/': () => json(SPLIT_FUNNEL) });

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

            expect(fetchStub.callCount).to.equal(1);
        });

        it('names a question and an answer without a title by their ids', async () => {
            const funnel = {
                ...SPLIT_FUNNEL,
                data: {
                    ...SPLIT_FUNNEL.data,
                    fact_segments: SPLIT_FUNNEL.data.fact_segments.map(segment => ({ ...segment, title: null })),
                    group_by_question: { question_id: 'mood', question_type: 'single_choice', screen_caption: null, title: null },
                },
            };

            fetchStub = routedFetch({ '/screen-funnel/': () => json(funnel) });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(stdout).to.contain('Split by the answer to: mood\n');
            expect(stdout).to.contain('lose_weight       6        16.67%         0%  1.67     9.99');
            expect(stdout).to.match(/^ +All users +lose_weight +sleep_better +No answer$/m);
        });

        it('--json prints the split answer unchanged', async () => {
            fetchStub = routedFetch({ '/screen-funnel/': () => json(SPLIT_FUNNEL) });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL} --json`);

            expect(JSON.parse(stdout)).to.deep.equal(SPLIT_FUNNEL);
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

        it('with no segments prints all users alone', async () => {
            const funnel = { ...SPLIT_FUNNEL, data: { ...SPLIT_FUNNEL.data, fact_segments: [] } };

            fetchStub = routedFetch({ '/screen-funnel/': () => json(funnel) });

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

        it('says that no users have the answers asked for, not that nobody entered, split or not', async () => {
            const { flow_id, flow_version_id, version } = SPLIT_FUNNEL.data;

            const whole = {
                flow_id,
                flow_version_id,
                steps: [],
                summary: summary(0),
                version,
                version_screens: [{ paywall_ids: [], screen_id: 'welcome', screen_type: 'onboarding', title: 'Welcome' }],
            };

            const split = { ...SPLIT_FUNNEL.data, ...whole, fact_segments: [], outcome: outcome(0) };

            fetchStub = mockFetch([whole, split, split].map(data => ({ data, meta: null })));

            const filtered = await runCommand(`${FUNNEL} --answer ${GOAL}=typo`);
            const both = await runCommand(`${FUNNEL} --answer ${GOAL}=typo --split-by-answer ${GOAL}`);
            const onlySplit = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(filtered.stdout.split('\n')[3]).to.equal('No users with these answers in this period. The screens of the version:');
            expect(both.stdout.split('\n').at(-2)).to.equal('No users with these answers in this period.');
            expect(onlySplit.stdout.split('\n').at(-2)).to.equal('No users entered this flow in this period.');
        });

        it('names the segments of a toggle On and Off', async () => {
            const [yes, no] = SPLIT_FUNNEL.data.fact_segments;

            // The server gives the toggle's own title to `true`: it is not a label of the answer
            const funnel = {
                ...SPLIT_FUNNEL,
                data: {
                    ...SPLIT_FUNNEL.data,
                    fact_segments: [{ ...yes, title: 'Accept terms', value: 'true' }, { ...no, title: null, value: 'false' }],
                    group_by_question: { ...SPLIT_FUNNEL.data.group_by_question, question_id: 'terms', question_type: 'toggle' },
                },
            };

            fetchStub = routedFetch({ '/screen-funnel/': () => json(funnel) });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);

            expect(stdout).to.match(/^On +6 /m);
            expect(stdout).to.match(/^Off +4 /m);
            expect(stdout).to.match(/^ +All users +On +Off$/m);
        });

        it('cuts a long answer title in the split header by characters, never inside an emoji', async () => {
            // A family emoji is one character of several code points joined: it stays whole too
            const title = `${'A'.repeat(18)}👨‍👩‍👧😴😴`;

            const [first, ...others] = SPLIT_FUNNEL.data.fact_segments;
            const data = { ...SPLIT_FUNNEL.data, fact_segments: [{ ...first, title }, ...others] };
            const funnel = { ...SPLIT_FUNNEL, data };

            fetchStub = routedFetch({ '/screen-funnel/': () => json(funnel) });

            const { stdout } = await runCommand(`${FUNNEL} --split-by-answer ${GOAL}`);
            const header = stdout.split('\n').find(line => line.includes('All users') && !line.startsWith('All users')) ?? '';

            expect(header).to.contain(`${'A'.repeat(18)}👨‍👩‍👧…  Sleep better`);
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

    describe('refusals', () => {
        const SPLIT = `flows funnel get ${FLOW_ID} --app ${TEST_APP_ID} ${PERIOD} --split-by-answer ${PLAN}`;
        const NOT_OF_VERSION = 'Not a question of this flow version.';
        const NOT_TRACKED = 'This question sends no answers in this flow version.';
        const NUMBER = 'A number question: group the funnel by a choice or toggle question.';

        const VERSION_HINT = 'Take the key from `adapty flows answers catalog` with the same --flow-version-id (or none). '
            + 'If it does not list the question, the key is in `questions[].fact_key` of `adapty flows answers get --json` '
            + 'without --answer. After a publish, an earlier version may still have the question: pass its --flow-version-id.';

        const TRACKED_HINT = 'Choose a question that `adapty flows answers catalog` shows as counted, or fix the reason it shows '
            + 'for this one in the draft and publish: only the new version counts it.';

        // The answer filters of the command are goal, then age; the split is plan
        const cases = [
            {
                code: 'profile_fact_key_not_of_version',
                errors: { 'fact_filters.1.fact_key': [NOT_OF_VERSION] },
                hint: VERSION_HINT,
                lines: [`--answer ${AGE}: ${NOT_OF_VERSION}`],
            },
            {
                code: 'profile_fact_key_not_of_version',
                errors: { group_by_fact: [NOT_OF_VERSION] },
                hint: VERSION_HINT,
                lines: [`--split-by-answer ${PLAN}: ${NOT_OF_VERSION}`],
            },
            {
                code: 'profile_fact_not_tracked',
                errors: { 'fact_filters.0.fact_key': [NOT_TRACKED] },
                hint: TRACKED_HINT,
                lines: [`--answer ${GOAL}: ${NOT_TRACKED}`],
            },
            {
                code: 'profile_fact_not_groupable',
                errors: { group_by_fact: [NUMBER] },
                hint: '`adapty flows answers catalog` shows the type of each question and whether it is counted.',
                lines: [`--split-by-answer ${PLAN}: ${NUMBER}`],
            },
            {
                code: 'base_error',
                errors: { 'fact_filters.0.fact_key': [NOT_OF_VERSION], 'fact_filters.1.fact_key': [NOT_TRACKED], 'group_by_fact': [NUMBER] },
                hint: undefined,
                lines: [`--answer ${GOAL}: ${NOT_OF_VERSION}`, `--answer ${AGE}: ${NOT_TRACKED}`, `--split-by-answer ${PLAN}: ${NUMBER}`],
            },
        ];

        for (const { code, errors, hint, lines } of cases) {
            it(`${code}: names ${Object.keys(errors).join(', ')} by the flag, and --json keeps the server errors`, async () => {
                const args = [...SPLIT.split(' '), '--answer', `${GOAL}=a`, '--answer', `${AGE}=34`, '--answer', `${GOAL}=b`];

                fetchStub = routedFetch({ '/screen-funnel/': () => refusal(errors, code) });

                const { error } = await runCommand(args);

                expect(error?.oclif?.exit).to.equal(exitCode.api);
                expect(error?.message).to.equal([...lines, ...(hint === undefined ? [] : [hint])].join('\n'));

                const { stdout } = await runCommand([...args, '--json']);
                const answer = JSON.parse(stdout) as { error: Record<string, unknown> };

                process.exitCode = 0;

                expect(answer.error.errors).to.deep.equal(errors);
                expect(answer.error.error_code).to.equal(code);
                expect(answer.error.hint).to.equal(hint);
            });
        }

        it('names a refused --answer by the flag under --csv too, and prints nothing on stdout', async () => {
            fetchStub = routedFetch({
                '/screen-funnel/': () => refusal({ 'fact_filters.0.fact_key': [NOT_TRACKED] }, 'profile_fact_not_tracked'),
            });

            const command = `flows funnel get ${FLOW_ID} --app ${TEST_APP_ID} ${PERIOD} --answer ${GOAL}=a --csv`;
            const { error, stdout } = await runCommand(command);

            expect(callOf(fetchStub).url.search).to.equal('?format=csv');
            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error?.message).to.equal(`--answer ${GOAL}: ${NOT_TRACKED}\n${TRACKED_HINT}`);
            expect(stdout).to.equal('');
        });

        it('names --flow-version-id for a flow that was never published', async () => {
            const refused = () => refusal(
                { non_field_errors: ['Flow has no published version. Publish the flow or pass `flow_version_id`.'] },
                'validation_error',
            );

            fetchStub = routedFetch({ '/answers/': refused, '/answers/catalog/': refused, '/screen-funnel/': refused });

            const target = `${FLOW_ID} --app ${TEST_APP_ID}`;

            for (const command of [`answers catalog ${target}`, `answers get ${target} ${PERIOD}`, `funnel get ${target} ${PERIOD}`]) {
                const { error } = await runCommand(`flows ${command}`);

                expect(error?.message, command).to.equal('Flow has no published version. Publish the flow or pass --flow-version-id.');
            }
        });
    });
});
