import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import {
    assertFetch,
    mockFetch,
    mockFetchFailure,
    requestOf,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

import type sinon from 'sinon';

const PATH = (store: string): string => `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/push/${store}/`;
const BASE = `${TEST_RESOURCE_ID} --app ${TEST_APP_ID}`;

const PRODUCT = {
    access_level_id: 'al',
    id: TEST_RESOURCE_ID,
    offers_count: 0,
    period: 'monthly',
    price_usd: 9.99,
    title: 'Monthly',
    vendor_products: { app_store: { base_plan_id: null, id: 'v1', product_id: 'premium', store_status: 'in_review' } },
};

const sentBody = (stub: sinon.SinonStub): unknown => JSON.parse(requestOf(stub, 0).body ?? '');

/** A terminal on both streams, with `typed` as the answer; returns the restore. */
const atTerminal = (typed: string): (() => void) => {
    const stdout = process.stdout as { isTTY?: boolean | undefined };
    const hadStdout = Object.hasOwn(stdout, 'isTTY');
    const wasTty = stdout.isTTY;
    const stdinDescriptor = Object.getOwnPropertyDescriptor(process, 'stdin');
    const input = Object.assign(new PassThrough(), { isTTY: true });

    stdout.isTTY = true;
    input.end(`${typed}\n`);
    Object.defineProperty(process, 'stdin', { configurable: true, value: input });

    return () => {
        if (hadStdout) {
            stdout.isTTY = wasTty;
        } else {
            delete stdout.isTTY;
        }

        if (stdinDescriptor) {
            Object.defineProperty(process, 'stdin', stdinDescriptor);
        }
    };
};

describe('products push', () => {
    let fetchStub: sinon.SinonStub;
    let dirs: string[] = [];

    const tempDir = (): string => {
        const dir = mkdtempSync(join(tmpdir(), 'push-'));
        dirs.push(dir);

        return dir;
    };

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;

        for (const dir of dirs) {
            rmSync(dir, { force: true, recursive: true });
        }

        dirs = [];
    });

    it('pushes to Google Play with the base plan and prints the status', async () => {
        fetchStub = mockFetch([{ ...PRODUCT, vendor_products: { play_store: { base_plan_id: 'monthly', id: 'v2', product_id: 'premium', store_status: 'draft' } } }]);

        const { stdout } = await runCommand(`products push ${BASE} --store play_store --store-product-id premium --android-base-plan-id monthly --yes`);

        assertFetch({ callIndex: 0, method: 'POST', path: PATH('play_store'), stub: fetchStub });
        expect(sentBody(fetchStub)).to.deep.equal({ base_plan_id: 'monthly', store_product_id: 'premium' });
        expect(stdout).to.contain('Pushed to play_store. Store status: draft');
    });

    it('sends a PNG screenshot as a data URI and a JPEG with its own type', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'review.png'), Buffer.from([1, 2, 3]));
        writeFileSync(join(dir, 'review.JPG'), Buffer.from([4, 5, 6]));
        fetchStub = mockFetch([PRODUCT]);

        await runCommand(`products push ${BASE} --store app_store --store-product-id premium --group-id 12 --screenshot ${join(dir, 'review.png')} --yes`);
        await runCommand(`products push ${BASE} --store app_store --store-product-id premium --screenshot ${join(dir, 'review.JPG')} --yes`);

        expect(sentBody(fetchStub)).to.deep.equal({
            family_sharable: false,
            group_id: '12',
            screenshot: 'data:image/png;base64,AQID',
            store_product_id: 'premium',
        });

        expect(JSON.parse(requestOf(fetchStub, 1).body ?? '')).to.deep.equal({
            family_sharable: false,
            screenshot: 'data:image/jpeg;base64,BAUG',
            store_product_id: 'premium',
        });
    });

    it('sends Family Sharing on with --family-sharable', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'review.png'), Buffer.from([1, 2, 3]));
        fetchStub = mockFetch([PRODUCT]);

        await runCommand(`products push ${BASE} --store app_store --store-product-id premium --screenshot ${join(dir, 'review.png')} --family-sharable --yes`);

        expect(sentBody(fetchStub)).to.have.property('family_sharable', true);
    });

    it('refuses --family-sharable for Google Play, before any request', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id p --android-base-plan-id m --family-sharable --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--family-sharable: is an App Store field');
        expect(fetchStub.callCount).to.equal(0);
    });

    for (const { flag, says } of [
        { flag: '', says: 'Family Sharing: off.' },
        { flag: ' --family-sharable', says: 'Family Sharing: on. Apple does not let you turn it off later.' },
    ]) {
        it(`asks first and says "${says}"`, async () => {
            const dir = tempDir();
            writeFileSync(join(dir, 'review.png'), Buffer.from([1]));
            fetchStub = mockFetch([PRODUCT]);

            const { error } = await runCommand(`products push ${BASE} --store app_store --store-product-id premium --screenshot ${join(dir, 'review.png')}${flag}`);

            expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
            expect(error?.message).to.contain(says);
            expect(fetchStub.callCount).to.equal(0);
        });
    }

    it('does not mention Family Sharing when it asks about Google Play', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id premium --android-base-plan-id monthly`);

        expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
        expect(error?.message).not.to.contain('Family Sharing');
    });

    it('refuses a screenshot that is not a PNG or JPEG file, and one that is not there, before any request', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const gif = await runCommand(`products push ${BASE} --store app_store --store-product-id p --screenshot review.gif --yes`);
        const missing = await runCommand(`products push ${BASE} --store app_store --store-product-id p --screenshot /nope/review.png --yes`);

        expect(gif.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(missing.error?.oclif?.exit).to.equal(exitCode.usage);
        expect(missing.error?.message).to.contain('--screenshot: cannot be read: ENOENT');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('refuses an empty screenshot file, before any request', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'empty.png'), '');
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store app_store --store-product-id p --screenshot ${join(dir, 'empty.png')} --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--screenshot: is an empty file');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('refuses a screenshot for Google Play without reading the file', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id p --screenshot /nope/x.png --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--screenshot: is an App Store field');
        expect(error?.message).not.to.contain('cannot be read');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('refuses a screenshot for Google Play, before any request', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'x.png'), Buffer.from([1]));
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id p --screenshot ${join(dir, 'x.png')} --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--screenshot');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('refuses an App Store push without a screenshot, before any request', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store app_store --store-product-id p --group-id 1 --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('screenshot');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('asks first: with no terminal it exits 6 and sends nothing', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id premium --android-base-plan-id monthly`);

        expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
        expect(fetchStub.callCount).to.equal(0);
    });

    for (const { answer, calls } of [{ answer: 'y', calls: 1 }, { answer: 'n', calls: 0 }]) {
        it(`at a terminal, answering ${answer} ${calls === 1 ? 'pushes' : 'sends nothing'}`, async () => {
            fetchStub = mockFetch([PRODUCT]);
            const restore = atTerminal(answer);

            try {
                await runCommand(`products push ${BASE} --store play_store --store-product-id premium --android-base-plan-id monthly`);
            } finally {
                restore();
            }

            expect(fetchStub.callCount).to.equal(calls);
        });
    }

    it('refuses a base plan on the App Store with the flag name, before any request', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { error } = await runCommand(`products push ${BASE} --store app_store --store-product-id p --android-base-plan-id m --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.usage);
        expect(error?.message).to.contain('--android-base-plan-id');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('exits 4 with the server error code when the app has no store credentials', async () => {
        fetchStub = mockFetchFailure({ error_code: 'missing_store_credentials', errors: [], status_code: 400 }, { status: 400 });

        const { error } = await runCommand(`products push ${BASE} --store play_store --store-product-id p --android-base-plan-id m --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.api);
        expect(error).to.have.property('code', 'missing_store_credentials');
    });

    it('exits 4 with the server error code when the product is a consumable and Family Sharing is asked', async () => {
        const dir = tempDir();
        writeFileSync(join(dir, 'review.png'), Buffer.from([1]));

        fetchStub = mockFetchFailure(
            { error_code: 'family_sharing_not_available', errors: [], status_code: 400 },
            { status: 400 },
        );

        const { error } = await runCommand(`products push ${BASE} --store app_store --store-product-id coins --screenshot ${join(dir, 'review.png')} --family-sharable --yes`);

        expect(error?.oclif?.exit).to.equal(exitCode.api);
        expect(error).to.have.property('code', 'family_sharing_not_available');
    });

    it('--json prints the product as the server sent it', async () => {
        fetchStub = mockFetch([PRODUCT]);

        const { stdout } = await runCommand(`products push ${BASE} --store play_store --store-product-id premium --android-base-plan-id m --yes --json`);

        expect(JSON.parse(stdout)).to.deep.equal(PRODUCT);
    });

    describe('FunnelFox Billing', () => {
        const FFB = `${BASE} --store funnelfox-billing --store-product-id premium`;

        const PUSHED = {
            ...PRODUCT,
            vendor_products: {
                'funnelfox-billing': { base_plan_id: 'premium_monthly', id: 'v3', product_id: 'premium', store_status: 'approved' },
            },
        };

        it('pushes the product and the price, and prints the status', async () => {
            fetchStub = mockFetch([PUSHED]);

            const { stdout } = await runCommand(`products push ${FFB} --price-id premium_monthly --yes`);

            assertFetch({ callIndex: 0, method: 'POST', path: PATH('funnelfox-billing'), stub: fetchStub });
            expect(sentBody(fetchStub)).to.deep.equal({ price_id: 'premium_monthly', store_product_id: 'premium' });
            expect(stdout).to.contain('Pushed to funnelfox-billing. Store status: approved');
        });

        it('asks first and names the price, both organizations and the replaced link', async () => {
            fetchStub = mockFetch([PUSHED]);

            const { error } = await runCommand(`products push ${FFB} --price-id premium_monthly`);

            expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
            expect(error?.message).to.contain('creates the price "premium_monthly" of the FunnelFox Billing product "premium"');
            expect(error?.message).to.contain('production organization, then in the sandbox one');
            expect(error?.message).to.contain('in place of its funnelfox-billing store product');
            expect(error?.message).not.to.contain('Family Sharing');
            expect(fetchStub.callCount).to.equal(0);
        });

        it('refuses a push without --price-id, before any request', async () => {
            fetchStub = mockFetch([PUSHED]);

            const { error } = await runCommand(`products push ${FFB} --yes`);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(error?.message).to.contain('--price-id: is required for a FunnelFox Billing push');
            expect(fetchStub.callCount).to.equal(0);
        });

        for (const { flags, names } of [
            { flags: '--price-id p --android-base-plan-id m', names: '--android-base-plan-id: is a Google Play field: it does not go with FunnelFox Billing' },
            { flags: '--price-id p --group-id 1', names: '--group-id: is an App Store field: it does not go with FunnelFox Billing' },
            { flags: '--price-id p --family-sharable', names: '--family-sharable: is an App Store field: it does not go with FunnelFox Billing' },
            { flags: '--price-id p --screenshot /nope/x.png', names: '--screenshot: is an App Store field: it does not go with FunnelFox Billing' },
        ]) {
            it(`refuses ${flags.split(' ')[2]} for FunnelFox Billing, before any request`, async () => {
                fetchStub = mockFetch([PUSHED]);

                const { error } = await runCommand(`products push ${FFB} ${flags} --yes`);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(error?.message).to.contain(names);
                expect(error?.message).not.to.contain('cannot be read');
                expect(fetchStub.callCount).to.equal(0);
            });
        }

        for (const { store, words } of [
            { store: 'play_store --android-base-plan-id m', words: 'Google Play' },
            { store: 'app_store --screenshot /nope/x.png', words: 'the App Store' },
        ]) {
            it(`refuses --price-id for ${words}, before any request`, async () => {
                fetchStub = mockFetch([PRODUCT]);

                const { error } = await runCommand(`products push ${BASE} --store ${store} --store-product-id p --price-id x --yes`);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(error?.message).to.contain(`--price-id: is a FunnelFox Billing field: it does not go with ${words}`);
                expect(fetchStub.callCount).to.equal(0);
            });
        }

        for (const { code, errors, hint, status } of [
            {
                code: 'funnelfox_billing_not_connected',
                errors: { non_field_errors: ['Connect the app to FunnelFox Billing first'] },
                hint: 'App settings → FunnelFox Billing',
                status: 404,
            },
            {
                code: 'funnelfox_billing_price_id_taken',
                errors: { price_id: ['FunnelFox Billing has a price with this ID already: choose another ID or connect the existing product'] },
                hint: 'Choose another --price-id',
                status: 400,
            },
            {
                code: 'funnelfox_billing_key_missing',
                errors: { non_field_errors: ['Adapty cannot create products in FunnelFox Billing here: create the product in FunnelFox Billing'] },
                hint: 'can_create_products',
                status: 400,
            },
        ]) {
            it(`a ${code} refusal exits 4 with the server text and the hint, also in --json`, async () => {
                fetchStub = mockFetchFailure({ error_code: code, errors, status_code: status }, { status });

                const { error } = await runCommand(`products push ${FFB} --price-id premium_monthly --yes`);
                const text = Object.values(errors)[0]?.[0] ?? '';

                expect(error?.oclif?.exit).to.equal(exitCode.api);
                expect(error).to.have.property('code', code);
                expect(error?.message).to.contain(text);
                expect(error?.message).to.contain(hint);

                const { stdout } = await runCommand(`products push ${FFB} --price-id premium_monthly --yes --json`);
                const answer = JSON.parse(stdout) as { error: { error_code: string; hint?: string } };

                process.exitCode = 0;

                expect(answer.error.error_code).to.equal(code);
                expect(answer.error.hint).to.contain(hint);
            });
        }
    });
});
