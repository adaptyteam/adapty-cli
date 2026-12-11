import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import ProductOffersPush from '../../src/cli/commands/product-offers/push/command.js';
import { exitCode } from '../../src/cli/errors.js';
import {
    assertFetch,
    EMPTY_LIST_RESPONSE,
    mockFetch,
    mockFetchFailure,
    requestOf,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

import type * as sinon from 'sinon';

const PRODUCT_ID = '770e8400-e29b-41d4-a716-446655440002';
const OFFER_ID = TEST_RESOURCE_ID;
const OFFER_PATH = `/apps/${TEST_APP_ID}/offers/${OFFER_ID}/`;

const OFFER = {
    duration: null,
    id: OFFER_ID,
    offer_type: 'promotional',
    product_id: PRODUCT_ID,
    store_offers: { app_store: { offer_id: 'spring_ios' }, play_store: { offer_id: 'spring-android' } },
    title: 'Spring',
};

const sentBody = (stub: sinon.SinonStub, callIndex: number): Record<string, unknown> =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- sinon types call args as any
    JSON.parse(stub.getCall(callIndex).args[1].body as string);

const BASE_FLAGS = `${OFFER_ID} --app ${TEST_APP_ID}`;

describe('product-offers', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    it('list calls GET under the product and prints the store ids', async () => {
        fetchStub = mockFetch([{ ...EMPTY_LIST_RESPONSE, data: [OFFER] }]);

        const { stdout } = await runCommand(`product-offers list --app ${TEST_APP_ID} --product ${PRODUCT_ID}`);

        assertFetch({
            callIndex: 0,
            method: 'GET',
            path: `/apps/${TEST_APP_ID}/products/${PRODUCT_ID}/offers/`,
            stub: fetchStub,
        });

        expect(stdout).to.contain('spring_ios');
        expect(stdout).to.contain('spring-android');
    });

    it('list takes no --page flag', async () => {
        fetchStub = mockFetch([EMPTY_LIST_RESPONSE]);

        const { error } = await runCommand(`product-offers list --app ${TEST_APP_ID} --product ${PRODUCT_ID} --page 2`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('get --json prints the offer as the server sent it', async () => {
        fetchStub = mockFetch([OFFER]);

        const { stdout } = await runCommand(`product-offers get ${BASE_FLAGS} --json`);

        expect(JSON.parse(stdout)).to.deep.equal(OFFER);
    });

    it('get calls GET /apps/{app}/offers/{id}', async () => {
        fetchStub = mockFetch([OFFER]);
        const { stdout } = await runCommand(`product-offers get ${BASE_FLAGS}`);

        assertFetch({ callIndex: 0, method: 'GET', path: OFFER_PATH, stub: fetchStub });
        expect(stdout).to.contain('Title: Spring');
        expect(stdout).to.contain('spring_ios');
    });

    it('create calls POST with the server type value `win_back`', async () => {
        fetchStub = mockFetch([OFFER]);

        await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title Back --type win_back --ios-offer-id spring_ios`);

        assertFetch({ callIndex: 0, method: 'POST', path: `/apps/${TEST_APP_ID}/products/${PRODUCT_ID}/offers/`, stub: fetchStub });
        expect(sentBody(fetchStub, 0)).to.deep.equal({ ios_offer_id: 'spring_ios', offer_type: 'win_back', title: 'Back' });
    });

    it('create without a store id exits 2 and sends nothing', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title Spring --type win_back`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('create refuses a win-back on Google Play with exit 2 and sends nothing', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title B --type win_back --android-offer-id x`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--android-offer-id: a win_back offer takes only an App Store offer id');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('update to win_back that keeps the stored Google Play side exits 2 after the GET', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers update ${BASE_FLAGS} --type win_back`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('clear the stored Google Play one');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('list of a product the app does not have reports the server code under --json', async () => {
        fetchStub = mockFetchFailure({ error_code: 'adapty_product_does_not_exist', errors: [], status_code: 404 }, { status: 404 });

        const { stdout } = await runCommand(`product-offers list --app ${TEST_APP_ID} --product ${PRODUCT_ID} --json`);

        expect((JSON.parse(stdout) as { error: { code: string; status: number } }).error).to.include({ code: 'adapty_product_does_not_exist', status: 404 });
    });

    it('update refuses an introductory offer after the read and sends no PUT', async () => {
        fetchStub = mockFetch([{ ...OFFER, offer_type: 'introductory' }]);

        const { error } = await runCommand(`product-offers update ${BASE_FLAGS} --type promotional`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('introductory offers are read-only');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('update reads the offer, then PUTs it with the title changed and both ids kept', async () => {
        fetchStub = mockFetch([OFFER, { ...OFFER, title: 'Spring 2' }]);

        await runCommand(`product-offers update ${BASE_FLAGS} --title "Spring 2"`);

        assertFetch({ callIndex: 0, method: 'GET', path: OFFER_PATH, stub: fetchStub });

        assertFetch({
            body: { android_offer_id: 'spring-android', ios_offer_id: 'spring_ios', offer_type: 'promotional', title: 'Spring 2' },
            callIndex: 1,
            method: 'PUT',
            path: OFFER_PATH,
            stub: fetchStub,
        });
    });

    it('update to win_back with the Google Play side cleared PUTs only the App Store id', async () => {
        fetchStub = mockFetch([OFFER, { ...OFFER, offer_type: 'win_back' }]);

        const { error } = await runCommand(`product-offers update ${BASE_FLAGS} --type win_back --clear-android-offer-id`);

        expect(error).to.equal(undefined);

        assertFetch({ callIndex: 1, method: 'PUT', path: OFFER_PATH, stub: fetchStub });
        expect(sentBody(fetchStub, 1)).to.deep.equal({ ios_offer_id: 'spring_ios', offer_type: 'win_back', title: 'Spring' });
    });

    it('update that would clear the last store side exits 2 after the GET and sends no PUT', async () => {
        fetchStub = mockFetch([{ ...OFFER, store_offers: { app_store: { offer_id: 'spring_ios' } } }]);

        const { error } = await runCommand(`product-offers update ${BASE_FLAGS} --clear-ios-offer-id`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(1);
        assertFetch({ callIndex: 0, method: 'GET', path: OFFER_PATH, stub: fetchStub });
    });

    for (const store of ['ios', 'android']) {
        it(`update refuses --${store}-offer-id together with --clear-${store}-offer-id`, async () => {
            fetchStub = mockFetch([OFFER]);

            const { error } = await runCommand(`product-offers update ${BASE_FLAGS} --${store}-offer-id a --clear-${store}-offer-id`);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(fetchStub.callCount).to.equal(0);
        });
    }

    it('create --json prints the created offer as the server sent it', async () => {
        fetchStub = mockFetch([OFFER]);

        const { stdout } = await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title Spring --type promotional --ios-offer-id spring_ios --json`);

        expect(JSON.parse(stdout)).to.deep.equal(OFFER);
    });

    it('update --json prints the offer the PUT returned', async () => {
        const updated = { ...OFFER, title: 'Spring 2' };
        fetchStub = mockFetch([OFFER, updated]);

        const { stdout } = await runCommand(`product-offers update ${BASE_FLAGS} --title "Spring 2" --json`);

        expect(JSON.parse(stdout)).to.deep.equal(updated);
    });

    it('rejects an offer id that is not a UUID before any request', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers get nope --app ${TEST_APP_ID}`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('Invalid offer ID format.');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('rejects a product id that is not a UUID before any request', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers list --app ${TEST_APP_ID} --product nope`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('Invalid product ID format.');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('create without a store id names both store flags', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title Spring --type promotional`);

        expect(error?.message).to.contain('pass --ios-offer-id, --android-offer-id or both');
    });

    it('update with no field flags exits 2 before the read', async () => {
        fetchStub = mockFetch([OFFER]);

        const { error } = await runCommand(`product-offers update ${BASE_FLAGS}`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(0);
    });

    it('reports invalid input before a missing token', async () => {
        delete process.env.ADAPTY_TOKEN;
        fetchStub = mockFetch([OFFER]);

        const create = await runCommand(`product-offers create --app ${TEST_APP_ID} --product ${PRODUCT_ID} --title Spring --type promotional`);
        const update = await runCommand(`product-offers update ${BASE_FLAGS}`);

        expect(create.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(update.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(fetchStub.callCount).to.equal(0);
    });
});

// Admitted as `external`: the help that an agent reads before it pushes an offer again.
describe('product-offers push help', () => {
    it('the help says that a timeout can come from any push, as a failure row or a refusal, and that the same request is pushed again with the same ids', () => {
        const description = ProductOffersPush.description.replaceAll(/\s+/g, ' ');

        expect(description).to.contain('can come from any push: introductory, promotional, win-back or Google Play');
        expect(description).to.contain('offer null does not mean that the store took nothing');
        expect(description).to.contain('or as a 424 refusal with nothing written');
        expect(description).to.contain('the same store_offer_id and reference_name, never new ones; it skips an equal offer');
    });
});

// Each `it` below is admitted as `external`: the exit code, the printed output and the requests the server gets.
describe('product-offers push', () => {
    const PUSH = `/apps/${TEST_APP_ID}/products/${PRODUCT_ID}/offers/push/app_store/`;
    const TARGET = `--app ${TEST_APP_ID} --product ${PRODUCT_ID} --store app_store`;

    /** The request body only: offer_type, the offer and its rows; the app, product and store are flags. */
    const BODY = {
        app_store: { duration: 'one_month', number_of_periods: 3, offer_mode: 'pay_as_you_go' },
        offer_type: 'promotional',
        reference_name: 'Spring promo',
        rows: [
            { app_store_currency: 'USD', app_store_price: 4.99, region_code: 'US' },
            { app_store_currency: 'EUR', app_store_price: 4.99, region_code: 'DE' },
        ],
        store_offer_id: 'spring_promo',
        title: 'Spring',
    };

    const PREVIEW = {
        errors: [],
        existing_store_offers: [],
        rows: [
            { currency: 'USD', price: 4.99, price_point_id: 'pp-us-499', region_code: 'US', subscription_price: 9.99, territory: 'USA' },
            { currency: 'EUR', price: 4.99, price_point_id: 'pp-de-499', region_code: 'DE', subscription_price: 9.99, territory: 'DEU' },
        ],
    };

    const PUSHED = { offer: { ...OFFER, offer_type: 'promotional', store_offers: { app_store: { offer_id: 'spring_promo' } } },
        store_result: { created: 2, failed: 0, failures: [], skipped: 0 } };

    let fetchStub: sinon.SinonStub;
    const dirs: string[] = [];

    const writeBody = (body: unknown): string => {
        const dir = mkdtempSync(join(tmpdir(), 'offer-push-'));
        dirs.push(dir);

        const file = join(dir, 'body.json');
        writeFileSync(file, JSON.stringify(body));

        return file;
    };

    const bodyOf = (callIndex: number): unknown => JSON.parse(requestOf(fetchStub, callIndex).body ?? '');

    /** Under --json oclif prints the result or the error as JSON and sets the process exit code instead of throwing. */
    const runJson = async (args: string): Promise<{ exit: unknown; json: Record<string, unknown> }> => {
        process.exitCode = undefined;

        const { stdout } = await runCommand(args);
        const exit = process.exitCode;

        process.exitCode = undefined;

        return { exit, json: JSON.parse(stdout) as Record<string, unknown> };
    };

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
        process.exitCode = undefined;

        for (const dir of dirs.splice(0)) {
            rmSync(dir, { force: true, recursive: true });
        }
    });

    it('--dry-run prints each territory with its price and price point and pushes nothing', async () => {
        fetchStub = mockFetch([PREVIEW]);

        const { error, stdout } = await runCommand(`product-offers push ${TARGET} --file ${writeBody(BODY)} --dry-run`);

        expect(error).to.equal(undefined);
        expect(fetchStub.callCount).to.equal(1);
        assertFetch({ callIndex: 0, method: 'POST', path: `${PUSH}preview/`, stub: fetchStub });
        expect(bodyOf(0)).to.deep.equal(BODY);

        expect(stdout.split('\n')).to.deep.equal([
            'Region  Territory  Currency  Price  Price point  Subscription',
            'US            USA       USD   4.99    pp-us-499          9.99',
            'DE            DEU       EUR   4.99    pp-de-499          9.99',
            'Nothing pushed (--dry-run).',
            '',
        ]);
    });

    it('with no terminal and no --yes it prints the preview, exits 6 and sends no push', async () => {
        fetchStub = mockFetch([PREVIEW, PUSHED]);

        const { error, stdout } = await runCommand(`product-offers push ${TARGET} --file ${writeBody(BODY)}`);

        expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
        expect(error).to.have.property('code', 'confirm_required');
        expect(stdout).to.contain('pp-us-499');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('under --json without --yes it exits 6 and sends no push', async () => {
        fetchStub = mockFetch([PREVIEW, PUSHED]);

        const { exit } = await runJson(`product-offers push ${TARGET} --file ${writeBody(BODY)} --json`);

        expect(exit).to.equal(exitCode.confirmRequired);
        expect(fetchStub.callCount).to.equal(1);
    });

    /** The App Store billing plan has no flag: the server takes `monthly` or null, and the CLI sends it as given. */
    const MONTHLY_TERMS = { ...BODY.app_store, billing_plan_type: 'monthly' };

    // external: the request body that the server gets is the file as given; the path is the flags'
    for (const [form, sent] of [
        ['the request body', BODY],
        ['app_store.billing_plan_type monthly', { ...BODY, app_store: MONTHLY_TERMS }],
        ['a key the request does not take', { ...BODY, store: 'play_store' }],
        ['a row with the other store\'s price', { ...BODY, rows: [{ ...BODY.rows[0], play_store_currency: 'USD', play_store_price: 3.99 }] }],
    ] as const) {
        it(`--yes --json with ${form} in the file sends it as given to the preview and the push and prints the offer and the store result`, async () => {
            fetchStub = mockFetch([PREVIEW, PUSHED]);

            const { exit, json } = await runJson(`product-offers push ${TARGET} --file ${writeBody(sent)} --yes --json`);

            expect(exit, 'exit code').to.equal(undefined);
            assertFetch({ callIndex: 0, method: 'POST', path: `${PUSH}preview/`, stub: fetchStub });
            assertFetch({ callIndex: 1, method: 'POST', path: PUSH, stub: fetchStub });
            expect(bodyOf(0), 'preview body').to.deep.equal(sent);
            expect(bodyOf(1), 'push body').to.deep.equal(sent);
            expect(json).to.deep.equal({ ...PUSHED, preview: PREVIEW, pushed: true, reason: null });
        });
    }

    it('a repeat push whose store offer is already equal still pushes and prints the skip count', async () => {
        fetchStub = mockFetch([
            { ...PREVIEW, existing_store_offers: [{ reference_name: 'Spring promo', same_terms: true, state: null, store_offer_id: 'spring_promo' }] },
            { ...PUSHED, store_result: { created: 0, failed: 0, failures: [], skipped: 2 } },
        ]);

        const { error, stdout } = await runCommand(`product-offers push ${TARGET} --file ${writeBody(BODY)} --yes`);

        expect(error).to.equal(undefined);
        expect(fetchStub.callCount).to.equal(2);

        expect(stdout).to.contain('Store offers with this offer id or reference name, or introductory offers in these regions:\n'
            + 'Offer ID      Region  Reference name  State  Same terms\n'
            + 'spring_promo       —    Spring promo      —         yes');

        expect(stdout).to.contain('Store: 0 created, 2 skipped, 0 failed.');
        expect(stdout).to.contain(`Adapty offer ${OFFER_ID} (Spring).`);
    });

    it('a preview with errors exits 4 with the first server code and sends no push', async () => {
        const errors = [
            { error_code: 'price_is_not_a_price_point', message: '4.17 is not a price point', region_code: 'US' },
            { error_code: 'offer_price_not_below_subscription_price', message: 'Not below 9.99', region_code: 'DE' },
        ];

        fetchStub = mockFetch([{ ...PREVIEW, errors }, PUSHED]);

        const { error } = await runCommand(`product-offers push ${TARGET} --file ${writeBody(BODY)} --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.api);
        expect(error).to.have.property('code', 'price_is_not_a_price_point');
        expect(error?.message).to.contain('price_is_not_a_price_point: 4.17 is not a price point (region US)');
        expect(error?.message).to.contain('offer_price_not_below_subscription_price: Not below 9.99 (region DE)');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('--yes --json with failed 2 in the push answer exits 4 with the first failure code and prints the answer', async () => {
        const storeResult = {
            created: 173,
            failed: 2,
            failures: [
                { error_code: 'ENTITY_ERROR.ATTRIBUTE.INVALID', message: 'Territory refused', region_code: 'RU' },
                { error_code: 'ENTITY_ERROR.NOT_FOUND', message: 'No price point', region_code: 'BY' },
            ],
            skipped: 0,
        };

        fetchStub = mockFetch([PREVIEW, { ...PUSHED, store_result: storeResult }]);

        const { exit, json } = await runJson(`product-offers push ${TARGET} --file ${writeBody(BODY)} --yes --json`);

        expect(exit).to.equal(exitCode.api);
        expect(json).to.deep.include({ error_code: 'ENTITY_ERROR.ATTRIBUTE.INVALID', offer: PUSHED.offer, pushed: true, store_result: storeResult });
    });

    it('without --json a store refusal prints the answer and sets exit 4', async () => {
        const storeResult = { created: 0, failed: 1, failures: [{ error_code: 'STATE_ERROR', message: 'Refused', region_code: null }], skipped: 0 };

        fetchStub = mockFetch([PREVIEW, { offer: null, store_result: storeResult }]);
        process.exitCode = undefined;

        const { stdout } = await runCommand(`product-offers push ${TARGET} --file ${writeBody(BODY)} --yes`);

        expect(process.exitCode).to.equal(exitCode.api);
        expect(stdout).to.contain('Store: 0 created, 0 skipped, 1 failed.\nWhole offer: STATE_ERROR: Refused\nNo Adapty offer was written.');
    });

    // external: oclif refuses the flags before any request
    for (const [form, args, message] of [
        ['no --app', () => `--product ${PRODUCT_ID} --store app_store --file ${writeBody(BODY)}`, 'Missing required flag app'],
        ['no --product', () => `--app ${TEST_APP_ID} --store app_store --file ${writeBody(BODY)}`, 'Missing required flag product'],
        ['no --store', () => `--app ${TEST_APP_ID} --product ${PRODUCT_ID} --file ${writeBody(BODY)}`, 'Missing required flag store'],
        ['no --file', () => TARGET, 'Missing required flag file'],
        ['--type', () => `${TARGET} --type promotional --file ${writeBody(BODY)}`, 'Nonexistent flag: --type'],
        ['an unknown --store', () => `--app ${TEST_APP_ID} --product ${PRODUCT_ID} --store amazon --file ${writeBody(BODY)}`, 'Expected --store=amazon to be one of: app_store, play_store'],
    ] as const) {
        it(`${form} exits 2 and sends nothing`, async () => {
            fetchStub = mockFetch([PREVIEW, PUSHED]);

            const { error } = await runCommand(`product-offers push ${args()}`);

            expect(error?.oclif?.exit, 'exit code').to.equal(exitCode.usage);
            expect(error?.message, 'message').to.contain(message);
            expect(fetchStub.callCount, 'requests').to.equal(0);
        });
    }

    /** Runs `args` at a terminal that answers `answer` to the confirmation. */
    const atTerminal = async (args: string, answer: string): Promise<Awaited<ReturnType<typeof runCommand>>> => {
        const stdout = process.stdout as { isTTY?: boolean | undefined };
        const hadTty = Object.hasOwn(stdout, 'isTTY');
        const wasTty = stdout.isTTY;
        const stdinDescriptor = Object.getOwnPropertyDescriptor(process, 'stdin');
        const input = Object.assign(new PassThrough(), { isTTY: true });

        stdout.isTTY = true;
        input.end(`${answer}\n`);
        Object.defineProperty(process, 'stdin', { configurable: true, value: input });

        try {
            return await runCommand(args);
        } finally {
            if (hadTty) {
                stdout.isTTY = wasTty;
            } else {
                delete stdout.isTTY;
            }

            if (stdinDescriptor) {
                Object.defineProperty(process, 'stdin', stdinDescriptor);
            }
        }
    };

    it('at a terminal it says what the push does, and "n" sends no push', async () => {
        fetchStub = mockFetch([PREVIEW, PUSHED]);

        const { error, stderr } = await atTerminal(`product-offers push ${TARGET} --file ${writeBody(BODY)}`, 'n');

        expect(error?.oclif?.exit).to.equal(1);

        expect(stderr).to.contain(`Pushes the promotional offer "spring_promo" to the App Store for product ${PRODUCT_ID} (2 regions) `
            + 'and writes its Adapty offer.');

        expect(fetchStub.callCount).to.equal(1);
    });

    it('--store play_store sends the file as given to the Google Play path and says that Google Play activates the offer', async () => {
        const GOOGLE_PUSH = `/apps/${TEST_APP_ID}/products/${PRODUCT_ID}/offers/push/play_store/`;

        const GOOGLE_BODY = {
            offer_type: 'promotional',
            play_store: { eligibility: 'new_customer', phases: [{ duration: 'P3M', recurrence_count: 1, relative_discount: 0.5, type: 'relative_discount' }], tags: ['spring'] },
            rows: [{ play_store_currency: 'USD', play_store_price: 4.99, region_code: 'US' }],
            store_offer_id: 'spring-50',
            title: 'Spring',
        };

        const GOOGLE_PREVIEW = {
            errors: [],
            existing_store_offers: [],
            rows: [{ currency: 'USD', price: 4.99, price_point_id: null, region_code: 'US', subscription_price: 9.99, territory: null }],
        };

        const GOOGLE_PUSHED = { ...PUSHED, store_result: { created: 1, failed: 0, failures: [], skipped: 0 } };

        fetchStub = mockFetch([GOOGLE_PREVIEW, GOOGLE_PUSHED]);

        const { error, stderr } = await atTerminal(
            `product-offers push --app ${TEST_APP_ID} --product ${PRODUCT_ID} --store play_store --file ${writeBody(GOOGLE_BODY)}`,
            'y',
        );

        expect(error, 'error').to.equal(undefined);
        expect(fetchStub.callCount, 'requests').to.equal(2);
        assertFetch({ callIndex: 0, method: 'POST', path: `${GOOGLE_PUSH}preview/`, stub: fetchStub });
        assertFetch({ callIndex: 1, method: 'POST', path: GOOGLE_PUSH, stub: fetchStub });
        expect(bodyOf(0), 'preview body').to.deep.equal(GOOGLE_BODY);
        expect(bodyOf(1), 'push body').to.deep.equal(GOOGLE_BODY);

        expect(stderr).to.contain(`Pushes the promotional offer "spring-50" to Google Play for product ${PRODUCT_ID} (1 region) `
            + 'and writes its Adapty offer. Buyers can get it when the store shows it. The push activates the Google Play offer '
            + 'at once; Google Play cannot delete an active offer, only deactivate it.');
    });

    describe('introductory', () => {
        const INTRO = `--app ${TEST_APP_ID} --product ${PRODUCT_ID} --store app_store`;

        /** A pay-up-front introductory offer of 3 months; no store_offer_id or reference_name. */
        const INTRO_BODY = {
            app_store: { duration: 'three_months', number_of_periods: 1, offer_mode: 'pay_up_front' },
            offer_type: 'introductory',
            rows: [
                { app_store_currency: 'USD', app_store_price: 19.99, region_code: 'US' },
                { app_store_currency: 'EUR', app_store_price: 19.99, region_code: 'DE' },
                { app_store_currency: 'JPY', app_store_price: 3000, region_code: 'JP' },
            ],
            title: 'Intro 3 months',
        };

        const INTRO_PREVIEW = {
            errors: [],
            existing_store_offers: [],
            rows: [
                { currency: 'USD', price: 19.99, price_point_id: 'pp-us-1999', region_code: 'US', subscription_price: 9.99, territory: 'USA' },
                { currency: 'EUR', price: 19.99, price_point_id: 'pp-de-1999', region_code: 'DE', subscription_price: 9.99, territory: 'DEU' },
                { currency: 'JPY', price: 3000, price_point_id: 'pp-jp-3000', region_code: 'JP', subscription_price: 1500, territory: 'JPN' },
            ],
        };

        const INTRO_OFFER = { ...OFFER, offer_type: 'introductory', store_offers: { app_store: { offer_id: 'intro-push-pay_up_front-p3m-x1-weekly' } } };

        const pushed = (created: number, skipped: number) => ({
            offer: INTRO_OFFER,
            store_result: { created, failed: 0, failures: [], skipped },
        });

        it('--dry-run sends offer_type introductory to the preview and pushes nothing', async () => {
            fetchStub = mockFetch([INTRO_PREVIEW]);

            const { error } = await runCommand(`product-offers push ${INTRO} --file ${writeBody(INTRO_BODY)} --dry-run`);

            expect(error).to.equal(undefined);
            expect(bodyOf(0)).to.deep.equal(INTRO_BODY);
            expect(fetchStub.callCount).to.equal(1);
        });

        for (const [run, created, skipped] of [['a first push', 3, 0], ['a repeat push', 0, 3]] as const) {
            it(`--yes on ${run} prints each territory with its price point, pushes once and prints ${created} created, ${skipped} skipped`, async () => {
                fetchStub = mockFetch([INTRO_PREVIEW, pushed(created, skipped)]);

                const { error, stdout } = await runCommand(`product-offers push ${INTRO} --file ${writeBody(INTRO_BODY)} --yes`);

                expect(error, 'error').to.equal(undefined);
                expect(fetchStub.callCount, 'requests').to.equal(2);
                assertFetch({ callIndex: 1, method: 'POST', path: PUSH, stub: fetchStub });
                expect(bodyOf(1), 'push body').to.deep.equal(INTRO_BODY);

                expect(stdout.split('\n'), 'output').to.deep.equal([
                    'Region  Territory  Currency  Price  Price point  Subscription',
                    'US            USA       USD  19.99   pp-us-1999          9.99',
                    'DE            DEU       EUR  19.99   pp-de-1999          9.99',
                    'JP            JPN       JPY   3000   pp-jp-3000          1500',
                    `Store: ${created} created, ${skipped} skipped, 0 failed.`,
                    `Adapty offer ${OFFER_ID} (Spring).`,
                    '',
                ]);
            });
        }

        it('--yes on a free trial with no rows prints the territories the server planned, pushes once and prints the counts', async () => {
            const FREE_BODY = {
                app_store: { duration: 'one_week', number_of_periods: 1, offer_mode: 'free_trial' },
                offer_type: 'introductory',
                rows: [],
                title: 'Free week',
            };

            const FREE_PREVIEW = {
                errors: [],
                existing_store_offers: [],
                rows: [
                    { currency: null, price: null, price_point_id: null, region_code: 'US', subscription_price: 4.99, territory: 'USA' },
                    { currency: null, price: null, price_point_id: null, region_code: 'DE', subscription_price: 4.99, territory: 'DEU' },
                    { currency: null, price: null, price_point_id: null, region_code: 'JP', subscription_price: 800, territory: 'JPN' },
                ],
            };

            const FREE_OFFER = { ...INTRO_OFFER, duration: 'one_week', store_offers: { app_store: { offer_id: 'intro-push-free_trial-p1w-x1-weekly' } } };

            const freePushed = { offer: FREE_OFFER, store_result: { created: 3, failed: 0, failures: [], skipped: 0 } };

            fetchStub = mockFetch([FREE_PREVIEW, freePushed]);

            const { error, stdout } = await runCommand(`product-offers push ${INTRO} --file ${writeBody(FREE_BODY)} --yes`);

            expect(error, 'error').to.equal(undefined);
            expect(fetchStub.callCount, 'requests').to.equal(2);
            assertFetch({ callIndex: 0, method: 'POST', path: `${PUSH}preview/`, stub: fetchStub });
            assertFetch({ callIndex: 1, method: 'POST', path: PUSH, stub: fetchStub });
            expect(bodyOf(0), 'preview body').to.deep.equal(FREE_BODY);
            expect(bodyOf(1), 'push body').to.deep.equal(FREE_BODY);

            expect(stdout.split('\n'), 'output').to.deep.equal([
                'Region  Territory  Currency  Price  Price point  Subscription',
                'US            USA         —      —            —          4.99',
                'DE            DEU         —      —            —          4.99',
                'JP            JPN         —      —            —           800',
                'Store: 3 created, 0 skipped, 0 failed.',
                `Adapty offer ${OFFER_ID} (Spring).`,
                '',
            ]);
        });

        it('territories past the server time budget exit 4 and print the server message of each row, with no text of the CLI', async () => {
            const storeResult = {
                created: 1,
                failed: 2,
                failures: [
                    { error_code: 'deadline_exceeded', message: 'Not started in time: push the same offer again', region_code: 'DE' },
                    { error_code: 'store_timeout', message: 'No answer in time', region_code: 'JP' },
                ],
                skipped: 0,
            };

            fetchStub = mockFetch([INTRO_PREVIEW, { offer: INTRO_OFFER, store_result: storeResult }]);
            process.exitCode = undefined;

            const { stderr, stdout } = await runCommand(`product-offers push ${INTRO} --file ${writeBody(INTRO_BODY)} --yes`);

            expect(process.exitCode).to.equal(exitCode.api);
            expect(fetchStub.callCount).to.equal(2);

            expect(stdout.split('\n'), 'output').to.deep.equal([
                'Region  Territory  Currency  Price  Price point  Subscription',
                'US            USA       USD  19.99   pp-us-1999          9.99',
                'DE            DEU       EUR  19.99   pp-de-1999          9.99',
                'JP            JPN       JPY   3000   pp-jp-3000          1500',
                'Store: 1 created, 0 skipped, 2 failed.',
                'DE: deadline_exceeded: Not started in time: push the same offer again',
                'JP: store_timeout: No answer in time',
                `Adapty offer ${OFFER_ID} (Spring).`,
                '',
            ]);

            expect(stderr, 'stderr').to.equal('The store refused a part of the push (deadline_exceeded).\n');
        });
    });
});

describe('product-offers price-points', () => {
    const PATH = `/apps/${TEST_APP_ID}/products/${PRODUCT_ID}/offers/push/app_store/price-points/`;
    const TARGET = `--app ${TEST_APP_ID} --product ${PRODUCT_ID}`;

    const REGION_DE = {
        currency: 'EUR', next_price: 5.49, price: 4.99, prices: [], region_code: 'DE', subscription_price: 9.99,
        target_price: 4.995, territory: 'DEU',
    };

    const ANSWER = {
        errors: [],
        regions: [REGION_DE],
        rows: [{ app_store_currency: 'EUR', app_store_price: 4.99, play_store_currency: null, play_store_price: null, region_code: 'DE', region_name: '' }],
    };

    let fetchStub: sinon.SinonStub;
    const dirs: string[] = [];

    const bodyOf = (callIndex: number): unknown => JSON.parse(requestOf(fetchStub, callIndex).body ?? '');

    const runJson = async (args: string): Promise<{ exit: unknown; json: Record<string, unknown> }> => {
        process.exitCode = undefined;

        const { stdout } = await runCommand(args);
        const exit = process.exitCode;

        process.exitCode = undefined;

        return { exit, json: JSON.parse(stdout) as Record<string, unknown> };
    };

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
        process.exitCode = undefined;

        for (const dir of dirs.splice(0)) {
            rmSync(dir, { force: true, recursive: true });
        }
    });

    for (const { args, body, name } of [
        { args: '--relative-price 0.5', body: { relative_price: 0.5 }, name: 'a relative price for every territory' },
        {
            args: '--region DE --region FR --price 4.99',
            body: { rows: [{ app_store_price: 4.99, region_code: 'DE' }, { app_store_price: 4.99, region_code: 'FR' }] },
            name: 'a target in each region',
        },
        {
            args: '--region JP --min-price 500 --max-price 900',
            body: { rows: [{ max_price: 900, min_price: 500, region_code: 'JP' }] },
            name: 'a range',
        },
        {
            args: '--region DE --relative-price 0.5 --billing-plan monthly',
            body: { billing_plan_type: 'monthly', relative_price: 0.5, rows: [{ region_code: 'DE' }] },
            name: 'the monthly plan',
        },
    ]) {
        it(`sends ${name} in the server body shape and prints the answer as given under --json`, async () => {
            fetchStub = mockFetch([ANSWER]);

            const { exit, json } = await runJson(`product-offers price-points ${TARGET} ${args} --json`);

            expect(requestOf(fetchStub, 0).method).to.equal('POST');
            expect(requestOf(fetchStub, 0).url).to.contain(PATH);
            expect(bodyOf(0)).to.deep.equal(body);
            expect(exit).to.equal(undefined);
            expect(json).to.deep.equal(ANSWER);
        });
    }

    it('--file sends the request body as given', async () => {
        fetchStub = mockFetch([ANSWER]);
        const dir = mkdtempSync(join(tmpdir(), 'price-points-'));
        dirs.push(dir);
        const file = join(dir, 'body.json');
        const sent = { rows: [{ app_store_currency: 'EUR', app_store_price: 4.5, region_code: 'DE' }], unknown_key: 1 };
        writeFileSync(file, JSON.stringify(sent));

        await runCommand(`product-offers price-points ${TARGET} --file ${file}`);

        expect(bodyOf(0)).to.deep.equal(sent);
    });

    it('prints each region with its target, price point and the next one', async () => {
        fetchStub = mockFetch([ANSWER]);

        const { stdout } = await runCommand(`product-offers price-points ${TARGET} --relative-price 0.5`);

        expect(stdout).to.match(/DE\s+DEU\s+EUR\s+9\.99\s+4\.995\s+4\.99\s+5\.49/);
    });

    it('a region error prints the whole answer, then exits 4 with the first error code', async () => {
        const below = { error_code: 'no_price_point_at_or_below', message: '10 is below the lowest price point 50 of this region.', region_code: 'JP' };
        const region = { ...REGION_DE, next_price: 50, price: null, region_code: 'JP', target_price: 10, territory: 'JPN' };
        fetchStub = mockFetch([{ ...ANSWER, errors: [below], regions: [REGION_DE, region] }]);

        const { exit, json } = await runJson(`product-offers price-points ${TARGET} --relative-price 0.5 --json`);

        expect(exit).to.equal(exitCode.api);
        expect(json).to.deep.include({ error_code: 'no_price_point_at_or_below', rows: ANSWER.rows });
        expect((json.regions as unknown[]).length).to.equal(2);
    });

    it('--file with a body flag is a usage error and sends nothing', async () => {
        fetchStub = mockFetch([ANSWER]);

        const { error } = await runCommand(`product-offers price-points ${TARGET} --file body.json --relative-price 0.5`);

        expect(error?.message).to.contain('--relative-price');
        expect(fetchStub.callCount).to.equal(0);
    });
});
