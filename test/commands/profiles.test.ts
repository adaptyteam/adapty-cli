import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { restoreFetch } from '../helpers/mock-fetch.js';
import { APP, runCli, sent, serve, useStreams } from '../helpers/retention-messaging.js';

import type { Answer } from '../helpers/retention-messaging.js';
import type * as sinon from 'sinon';

/**
 * The `profiles` reads are thin: each sends exactly the flags given, adds no default, no mask and no cut, and shows the
 * answer of the API as it is (--json) or as text.
 */

const PROFILE = 'aa0e8400-e29b-41d4-a716-446655440021';
const PREMIUM_LEVEL = 'bb0e8400-e29b-41d4-a716-446655440031';
const GRANT = 'cc0e8400-e29b-41d4-a716-446655440041';
const ATTRIBUTE = 'ee0e8400-e29b-41d4-a716-446655440061';

const subscription = { expires_at: '2027-01-01T00:00:00Z', name: 'Premium', price_usd: 9.99, state: 'active' };

const item = (overrides: Record<string, unknown> = {}) => ({
    advertising_id: null,
    birthday: null,
    created_at: '2026-12-01T10:00:00.000000+0000',
    customer_user_id: 'user-42',
    email: null,
    first_name: null,
    gender: null,
    idfa: null,
    install_date: '2026-12-01T10:00:00.000000+0000',
    introductory_offer_used: null,
    ip_country: 'US',
    last_name: null,
    phone_number: null,
    profile_id: PROFILE,
    promotional_offer_used: 'promo-1',
    store_country: 'US',
    subscription,
    total_revenue_usd: 9.99,
    updated_at: '2026-12-02T10:00:00.000000+0000',
    ...overrides,
});

const DETAIL = {
    data: {
        ...item({ email: 'user@example.com' }),
        access_levels: {
            inherited: [],
            own: [{
                activated_at: '2026-12-01T10:00:00Z',
                expires_at: '2027-01-01T00:00:00Z',
                paid_access_level_id: PREMIUM_LEVEL,
                profile_paid_access_level_id: GRANT,
                title: 'premium',
            }],
            shared: [],
        },
        attribution: { ad_group: null, ad_set: null, campaign: null, channel: 'organic', creative: null, source: 'apple_search_ads', status: 'organic' },
        custom_attributes: [{ id: ATTRIBUTE, name: 'plan_note', value: 'beta' }],
        device: { adapty_sdk_version: '3.4.0', app_build: '12', app_version: '1.2', device: 'iPhone 15', os: 'iOS 18' },
        events: [
            { created_at: '2026-12-02T10:00:00Z', event_type: 'subscription_renewed', profile_event_id: 'dd0e8400-e29b-41d4-a716-446655440052', transaction_id: '2000000002', vendor_product: 'premium.monthly' },
            { created_at: '2026-12-01T10:00:00Z', event_type: 'subscription_started', profile_event_id: 'dd0e8400-e29b-41d4-a716-446655440051', transaction_id: '2000000001', vendor_product: 'premium.monthly' },
        ],
        integration_ids: { amplitude_user_id: 'amp-1', mixpanel_user_id: null },
        is_test_user: true,
        subscription_commitment: null,
    },
};

const NO_ACCESS = { data: { ...DETAIL.data, access_levels: { inherited: [], own: [], shared: [] }, events: [] } };

const page = (items: unknown[]) => ({ data: items, meta: { pagination: { count: items.length, page: 1, pages: 1 } } });

const NOT_FOUND: Answer = { body: { error_code: 'profile_does_not_exist', errors: { non_field_errors: ['Profile not found'] }, status_code: 404 }, status: 404 };
const PAGE_SIZE_REFUSED: Answer = { body: { error_code: 'invalid_value', errors: { 'page[size]': ['Input should be less than or equal to 100'] }, status_code: 400 }, status: 400 };
const LIMIT_REFUSED: Answer = { body: { error_code: 'invalid_value', errors: { events_limit: ['Input should be less than or equal to 1000'] }, status_code: 400 }, status: 400 };

type JsonError = { code?: string; message?: string };

