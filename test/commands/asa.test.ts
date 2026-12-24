import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { ASA_API_BASE, assertFetch, EMPTY_LIST_RESPONSE, mockFetch, mockFetchFailure, restoreFetch } from '../helpers/mock-fetch.js';

import type sinon from 'sinon';

const ME_RESPONSE = {
    access_source: 'payg',
    apple_credentials_status: 'active',
    company_id: '550e8400-e29b-41d4-a716-446655440000',
};

describe('asa', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
        delete process.env.ADAPTY_ASA_API_URL;
    });

    it('whoami calls GET /me on the ASA host', async () => {
        fetchStub = mockFetch([ME_RESPONSE]);
        const { stdout } = await runCommand('asa whoami');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/me/', stub: fetchStub });
        expect(stdout).to.contain('Access Source: payg');
        expect(stdout).to.not.contain('asa connect');
    });

    it('whoami nudges to connect when Apple Ads is missing', async () => {
        fetchStub = mockFetch([{ ...ME_RESPONSE, apple_credentials_status: 'unset' }]);
        const { stdout } = await runCommand('asa whoami');
        expect(stdout).to.contain('adapty asa connect');
    });

    it('whoami explains that a company without access can still connect', async () => {
        fetchStub = mockFetch([{ ...ME_RESPONSE, access_source: 'none', apple_credentials_status: 'unset' }]);
        const { stdout } = await runCommand('asa whoami');
        expect(stdout).to.contain('Access Source: none');
        expect(stdout).to.contain('No Ads Manager access');
        expect(stdout).to.contain('trial');
        expect(stdout).to.contain('402');
    });

    it('whoami reports trial access and says it ends with the trial', async () => {
        fetchStub = mockFetch([{ ...ME_RESPONSE, access_source: 'trial' }]);
        const { stdout } = await runCommand('asa whoami');
        expect(stdout).to.contain('Access Source: trial');
        expect(stdout).to.contain('Ads Manager trial');
        expect(stdout).to.not.contain('402');
    });

    it('whoami prints the budgets this company actually gets', async () => {
        fetchStub = mockFetch([
            {
                ...ME_RESPONSE,
                limits: {
                    keywords_read_burst_limit: 15,
                    keywords_read_limit_per_minute: 90,
                    max_breakdown_rows_per_page: 10_000,
                    metrics_burst_limit: 5,
                    metrics_inflight_limit: 1,
                    metrics_limit_per_minute: 20,
                    read_limit_per_minute: 120,
                },
            },
        ]);

        const { stdout } = await runCommand('asa whoami');
        expect(stdout).to.contain('Keywords Read Burst Limit: 15');
        expect(stdout).to.contain('Metrics Limit Per Minute: 20');
        expect(stdout).to.contain('Max Breakdown Rows Per Page: 10000');
    });

    it('apps list calls GET /apps with pagination', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa apps list --page 2 --page-size 50');

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'GET',
            path: '/apps/',
            query: { 'page[number]': '2', 'page[size]': '50' },
            stub: fetchStub,
        });
    });

    it('orgs list calls GET /campaign-groups', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);
        await runCommand('asa orgs list');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/campaign-groups/', stub: fetchStub });
    });

    it('does not warn about a non-default URL when using the ASA default', async () => {
        fetchStub = mockFetch([ME_RESPONSE]);
        const { stderr } = await runCommand('asa whoami');
        expect(stderr).to.not.contain('non-default API URL');
    });

    it('honours ADAPTY_ASA_API_URL without touching the core API host', async () => {
        process.env.ADAPTY_ASA_API_URL = 'https://asa.dev.example/api/v1/cli';
        fetchStub = mockFetch([ME_RESPONSE]);
        await runCommand('asa whoami');
        assertFetch({ base: 'https://asa.dev.example/api/v1/cli', callIndex: 0, method: 'GET', path: '/me/', stub: fetchStub });
    });

    it('reports the ASA error envelope instead of a bare status code', async () => {
        fetchStub = mockFetchFailure(
            {
                errors: [
                    {
                        error_code: 'ads_manager_subscription_required',
                        field_name: null,
                        message: 'An active Adapty Ads Manager subscription is required to use the CLI.',
                        status_code: 402,
                    },
                ],
            },
            { status: 402 },
        );

        const { error } = await runCommand('asa whoami');
        expect(error?.message).to.contain('subscription is required');
    });

    it('surfaces the throttling message from a 429', async () => {
        fetchStub = mockFetchFailure(
            { errors: [{ error_code: 'cli_rate_limit_exceeded', message: 'Rate limit exceeded. Retry in 7 second(s).' }] },
            // The client waits this long before its one retry; this test reads only the text of the server
            { headers: { 'Retry-After': '0' }, status: 429 },
        );

        const { error } = await runCommand('asa whoami');
        expect(error?.message).to.contain('Retry in 7');
    });
});
