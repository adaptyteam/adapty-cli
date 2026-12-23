import { join } from 'node:path';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { assertFetch, mockFetch, restoreFetch, TEST_APP_ID, TEST_RESOURCE_ID } from '../helpers/mock-fetch.js';

import type * as sinon from 'sinon';

const ROOT = join(import.meta.dirname, '..', '..');
const BASE = `/apps/${TEST_APP_ID}/cross-ab-tests`;
const PLACEMENT_A = '770e8400-e29b-41d4-a716-446655440002';
const PLACEMENT_B = '770e8400-e29b-41d4-a716-446655440003';

const summary = {
    ab_test_id: TEST_RESOURCE_ID,
    placements: [{ placement_id: PLACEMENT_A, title: 'Onboarding' }, { placement_id: PLACEMENT_B, title: 'Settings' }],
    segment_ids: [],
    started_at: '2026-10-20T10:00:00Z',
    state: 'live',
    stopped_at: null,
    title: 'Annual first',
    type: 'paywall',
    variants: [{ title: 'Monthly', weight: 40 }, { title: 'Annual', weight: 60 }],
};

const page = { data: [summary], meta: { pagination: { count: 1, page: 1, pages: 1 } } };

const shown = (placement: string, name: string, variation: null | string) => ({
    paywall_id: `${name}-id`,
    paywall_title: name,
    placement_id: placement === 'Onboarding' ? PLACEMENT_A : PLACEMENT_B,
    placement_title: placement,
    variation_id: variation,
});

const detail = {
    ...summary,
    goal: 'More annual plans',
    variants: [
        { flows: [], paywalls: [shown('Onboarding', 'Monthly paywall', 'v1'), shown('Settings', 'Plain', 'v2')], title: 'Monthly', weight: 40 },
        { flows: [], paywalls: [shown('Onboarding', 'Annual paywall', 'v3'), shown('Settings', 'Plain', null)], title: 'Annual', weight: 60 },
    ],
};

describe('cross-ab-tests', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    const run = (line: string) => runCommand(`cross-ab-tests ${line} --app ${TEST_APP_ID}`, { root: ROOT });

    it('list asks for flow tests by default', async () => {
        fetchStub = mockFetch([page]);
        await run('list');

        assertFetch({
            callIndex: 0,
            method: 'GET',
            path: `${BASE}/`,
            query: { 'page[number]': '1', 'page[size]': '20', 'type': 'flow' },
            stub: fetchStub,
        });
    });

    it('list passes the filters on, and shows the placements and the variants of each test', async () => {
        fetchStub = mockFetch([page]);

        const { stdout } = await run(`list --type paywall --state live --placement ${PLACEMENT_A} --placement ${PLACEMENT_B} --search annual`);

        assertFetch({
            callIndex: 0,
            method: 'GET',
            path: `${BASE}/`,
            query: {
                'filter[placement_id]': `${PLACEMENT_A},${PLACEMENT_B}`,
                'filter[search]': 'annual',
                'filter[state]': 'live',
                'page[number]': '1',
                'page[size]': '20',
                'type': 'paywall',
            },
            stub: fetchStub,
        });

        expect(stdout).to.contain(`Placements: Onboarding (${PLACEMENT_A}), Settings (${PLACEMENT_B})\nAudience: All users`);
        expect(stdout).to.contain('Variants: Monthly 40, Annual 60\n').and.to.contain('Page 1 of 1 (1 total)');
    });

    it('get shows what each variant shows on each placement', async () => {
        fetchStub = mockFetch([detail]);

        const { stdout } = await run(`get ${TEST_RESOURCE_ID}`);

        assertFetch({ callIndex: 0, method: 'GET', path: `${BASE}/${TEST_RESOURCE_ID}/`, stub: fetchStub });
        expect(stdout).to.contain('Goal: More annual plans');

        expect(stdout).to.contain([
            'Variants:',
            '  - Monthly, weight 40',
            '      Onboarding: Monthly paywall (Monthly paywall-id), variation v1',
            '      Settings: Plain (Plain-id), variation v2',
            '  - Annual, weight 60',
            '      Onboarding: Annual paywall (Annual paywall-id), variation v3',
            '      Settings: Plain (Plain-id)\n',
        ].join('\n'));
    });

    it('get --json prints the answer of a flow test as it came', async () => {
        const flow = { flow_id: 'f1', flow_name: 'Short', placement_id: PLACEMENT_A, placement_title: 'Onboarding', variation_id: 'v1' };
        const flowTest = { ...detail, type: 'flow', variants: [{ flows: [flow], paywalls: [], title: 'Short', weight: 100 }] };

        fetchStub = mockFetch([flowTest, flowTest]);

        expect(JSON.parse((await run(`get ${TEST_RESOURCE_ID} --json`)).stdout)).to.deep.equal(flowTest);
        expect((await run(`get ${TEST_RESOURCE_ID}`)).stdout).to.contain('Onboarding: Short (f1), variation v1');
    });

    it('get refuses an id that is no UUID with no request, and names the list of these tests', async () => {
        fetchStub = mockFetch();

        const { error } = await run('get nope');

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('cross-ab-tests list');
        expect(fetchStub.callCount).to.equal(0);
    });
});