describe('profiles reads', () => {
    let fetchStub: sinon.SinonStub | undefined;
    let restoreStreams: () => void;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
        restoreStreams = useStreams({ terminal: false });
    });

    afterEach(() => {
        if (fetchStub) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }

        restoreStreams();
        delete process.env.ADAPTY_TOKEN;
        process.exitCode = undefined;
    });

    type Row = {
        /** The answer of the API; a usage error sends nothing. */
        answer?: Answer;
        args: string[];
        /** The exit code; none: success. */
        exit?: number;
        id: string;
        /** The whole answer printed by --json. */
        json?: unknown;
        /** The request: `GET <path>` and its query, exactly. */
        path?: string;
        query?: Record<string, string>;
        /** Texts of the human view or of the error. */
        texts?: string[];
    };

    const check = (command: string) => async (row: Row) => {
        fetchStub = serve([row.answer ?? {}]);

        const { error, stdout } = await runCli(['profiles', command, '--app', APP, ...row.args]);
        const json = row.args.includes('--json');
        const exit = json ? process.exitCode : error?.oclif?.exit;
        const requests = sent(fetchStub);

        expect(exit, `exit: ${error?.message ?? ''}`).to.equal(row.exit);

        if (row.path === undefined) {
            expect(requests, 'no request').to.deep.equal([]);
        } else {
            expect(requests.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`GET ${row.path}`]);
            expect(Object.fromEntries(requests[0]?.query ?? []), 'query').to.deep.equal(row.query ?? {});
        }

        if (row.json !== undefined) {
            expect(JSON.parse(stdout), '--json is the answer as it is').to.deep.equal(row.json);
        }

        const failure = json && row.exit !== undefined
            ? (JSON.parse(stdout) as { error: JsonError }).error.message
            : error?.message;

        for (const text of row.texts ?? []) {
            expect(row.exit === undefined ? stdout : failure, text).to.contain(text);
        }
    };

    // external: adapty profiles get sends the given flags and shows the profile
    describe('profiles get', () => {
        const rows: Row[] = [
            {
                answer: { body: DETAIL },
                args: ['--profile', PROFILE, '--json'],
                id: '--profile: the route of the id, no query parameter',
                json: DETAIL,
                path: `/apps/${APP}/profiles/${PROFILE}/`,
            },
            {
                answer: { body: DETAIL },
                args: ['--customer-user-id', 'user+42@x', '--json'],
                id: '--customer-user-id: the customer-user route with the id in the query',
                path: `/apps/${APP}/profiles/by-customer-user-id/`,
                query: { customer_user_id: 'user+42@x' },
            },
            { args: ['--profile', PROFILE, '--customer-user-id', 'user-42'], exit: exitCode.usage, id: 'both: usage error, no request' },
            { args: [], exit: exitCode.usage, id: 'neither: usage error, no request' },
            {
                answer: { body: DETAIL },
                args: ['--profile', PROFILE, '--events-limit', '10', '--json'],
                id: '--events-limit 10: events_limit=10',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                query: { events_limit: '10' },
            },
            {
                answer: LIMIT_REFUSED,
                args: ['--profile', PROFILE, '--events-limit', '1001'],
                exit: exitCode.api,
                id: '--events-limit 1001: sent as is, the API 400 is the error',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                query: { events_limit: '1001' },
                texts: ['Input should be less than or equal to 1000'],
            },
            {
                answer: { body: DETAIL },
                args: ['--profile', PROFILE, '--show-personal-data', '--json'],
                id: '--show-personal-data: show_personal_data=true',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                query: { show_personal_data: 'true' },
            },
            {
                answer: { body: DETAIL },
                args: ['--profile', PROFILE],
                id: 'no --json: the fields, the access levels, the attributes, the integration IDs, the test user flag and the events',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                texts: [
                    'Subscription:\n  Expires At: 2027-01-01T00:00:00Z\n  Name: Premium',
                    '  State: active',
                    'Access Levels:\n  Own:\n    - Activated At: 2026-12-01T10:00:00Z',
                    '      Title: premium',
                    `Custom Attributes:\n  - ID: ${ATTRIBUTE}\n    Name: plan_note\n    Value: beta`,
                    'Integration IDs:\n  Amplitude User ID: amp-1',
                    'Is Test User: true',
                    'Events, newest first (2):',
                    'Created               Event                 Product          Transaction ID',
                    '2026-12-02T10:00:00Z  subscription_renewed  premium.monthly  2000000002',
                ],
            },
            {
                answer: { body: NO_ACCESS },
                args: ['--profile', PROFILE],
                id: 'no --json, a profile with no access level and no event: the view says so',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                texts: ['No access levels.\n\nNo events.'],
            },
            {
                answer: NOT_FOUND,
                args: ['--profile', PROFILE],
                exit: exitCode.api,
                id: 'API 404 profile_does_not_exist: the not found text, exit 4',
                path: `/apps/${APP}/profiles/${PROFILE}/`,
                texts: ['Profile not found'],
            },
            {
                answer: NOT_FOUND,
                args: ['--customer-user-id', 'nobody', '--json'],
                exit: exitCode.api,
                id: 'API 404 under --json: the error object, exit 4',
                path: `/apps/${APP}/profiles/by-customer-user-id/`,
                query: { customer_user_id: 'nobody' },
                texts: ['Profile not found'],
            },
        ];

        for (const row of rows) {
            it(row.id, () => check('get')(row));
        }
    });

    // external: adapty profiles search sends the query and shows one profile or none
    describe('profiles search', () => {
        const rows: Row[] = [
            {
                answer: { body: page([item()]) },
                args: ['--query', 'user@example.com', '--json'],
                id: '--query: filter[search] and nothing else; --json: data with 1 item',
                json: page([item()]),
                path: `/apps/${APP}/profiles/`,
                query: { 'filter[search]': 'user@example.com' },
            },
            {
                answer: { body: page([]) },
                args: ['--query', 'a+b@x.io', '--json'],
                id: '--query with + and @: the API gets the value unchanged',
                json: page([]),
                path: `/apps/${APP}/profiles/`,
                query: { 'filter[search]': 'a+b@x.io' },
            },
            {
                answer: { body: page([item()]) },
                args: ['--query', 'user-42', '--show-personal-data'],
                id: '--show-personal-data: show_personal_data=true; one profile: a table with 1 row',
                path: `/apps/${APP}/profiles/`,
                query: { 'filter[search]': 'user-42', 'show_personal_data': 'true' },
                texts: [
                    'Profile ID                            Customer user ID  Email  IP country  Subscription  Created',
                    `${PROFILE}  user-42                  US          active        2026-12-01T10:00:00.000000+0000`,
                ],
            },
            {
                answer: { body: page([]) },
                args: ['--query', 'nobody@example.com'],
                id: 'no profile: the empty result line',
                path: `/apps/${APP}/profiles/`,
                query: { 'filter[search]': 'nobody@example.com' },
                texts: ['No profile matches the query exactly.'],
            },
            { args: [], exit: exitCode.usage, id: 'no --query: usage error, no request' },
        ];

        for (const row of rows) {
            it(row.id, () => check('search')(row));
        }
    });

    // external: adapty profiles list sends the page and country flags
    describe('profiles list', () => {
        const rows: Row[] = [
            {
                answer: { body: page([item()]) },
                args: ['--json'],
                id: 'no flags: no query parameter; --json: data and meta.pagination',
                json: page([item()]),
                path: `/apps/${APP}/profiles/`,
            },
            {
                answer: { body: page([item()]) },
                args: ['--country', 'US', '--country', 'DE', '--json'],
                id: '--country US --country DE: filter[ip_country.in]=US,DE',
                path: `/apps/${APP}/profiles/`,
                query: { 'filter[ip_country.in]': 'US,DE' },
            },
            {
                answer: { body: page([item()]) },
                args: ['--page', '2', '--page-size', '20', '--json'],
                id: '--page 2 --page-size 20: page[number]=2, page[size]=20',
                path: `/apps/${APP}/profiles/`,
                query: { 'page[number]': '2', 'page[size]': '20' },
            },
            {
                answer: PAGE_SIZE_REFUSED,
                args: ['--page-size', '101'],
                exit: exitCode.api,
                id: '--page-size 101: sent as is, the API 400 is the error',
                path: `/apps/${APP}/profiles/`,
                query: { 'page[size]': '101' },
                texts: ['Input should be less than or equal to 100'],
            },
            {
                answer: { body: { data: [], meta: { pagination: { count: 0, page: 1, pages: 0 } } } },
                args: [],
                id: 'no profiles: the empty result line and the pagination',
                path: `/apps/${APP}/profiles/`,
                texts: ['No profiles.\nPage 1 of 0 (0 total)'],
            },
        ];

        for (const row of rows) {
            it(row.id, () => check('list')(row));
        }
    });
});
