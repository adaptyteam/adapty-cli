import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

import {
    ASA_API_BASE,
    assertFetch,
    EMPTY_LIST_RESPONSE,
    mockFetch,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

const PERIOD = { date_from: '2026-07-01', date_to: '2026-07-31' };

const READY_GROUP = { detail: null, status: 'ready' };

const SUGGESTIONS_RESPONSE = {
    keywords: [
        {
            category: 'generic',
            competitors: [{ adam_id: 111, icon_url: null, name: 'Headspace' }],
            country: 'US',
            decision: { confidence: 0.9, score: 3.6 },
            existing_status: null,
            organic_rank: 4,
            popularity: 62,
            relevance: 90,
            text: 'meditation app',
        },
    ],
    meta: { pagination: { count: 1, page: 1, pages: 1 } },
    preparation: {
        brand: READY_GROUP,
        competitor: READY_GROUP,
        competitors: [],
        decision: READY_GROUP,
        detail: null,
        generic: READY_GROUP,
        status: 'ready',
    },
    summary: { by_category: { generic: 1 }, hidden_existing: 2, total: 1, with_decision: 1 },
};

function sentBody(stub: sinon.SinonStub, callIndex: number): unknown {
    const init = stub.getCall(callIndex).args[1] as RequestInit;

    return JSON.parse(init.body as string) as unknown;
}

describe('asa reads', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    it('campaigns list asks for metadata only, with no reporting window', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa campaigns list');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/campaigns/', stub: fetchStub });
        const { searchParams } = new URL(fetchStub.getCall(0).args[0] as string);
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions -- FIXME if you see this
        expect(searchParams.has('date_from')).to.be.false;
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions -- FIXME if you see this
        expect(searchParams.has('date_to')).to.be.false;
    });

    it('campaigns list no longer accepts the period flags', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const { error } = await runCommand('asa campaigns list --date-from 2026-07-01');
        expect(error?.message).to.contain('--date-from');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('search-terms list still forwards the reporting window', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa search-terms list --date-from 2026-07-01 --date-to 2026-07-31');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/search-terms/',
            query: PERIOD,
            stub: fetchStub,
        });
    });

    it('keywords list scopes the read to one ad group and one status', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`asa keywords list --ad-group ${TEST_RESOURCE_ID} --campaign ${TEST_APP_ID} --status ACTIVE`);

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/keywords/',
            query: { ad_group_id: TEST_RESOURCE_ID, campaign_id: TEST_APP_ID, status: 'ACTIVE' },
            stub: fetchStub,
        });
    });

    it('a repeated id filter travels as repeated query params', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`asa ads list --ad-group ${TEST_RESOURCE_ID} --ad-group ${TEST_APP_ID}`);
        const url = fetchStub.getCall(0).args[0] as string;
        expect(new URL(url).searchParams.getAll('ad_group_id')).to.deep.equal([TEST_RESOURCE_ID, TEST_APP_ID]);
    });

    it('a filter id that is not a UUID is refused before the call', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const { error } = await runCommand('asa creatives list --app not-a-uuid');
        expect(error?.message).to.contain('UUIDs printed by the matching list command');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('search-terms list rejects a malformed date before calling anything', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const { error } = await runCommand('asa search-terms list --date-from 01-07-2026');
        expect(error?.message).to.contain('YYYY-MM-DD');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns get asks for one campaign', async () => {
        fetchStub = mockFetch([{ internal_id: TEST_RESOURCE_ID, name: 'Winter push' }]);
        await runCommand(`asa campaigns get ${TEST_RESOURCE_ID}`);
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: `/campaigns/${TEST_RESOURCE_ID}/`, stub: fetchStub });
    });

    it('campaigns get refuses a non-UUID id without a request', async () => {
        fetchStub = mockFetch([{}]);
        const { error } = await runCommand('asa campaigns get not-a-uuid');
        expect(error?.message).to.contain('Invalid campaign ID');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('ad-groups list and get hit their paths', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE, { internal_id: TEST_RESOURCE_ID }]);
        await runCommand('asa ad-groups list');
        await runCommand(`asa ad-groups get ${TEST_RESOURCE_ID}`);
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/ad-groups/', stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: `/ad-groups/${TEST_RESOURCE_ID}/`, stub: fetchStub });
    });

    it('negative keywords list forwards the campaign-level-only filter', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa negative-keywords list --campaign-level-only');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/negative-keywords/',
            query: { campaign_level_only: 'true' },
            stub: fetchStub,
        });
    });

    it('keywords, search terms and negative keywords list from their own paths', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa keywords list');
        await runCommand('asa search-terms list');
        await runCommand('asa negative-keywords list');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/keywords/', stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: '/search-terms/', stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 2, method: 'GET', path: '/negative-keywords/', stub: fetchStub });
    });

    it('ads list surfaces why an ad is not serving', async () => {
        fetchStub = mockFetch([
            {
                data: [{ internal_id: TEST_RESOURCE_ID, name: 'Summer ad', serving_state_reasons: ['CREATIVE_PENDING_REVIEW'], serving_status: 'NOT_RUNNING' }],
                meta: { pagination: { count: 1, page: 1, pages: 1 } },
            },
        ]);

        const { stdout } = await runCommand('asa ads list');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/ads/', stub: fetchStub });
        expect(stdout).to.contain('CREATIVE_PENDING_REVIEW');
    });

    it('ads get, product-pages and creatives lists hit their paths', async () => {
        fetchStub = mockFetch([{ internal_id: TEST_RESOURCE_ID }, EMPTY_LIST_RESPONSE, EMPTY_LIST_RESPONSE]);
        await runCommand(`asa ads get ${TEST_RESOURCE_ID}`);
        await runCommand('asa product-pages list');
        await runCommand('asa creatives list');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: `/ads/${TEST_RESOURCE_ID}/`, stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: '/product-pages/', stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 2, method: 'GET', path: '/creatives/', stub: fetchStub });
    });

    it('automations list, get and runs hit their paths', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE, { id: TEST_RESOURCE_ID, name: 'rule' }, EMPTY_LIST_RESPONSE]);
        await runCommand('asa automations list');
        await runCommand(`asa automations get ${TEST_RESOURCE_ID}`);
        await runCommand(`asa automations runs ${TEST_RESOURCE_ID}`);
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/automations/', stub: fetchStub });
        assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'GET', path: `/automations/${TEST_RESOURCE_ID}/`, stub: fetchStub });

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 2,
            method: 'GET',
            path: `/automations/${TEST_RESOURCE_ID}/runs/`,
            stub: fetchStub,
        });
    });

    it('paginates every list the same way', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa keywords list --page 3 --page-size 100');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/keywords/',
            query: { 'page[number]': '3', 'page[size]': '100' },
            stub: fetchStub,
        });
    });

    it('waits out a rate-limited 429 once and then succeeds', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch');

        fetchStub.onFirstCall().resolves(
            new Response(JSON.stringify({ errors: [{ error_code: 'cli_rate_limit_exceeded', message: 'slow down' }] }), {
                headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
                status: 429,
            }),
        );

        fetchStub.onSecondCall().resolves(
            new Response(JSON.stringify(EMPTY_LIST_RESPONSE), { headers: { 'Content-Type': 'application/json' }, status: 200 }),
        );

        const { error, stderr } = await runCommand('asa campaigns list');
        expect(error).to.equal(undefined);
        expect(stderr).to.contain('retrying once');
        expect(fetchStub.callCount).to.equal(2);
    });

    it('a second consecutive 429 surfaces instead of looping', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch').callsFake(
            // eslint-disable-next-line @typescript-eslint/require-await -- FIXME if you see this
            async () =>
                new Response(JSON.stringify({ errors: [{ error_code: 'cli_analytics_busy', message: 'busy' }] }), {
                    headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
                    status: 429,
                }),
        );

        const { error } = await runCommand('asa campaigns list');
        expect(error?.message).to.contain('busy');
        expect(fetchStub.callCount).to.equal(2);
    });

    it('a cool-down 429 is never retried', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch').resolves(
            new Response(JSON.stringify({ errors: [{ error_code: 'cli_cooldown_active', message: 'cool down' }] }), {
                headers: { 'Content-Type': 'application/json', 'Retry-After': '300' },
                status: 429,
            }),
        );

        const { error } = await runCommand('asa campaigns list');
        expect(error?.message).to.contain('cool down');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('keeps the retry notice on stderr under --json, with stdout still parseable', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch');

        fetchStub.onFirstCall().resolves(
            new Response(JSON.stringify({ errors: [{ error_code: 'cli_rate_limit_exceeded', message: 'slow down' }] }), {
                headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
                status: 429,
            }),
        );

        fetchStub.onSecondCall().resolves(
            new Response(JSON.stringify(EMPTY_LIST_RESPONSE), { headers: { 'Content-Type': 'application/json' }, status: 200 }),
        );

        const { error, stderr, stdout } = await runCommand('asa campaigns list --json');
        expect(error).to.equal(undefined);
        expect(stderr).to.contain('Rate limited (cli_rate_limit_exceeded)');
        expect(fetchStub.callCount).to.equal(2);

        expect(() => {
            JSON.parse(stdout);
        }).to.not.throw();
    });

    it('waits out a 503 with a Retry-After, so an upstream outage is not the caller problem', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch');

        fetchStub.onFirstCall().resolves(
            new Response(JSON.stringify({ errors: [{ error_code: 'cli_upstream_unavailable', message: 'upstream down' }] }), {
                headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
                status: 503,
            }),
        );

        fetchStub.onSecondCall().resolves(
            new Response(JSON.stringify(EMPTY_LIST_RESPONSE), { headers: { 'Content-Type': 'application/json' }, status: 200 }),
        );

        const { error, stderr } = await runCommand('asa campaigns list');
        expect(error).to.equal(undefined);
        expect(stderr).to.contain('Temporarily unavailable');
        expect(fetchStub.callCount).to.equal(2);
    });

    it('surfaces a 503 that carries no Retry-After instead of guessing a wait', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch').resolves(
            new Response(JSON.stringify({ errors: [{ error_code: 'cli_upstream_unavailable', message: 'upstream down' }] }), {
                headers: { 'Content-Type': 'application/json' },
                status: 503,
            }),
        );

        const { error } = await runCommand('asa campaigns list');
        expect(error?.message).to.contain('upstream down');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('names a truncated 200 instead of failing on an undefined body', async () => {
        fetchStub = sinon
            .stub(globalThis, 'fetch')
            .resolves(new Response('', { headers: { 'Content-Type': 'application/json' }, status: 200 }));

        const { error } = await runCommand('asa campaigns list');
        expect(error?.message).to.contain('not JSON');
        expect(error?.message).to.not.contain('undefined');
    });

    it('retries a dropped read once, and only for reads', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch');
        fetchStub.onFirstCall().rejects(new TypeError('fetch failed'));

        fetchStub.onSecondCall().resolves(
            new Response(JSON.stringify(EMPTY_LIST_RESPONSE), { headers: { 'Content-Type': 'application/json' }, status: 200 }),
        );

        const { error } = await runCommand('asa campaigns list');
        expect(error).to.equal(undefined);
        expect(fetchStub.callCount).to.equal(2);
    });

    it('gives up when a read keeps dropping', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch').rejects(new TypeError('fetch failed'));

        const { error } = await runCommand('asa campaigns list');
        expect(error?.message).to.contain('fetch failed');
        expect(fetchStub.callCount).to.equal(2);
    });

    it('accepts big pages up to the server cap and refuses above it', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa campaigns list --page-size 1000');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/campaigns/',
            query: { 'page[number]': '1', 'page[size]': '1000' },
            stub: fetchStub,
        });

        const { error } = await runCommand('asa keywords list --page-size 1001');
        expect(error?.message).to.contain('1000');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('keywords recommend posts the grid filters for one app and country, paged through the query', async () => {
        fetchStub = mockFetch([SUGGESTIONS_RESPONSE]);

        const { stdout } = await runCommand(
            'asa keywords recommend --adam-id 1668337467 --country us --type generic --page 2 --page-size 300',
        );

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'POST',
            path: '/keyword-suggestions/keywords/',
            query: { 'page[number]': '2', 'page[size]': '300' },
            stub: fetchStub,
        });

        expect(sentBody(fetchStub, 0)).to.deep.equal({
            filters: { adam_id: 1_668_337_467, categories: ['generic'], country: 'US' },
        });

        expect(stdout).to.contain('Preparation: ready');
        expect(stdout).to.contain('Hidden Existing: 2');
        expect(stdout).to.contain('Text: meditation app\nCategory: generic\nRelevance: 90');
        expect(stdout).to.contain('Competitors: Headspace');
        expect(stdout).to.contain('Page 1 of 1 (1 total)');
    });

    it('keywords recommend maps --type brand onto my_brand and sends no categories without --type', async () => {
        fetchStub = mockFetch([SUGGESTIONS_RESPONSE]);

        await runCommand('asa keywords recommend --adam-id 1668337467 --country US --type brand');
        await runCommand('asa keywords recommend --adam-id 1668337467 --country US');

        expect(sentBody(fetchStub, 0)).to.deep.equal({
            filters: { adam_id: 1_668_337_467, categories: ['my_brand'], country: 'US' },
        });

        expect(sentBody(fetchStub, 1)).to.deep.equal({ filters: { adam_id: 1_668_337_467, country: 'US' } });

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 1,
            method: 'POST',
            path: '/keyword-suggestions/keywords/',
            query: { 'page[number]': '1', 'page[size]': '100' },
            stub: fetchStub,
        });
    });

    it('keywords recommend maps --type competitor onto the competitors route and lists the competitors', async () => {
        fetchStub = mockFetch([
            {
                ...SUGGESTIONS_RESPONSE,
                competitors: [{ adam_id: 111, icon_url: null, name: 'Headspace', status: 'ready' }],
            },
        ]);

        const { stdout } = await runCommand('asa keywords recommend --adam-id 1668337467 --country GB --type competitor');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'POST',
            path: '/keyword-suggestions/competitors/keywords/',
            stub: fetchStub,
        });

        expect(sentBody(fetchStub, 0)).to.deep.equal({ filters: { adam_id: 1_668_337_467, country: 'GB' } });
        expect(stdout).to.contain('Competitors:\nAdam ID: 111\nName: Headspace\nStatus: ready');
    });

    it('keywords recommend hints at a re-read while the preparation is in progress', async () => {
        fetchStub = mockFetch([
            {
                ...SUGGESTIONS_RESPONSE,
                keywords: [],
                preparation: { ...SUGGESTIONS_RESPONSE.preparation, status: 'in_progress' },
            },
        ]);

        const { stdout } = await runCommand('asa keywords recommend --adam-id 1668337467 --country US');

        expect(stdout).to.contain('Preparation: in_progress');
        expect(stdout).to.contain('read again in 30–60 seconds');
        expect(stdout).to.contain('No keywords on this page.');
    });

    it('keywords recommend --json prints the raw snake_case DTO unchanged', async () => {
        fetchStub = mockFetch([SUGGESTIONS_RESPONSE]);

        const { stdout } = await runCommand('asa keywords recommend --adam-id 1668337467 --country US --json');

        expect(JSON.parse(stdout)).to.deep.equal(SUGGESTIONS_RESPONSE);
    });

    it('keywords recommend refuses a bad adam id, country or type before the network', async () => {
        fetchStub = mockFetch([SUGGESTIONS_RESPONSE]);
        const badId = await runCommand('asa keywords recommend --adam-id abc --country US');
        const noCountry = await runCommand('asa keywords recommend --adam-id 1');
        const badCountry = await runCommand('asa keywords recommend --adam-id 1 --country USA');
        const twoCountries = await runCommand('asa keywords recommend --adam-id 1 --country US --country GB');
        const badType = await runCommand('asa keywords recommend --adam-id 1 --country US --type organic');

        expect(badId.error?.message).to.contain('--adam-id');
        expect(badId.error?.oclif?.exit).to.equal(2);
        expect(noCountry.error?.message).to.contain('Missing required flag country');
        expect(badCountry.error?.message).to.contain('--country');
        expect(twoCountries.error?.message).to.contain('--country');
        expect(badType.error?.message).to.contain('--type');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history list hits its path and maps every filter, repeatable ones included', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        await runCommand(
            'asa change-history list --date-from 2026-07-01 --date-to 2026-07-14 '
            + `--campaign-group ${TEST_APP_ID} --entity-type Campaign --entity-type Keyword --event-type UPDATE `
            + '--user-type CUSTOMER_API --campaign 789012 --ad-group 345678 --ad-group 345679 --entity-id 111 '
            + '--user 222 --txn txn_1 --page 2 --page-size 50',
        );

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/change-history/',
            query: {
                'campaign_group_id': TEST_APP_ID,
                'campaign_id': '789012',
                'date_from': '2026-07-01',
                'date_to': '2026-07-14',
                'entity_id': '111',
                'event_type': 'UPDATE',
                'page[number]': '2',
                'page[size]': '50',
                'txn_id': 'txn_1',
                'user_id': '222',
                'user_type': 'CUSTOMER_API',
            },
            stub: fetchStub,
        });

        const { searchParams } = new URL(fetchStub.getCall(0).args[0] as string);
        expect(searchParams.getAll('entity_type')).to.deep.equal(['Campaign', 'Keyword']);
        expect(searchParams.getAll('ad_group_id')).to.deep.equal(['345678', '345679']);
        expect(searchParams.has('fields')).to.equal(false);
    });

    it('change-history list --fields asks the server for flat rows with page size 10', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID} --fields`);

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/change-history/',
            query: { 'campaign_group_id': TEST_APP_ID, 'fields': 'true', 'page[size]': '10' },
            stub: fetchStub,
        });
    });

    it('change-history list --fields refuses an explicit big page before the network', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const { error } = await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID} --fields --page-size 20`);

        expect(error?.message).to.contain('--page-size');
        expect(error?.oclif?.exit).to.equal(2);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history list refuses a bad campaign group, entity type and date before the network', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const badGroup = await runCommand('asa change-history list --campaign-group not-a-uuid');
        const badType = await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID} --entity-type Nope`);
        const badDate = await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID} --date-from 01-07-2026`);

        expect(badGroup.error?.message).to.contain('Invalid campaign group ID');
        expect(badGroup.error?.oclif?.exit).to.equal(2);
        expect(badType.error?.message).to.contain('--entity-type');
        expect(badDate.error?.message).to.contain('YYYY-MM-DD');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history list requires a campaign group before the network', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const { error } = await runCommand('asa change-history list');

        expect(error?.message).to.contain('campaign-group');
        expect(error?.oclif?.exit).to.equal(2);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history list refuses a 15-day span before the network', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        const { error } = await runCommand(
            `asa change-history list --campaign-group ${TEST_APP_ID} --date-from 2026-07-01 --date-to 2026-07-15`,
        );

        expect(error?.message).to.contain('at most 14 days');
        expect(error?.oclif?.exit).to.equal(2);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history list sends a 14-day span', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID} --date-from 2026-07-01 --date-to 2026-07-14`);

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/change-history/',
            query: { campaign_group_id: TEST_APP_ID, date_from: '2026-07-01', date_to: '2026-07-14' },
            stub: fetchStub,
        });
    });

    it('change-history list prints rows and the page footer', async () => {
        fetchStub = mockFetch([
            {
                data: [{ entity_type: 'Campaign', event_type: 'UPDATE', transaction_id: 'txn_a' }],
                meta: { pagination: { count: 1, page: 1, pages: 1 } },
            },
        ]);

        const { stdout } = await runCommand(`asa change-history list --campaign-group ${TEST_APP_ID}`);

        expect(stdout).to.contain('Event Type: UPDATE');
        expect(stdout).to.contain('Transaction ID: txn_a');
        expect(stdout).to.contain('Page 1 of 1 (1 total)');
    });

    it('change-history get asks for one detail id', async () => {
        fetchStub = mockFetch([{ changes: [], detail_id: 'Campaign.444555666.txn_a' }]);
        await runCommand(`asa change-history get Campaign.444555666.txn_a --campaign-group ${TEST_APP_ID}`);

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/change-history/Campaign.444555666.txn_a/',
            query: { campaign_group_id: TEST_APP_ID },
            stub: fetchStub,
        });
    });

    it('change-history get requires a campaign group before the network', async () => {
        fetchStub = mockFetch([{}]);
        const { error } = await runCommand('asa change-history get Campaign.444555666.txn_a');

        expect(error?.message).to.contain('campaign-group');
        expect(error?.oclif?.exit).to.equal(2);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('change-history get refuses a malformed detail id without a request', async () => {
        fetchStub = mockFetch([{}]);
        const garbage = await runCommand(`asa change-history get garbage-without-dots --campaign-group ${TEST_APP_ID}`);
        const traversal = await runCommand(`asa change-history get ../campaigns --campaign-group ${TEST_APP_ID}`);

        expect(garbage.error?.message).to.contain('Invalid detail ID');
        expect(garbage.error?.oclif?.exit).to.equal(2);
        expect(traversal.error?.message).to.contain('Invalid detail ID');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('search-terms low-volume sends the app and every filter to the low volume route', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        await runCommand(
            'asa search-terms low-volume --adam-id 1668337467 --date-from 2026-07-01 --date-to 2026-07-28 '
            + '--country us --country DE --targeting-status new --targeting-status negative --search shoes '
            + '--min-impressions 50 --order-by local_spend --order asc --page 2 --page-size 50',
        );

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/search-terms/low-volume/',
            query: {
                'adam_id': '1668337467',
                'date_from': '2026-07-01',
                'date_to': '2026-07-28',
                'min_impressions': '50',
                'order': 'asc',
                'order_by': 'local_spend',
                'page[number]': '2',
                'page[size]': '50',
                'search': 'shoes',
            },
            stub: fetchStub,
        });

        const { searchParams } = new URL(fetchStub.getCall(0).args[0] as string);
        expect(searchParams.getAll('country_or_region')).to.deep.equal(['US', 'DE']);
        expect(searchParams.getAll('targeting_status')).to.deep.equal(['new', 'negative']);
    });

    it('search-terms low-volume leaves the period and the order to the server and prints the rows unchanged under --json', async () => {
        const response = {
            data: [{ country_or_region: 'US', local_spend: '5.00', matched_campaign_ids: [], search_term: 'red shoes', targeting_status: 'new', ttr: null }],
            meta: { pagination: { count: 1, page: 1, pages: 1 } },
        };

        fetchStub = mockFetch([response]);

        const { stdout } = await runCommand('asa search-terms low-volume --adam-id 1668337467 --json');

        const { searchParams } = new URL(fetchStub.getCall(0).args[0] as string);
        expect([...searchParams.keys()]).to.have.members(['adam_id', 'page[number]', 'page[size]']);
        expect(JSON.parse(stdout)).to.deep.equal(response);
    });

    it('search-terms low-volume refuses a missing app, a bad country, mark or date before the network', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        const noApp = await runCommand('asa search-terms low-volume');
        const badCountry = await runCommand('asa search-terms low-volume --adam-id 1 --country USA');
        const badMark = await runCommand('asa search-terms low-volume --adam-id 1 --targeting-status blocked');
        const badDate = await runCommand('asa search-terms low-volume --adam-id 1 --date-from 01-07-2026');

        expect(noApp.error?.message).to.contain('adam-id');
        expect(badCountry.error?.message).to.contain('--country');
        expect(badCountry.error?.oclif?.exit).to.equal(2);
        expect(badMark.error?.message).to.contain('--targeting-status');
        expect(badDate.error?.message).to.contain('YYYY-MM-DD');
        expect(fetchStub.callCount).to.equal(0);
    });
});
