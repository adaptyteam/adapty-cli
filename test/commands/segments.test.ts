import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import {
    assertFetch,
    EMPTY_LIST_RESPONSE,
    mockFetch,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';
import { removalFailures } from '../helpers/removal.js';

import type sinon from 'sinon';

const SEGMENT_RESPONSE = { description: 'High-value users', id: TEST_RESOURCE_ID, title: 'VIP' };

const segment = (n: number, usedIn?: { ab_tests: number; placements: number }) => ({
    description: n === 5 ? null : `Segment ${n}`,
    id: `660e8400-e29b-41d4-a716-44665544000${n}`,
    title: `S${n}`,
    ...(usedIn === undefined ? {} : { used_in: usedIn }),
});

/** A page as the Developer API answers it once it counts the uses; the last segment comes from an older server. */
const USED_IN_PAGE = {
    data: [
        segment(1, { ab_tests: 1, placements: 2 }),
        segment(2, { ab_tests: 0, placements: 1 }),
        segment(3, { ab_tests: 2, placements: 0 }),
        segment(4, { ab_tests: 0, placements: 0 }),
        segment(5),
    ],
    meta: { pagination: { count: 5, page: 1, pages: 1 } },
};

describe('segments', () => {
    let fetchStub: sinon.SinonStub;

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    it('list calls GET /apps/{app}/segments', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`segments list --app ${TEST_APP_ID}`);
        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/segments/`, stub: fetchStub });
    });

    // External behavior: the user sees where each segment is used before an edit or a delete.
    it('list prints one Used in line per segment, and none when the server sends no used_in', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([USED_IN_PAGE]);

        const { stdout } = await runCommand(`segments list --app ${TEST_APP_ID}`);

        expect(stdout.split('\n---\n')).to.deep.equal([
            'ID: 660e8400-e29b-41d4-a716-446655440001\nTitle: S1\nDescription: Segment 1\nUsed in: 2 placements, 1 A/B test',
            'ID: 660e8400-e29b-41d4-a716-446655440002\nTitle: S2\nDescription: Segment 2\nUsed in: 1 placement',
            'ID: 660e8400-e29b-41d4-a716-446655440003\nTitle: S3\nDescription: Segment 3\nUsed in: 2 A/B tests',
            'ID: 660e8400-e29b-41d4-a716-446655440004\nTitle: S4\nDescription: Segment 4\nUsed in: -',
            'ID: 660e8400-e29b-41d4-a716-446655440005\nTitle: S5\n\nPage 1 of 1 (5 total)\n',
        ]);
    });

    it('list --json prints the page as the server sent it, used_in included', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([USED_IN_PAGE]);

        const { error, stdout } = await runCommand(`segments list --app ${TEST_APP_ID} --json`);

        expect(error).to.equal(undefined);
        expect(JSON.parse(stdout)).to.deep.equal(USED_IN_PAGE);
    });

    it('list passes --page and --page-size to the query', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        const { stdout } = await runCommand(`segments list --app ${TEST_APP_ID} --page 2 --page-size 50`);

        assertFetch({ callIndex: 0, method: 'GET', path: `/apps/${TEST_APP_ID}/segments/`, query: { 'page[number]': '2', 'page[size]': '50' }, stub: fetchStub });
        expect(stdout).to.equal('Page 1 of 1 (0 total)\n');
    });

    it('get calls GET /apps/{app}/segments/{id}', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        fetchStub = mockFetch([SEGMENT_RESPONSE]);
        await runCommand(`segments get ${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`);

        assertFetch({
            callIndex: 0,
            method: 'GET',
            path: `/apps/${TEST_APP_ID}/segments/${TEST_RESOURCE_ID}/`,
            stub: fetchStub,
        });
    });

    it('segments delete asks first: --yes, --json with no --yes, and "n" at a terminal', async () => {
        process.env.ADAPTY_TOKEN = 'test-token';

        expect(await removalFailures({
            answer: { deleted: true, id: TEST_RESOURCE_ID },
            command: ['segments', 'delete'],
            done: `Deleted segment ${TEST_RESOURCE_ID}.`,
            effect: 'Its filters are deleted for good.',
            path: `/apps/${TEST_APP_ID}/segments/${TEST_RESOURCE_ID}/`,
        })).to.deep.equal([]);
    });
});
