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
