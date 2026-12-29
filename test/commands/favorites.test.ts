import { join } from 'node:path';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { EMPTY_LIST_RESPONSE, mockFetch, requestOf, restoreFetch, TEST_APP_ID, TEST_RESOURCE_ID } from '../helpers/mock-fetch.js';
import { routeFetch } from '../helpers/route-fetch.js';

import type * as sinon from 'sinon';

const ROOT = join(import.meta.dirname, '..', '..');
const FAVORITES = `/api/v1/developer/apps/${TEST_APP_ID}/favorites/`;
const PLACEMENT_ID = '770e8400-e29b-41d4-a716-446655440002';
const NO_FAVORITES = { ab_test_ids: [], flow_ids: [], paywall_ids: [], placement_ids: [] };

const LISTS = ['flows list', 'paywalls list', 'placements list', 'ab-tests list', 'cross-ab-tests list'];

const test = {
    ab_test_id: TEST_RESOURCE_ID,
    placement: null,
    placements: [],
    priority: null,
    segment_ids: [],
    started_at: null,
    state: 'draft',
    stopped_at: null,
    title: 'Annual first',
    type: 'flow',
    variants: [],
};

describe('favorites', () => {
    let stub: sinon.SinonStub | undefined;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        if (stub !== undefined) {
            restoreFetch(stub);
        }

        stub = undefined;
        delete process.env.ADAPTY_TOKEN;
    });

    const run = (line: string) => runCommand(`${line} --app ${TEST_APP_ID}`, { root: ROOT });

    /** 204 as the server sends it: no body and no JSON content type. */
    const answerNoContent = (statuses: number[]): sinon.SinonStub => {
        stub = mockFetch();

        for (const [index, status] of statuses.entries()) {
            stub.onCall(index).callsFake(() => Promise.resolve(new Response(null, { status })));
        }

        return stub;
    };

    for (const list of LISTS) {
        it(`${list} --favorites asks the server for the favorites only`, async () => {
            stub = mockFetch([EMPTY_LIST_RESPONSE]);
            const { error } = await run(`${list} --favorites`);

            expect(error).to.equal(undefined);
            expect(new URL(requestOf(stub, 0).url).searchParams.get('filter[is_favorite]')).to.equal('true');
        });

        it(`${list} sends no favorites filter without the flag`, async () => {
            stub = mockFetch([EMPTY_LIST_RESPONSE]);
            await run(list);

            expect(new URL(requestOf(stub, 0).url).searchParams.has('filter[is_favorite]')).to.equal(false);
        });
    }

    for (const topic of ['ab-tests', 'cross-ab-tests']) {
        it(`${topic} list shows whether a test is a favorite, and nothing when the server does not say`, async () => {
            stub = mockFetch([{
                data: [{ ...test, is_favorite: true }, { ...test, is_favorite: false }, test],
                meta: { pagination: { count: 3, page: 1, pages: 1 } },
            }]);

            const { stdout } = await run(`${topic} list`);

            expect(stdout.match(/^Favorite: .*$/gm)).to.deep.equal(['Favorite: yes', 'Favorite: no']);
        });
    }

    it('list groups the ids by type, without the empty groups', async () => {
        stub = mockFetch([{ ...NO_FAVORITES, flow_ids: [TEST_RESOURCE_ID], placement_ids: [PLACEMENT_ID] }]);

        const { stdout } = await run('favorites list');

        expect(new URL(requestOf(stub, 0).url).pathname).to.equal(FAVORITES);
        expect(stdout.trim()).to.equal(`Flows:\n  - ${TEST_RESOURCE_ID}\nPlacements:\n  - ${PLACEMENT_ID}`);
    });

    it('list says that there are none', async () => {
        stub = mockFetch([NO_FAVORITES]);

        const { stdout } = await run('favorites list');

        expect(stdout.trim()).to.equal('No favorites in this app.');
    });

    for (const { command, isFavorite, method, said } of [
        { command: 'add', isFavorite: true, method: 'PUT', said: 'Added to your favorites: A/B test' },
        { command: 'remove', isFavorite: false, method: 'DELETE', said: 'Removed from your favorites: A/B test' },
    ]) {
        it(`${command} sends the mark and reports it, though the answer has no body`, async () => {
            const fetch = answerNoContent([204]);
            const { stdout } = await run(`favorites ${command} ab_test ${TEST_RESOURCE_ID}`);
            const request = requestOf(fetch, 0);

            expect(request.method).to.equal(method);
            expect(new URL(request.url).pathname).to.equal(`${FAVORITES}ab_test/${TEST_RESOURCE_ID}/`);
            expect(stdout.trim()).to.equal(`${said} ${TEST_RESOURCE_ID}`);
        });

        it(`${command} --json prints the mark`, async () => {
            answerNoContent([204]);
            const { stdout } = await run(`favorites ${command} flow ${TEST_RESOURCE_ID} --json`);

            expect(JSON.parse(stdout)).to.deep.equal({ is_favorite: isFavorite, object_id: TEST_RESOURCE_ID, type: 'flow' });
        });

        it(`${command} is sent again after a server failure`, async () => {
            const fetch = answerNoContent([503, 204]);
            const { error } = await run(`favorites ${command} flow ${TEST_RESOURCE_ID}`);

            expect(error).to.equal(undefined);
            expect(fetch.callCount).to.equal(2);
        });

        for (const { args, name, text } of [
            { args: `segment ${TEST_RESOURCE_ID}`, name: 'an unknown type', text: 'flow, paywall, placement, ab_test' },
            { args: 'flow not-a-uuid', name: 'an id that is not a UUID', text: 'Invalid object ID format' },
        ]) {
            it(`${command} refuses ${name} before any request`, async () => {
                stub = mockFetch();
                const { error } = await run(`favorites ${command} ${args}`);

                expect(error?.message).to.contain(text);
                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(stub.callCount).to.equal(0);
            });
        }
    }

    it('add shows the server refusal of an object that is not in the app', async () => {
        const message = 'The object to add to favorites does not exist in this app.';

        ({ stub } = routeFetch([{
            answers: [{ body: { error_code: 'validation_error', errors: { non_field_errors: [message] }, status_code: 404 }, status: 404 }],
            method: 'PUT',
            path: /\/favorites\//,
        }]));

        const { error, stdout } = await run(`favorites add flow ${TEST_RESOURCE_ID}`);

        expect(error?.message).to.contain(message);
        expect(error?.oclif?.exit).to.not.equal(0);
        expect(stdout).to.equal('');
    });
});
