import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { run } from '@oclif/core';
import { captureOutput } from '@oclif/test';
import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { mockFetchSteps, requestOf, restoreFetch, TEST_APP_ID, TEST_RESOURCE_ID } from '../helpers/mock-fetch.js';
import { tempFolder, useStreams } from '../helpers/retention-messaging.js';

import type { FetchStep } from '../helpers/mock-fetch.js';

const ROOT = join(import.meta.dirname, '..', '..');
const API = 'https://api-admin.adapty.io/api/v1/developer';
const STORE_PRODUCTS_PATH = `/apps/${TEST_APP_ID}/products/${TEST_RESOURCE_ID}/store-products/`;
const STORE_PRODUCT_ID = '7f3c1a2e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';

const ok = (body: unknown): FetchStep => ({ body });

const APP_STORE = { app_store_id: 'com.app.pro', store: 'app_store', store_status: 'approved', subscription_group_id: '2100', vendor_product_id: 'v-1' };
const PLAY_STORE = { base_plan_id: 'monthly', fallback_product: null, play_store_id: 'pro', store: 'play_store', vendor_product_id: 'v-2' };
const STRIPE = { price_id: 'price_1', product_id: 'prod_1', store: 'stripe', vendor_product_id: 'v-3' };
const LINK = { app_store_id: 'com.app.pro', store: 'app_store' };
const SAVED = { ...LINK, store_status: null, subscription_group_id: null, vendor_product_id: 'v-9' };

const FFB_LINK = { price_id: 'premium_monthly', product_id: 'premium', store: 'funnelfox-billing' };

const FFB_NOT_FOUND = {
    error_code: 'funnelfox_billing_catalog_product_not_found',
    errors: { price_id: ['The production organization has no price with this ID for this product'] },
    status_code: 400,
};

const DUPLICATE = {
    error_code: 'duplicate_vendor_product_store_id',
    errors: { store_product_id: ['This store product com.app.pro already belongs to another Adapty product'] },
    status_code: 400,
};

const NOT_FOUND = {
    error_code: 'vendor_product_does_not_exist',
    errors: { non_field_errors: ['Vendor product does not exist.'] },
    status_code: 404,
};

type Row = {
    /** The words after --app and --product; `FILE` is the path of the body file of the row. */
    args: string;
    /** The exit code; 0 is a success. */
    exit: number;
    /** The JSON body of the write, when one is sent. */
    body?: Record<string, unknown>;
    /** Text that the output (stdout and stderr) has. */
    has?: string[];
    /** --json: stdout is this object. */
    json?: unknown;
    name: string;
    /** The requests that are sent, as `METHOD path`. */
    sent: string[];
    steps: FetchStep[];
    /** A person at a terminal types this; no terminal when absent. */
    typed?: string;
    /** The content of the body file. */
    file?: string;
};

const runRow = async (command: string, row: Row, file = ''): Promise<string[]> => {
    const failures: string[] = [];
    const streams = row.typed === undefined ? { terminal: false } : { terminal: true, typed: row.typed };
    const restoreStreams = useStreams(streams);
    const stub = mockFetchSteps(row.steps);
    const flags = row.args.split(' ').filter(Boolean).map(word => (word === 'FILE' ? file : word));
    const argv = [...command.split(' '), '--app', TEST_APP_ID, '--product', TEST_RESOURCE_ID, ...flags];

    process.exitCode = undefined;

    const { error, stderr, stdout } = await captureOutput(async () => run(argv, { root: ROOT }));
    const exit = error?.oclif?.exit ?? process.exitCode ?? 0;

    process.exitCode = undefined;
    restoreStreams();

    const sent = stub.getCalls().map((_, index) => {
        const { method, url } = requestOf(stub, index);

        return `${method ?? 'GET'} ${url.replace(API, '')}`;
    });

    const write = stub.getCalls().findIndex((_, index) => requestOf(stub, index).method !== 'GET');
    const written = write === -1 ? undefined : requestOf(stub, write).body;

    restoreFetch(stub);

    if (exit !== row.exit) {
        failures.push(`exit ${String(exit)}: ${String(error?.message)}`);
    }

    if (JSON.stringify(sent) !== JSON.stringify(row.sent)) {
        failures.push(`sent ${JSON.stringify(sent)}`);
    }

    if (row.body !== undefined && !isDeepStrictEqual(JSON.parse(written ?? 'null'), row.body)) {
        failures.push(`wrote ${String(written)}`);
    }

    const output = `${stdout}\n${stderr}\n${error?.message ?? ''}`;

    for (const text of row.has ?? []) {
        if (!output.includes(text)) {
            failures.push(`the output has no "${text}": ${output}`);
        }
    }

    if (row.json !== undefined && stdout.trim() !== JSON.stringify(row.json, null, 2)) {
        failures.push(`--json printed ${stdout}`);
    }

    return failures;
};

describe('products store-products', () => {
    let folder: Awaited<ReturnType<typeof tempFolder>>;

    before(async () => {
        folder = await tempFolder();
    });

    after(async () => {
        await folder.remove();
    });

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        delete process.env.ADAPTY_TOKEN;
    });

    const runWithFile = async (command: string, row: Row): Promise<string[]> => {
        const file = row.file === undefined ? '' : await folder.write(`${row.name.replaceAll(/\W+/g, '-')}.json`, row.file);

        return runRow(command, row, file);
    };

    // External behavior: the list is a read: it asks nothing and prints each field of the server items.
    const lists: Row[] = [
        {
            args: '',
            exit: 0,
            has: [`Product ${TEST_RESOURCE_ID} has no store products.`],
            name: 'an empty list says the product has none',
            sent: [`GET ${STORE_PRODUCTS_PATH}`],
            steps: [ok({ data: [] })],
        },
        {
            args: '',
            exit: 0,
            has: ['Store: app_store', 'App Store ID: com.app.pro', 'Subscription Group ID: 2100', 'Vendor Product ID: v-1'],
            name: 'one App Store item prints each server field',
            sent: [`GET ${STORE_PRODUCTS_PATH}`],
            steps: [ok({ data: [APP_STORE] })],
        },
        {
            args: '--json',
            exit: 0,
            json: { data: [APP_STORE, PLAY_STORE, STRIPE] },
            name: '--json prints the server answer unchanged, with no question and no --yes',
            sent: [`GET ${STORE_PRODUCTS_PATH}`],
            steps: [ok({ data: [APP_STORE, PLAY_STORE, STRIPE] })],
        },
        {
            args: '',
            exit: 0,
            has: ['Play Store ID: pro', 'Base Plan ID: monthly', 'Price ID: price_1', '---'],
            name: 'three stores print as three items',
            sent: [`GET ${STORE_PRODUCTS_PATH}`],
            steps: [ok({ data: [APP_STORE, PLAY_STORE, STRIPE] })],
        },
    ];

    for (const row of lists) {
        it(`list: ${row.name}`, async () => {
            expect(await runRow('products store-products list', row)).to.deep.equal([]);
        });
    }

    // External behavior: the upsert asks with a fixed text and reads nothing
    // first, then sends the file object unchanged (PRD R9, R11; exit 6 when nobody can answer).
    const upserts: Row[] = [
        {
            args: '--file FILE',
            exit: exitCode.confirmRequired,
            file: JSON.stringify(LINK),
            has: ['Link the app_store store product', 'Re-run with --yes'],
            name: 'no terminal and no --yes exits 6 and sends nothing',
            sent: [],
            steps: [ok(SAVED)],
        },
        {
            args: '--file FILE --json',
            exit: exitCode.confirmRequired,
            file: JSON.stringify(LINK),
            has: ['confirm_required'],
            name: '--json and no --yes exits 6 and sends nothing',
            sent: [],
            steps: [ok(SAVED)],
        },
        {
            args: '--file FILE',
            exit: 1,
            file: JSON.stringify(LINK),
            has: ['Apply? [y/N]', 'Cancelled, nothing was sent.'],
            name: 'at a terminal "n" sends nothing',
            sent: [],
            steps: [ok(SAVED)],
            typed: 'n',
        },
        {
            args: '--file FILE',
            body: LINK,
            exit: 0,
            file: JSON.stringify(LINK),
            has: [
                'it is added, or it replaces the one of that store',
                'An upsert with the same IDs rewrites the stored store product: it clears store_status, the App Store subscription_group_id and the Google Play fallback product.',
                'Vendor Product ID: v-9',
            ],
            name: 'at a terminal "y" shows add or replace and the same-ID line, then sends the body',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [ok(SAVED)],
            typed: 'y',
        },
        {
            args: '--file FILE --yes --json',
            body: LINK,
            exit: 0,
            file: JSON.stringify(LINK),
            json: SAVED,
            name: '--yes asks nothing, sends no read first and posts the file object unchanged',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [ok(SAVED)],
        },
        {
            args: '--file FILE --yes',
            body: { ...PLAY_STORE, unknown_field: 1 },
            exit: 0,
            file: JSON.stringify({ ...PLAY_STORE, unknown_field: 1 }),
            name: 'a list item goes out as it is, also a field that the CLI does not know',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [ok(PLAY_STORE)],
        },
        {
            args: '--file FILE --yes',
            exit: exitCode.api,
            file: JSON.stringify(LINK),
            has: ['already belongs to another Adapty product'],
            name: 'the duplicate refusal of the server exits 4 with its message',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [{ body: DUPLICATE, status: 400 }],
        },
        {
            args: '--file FILE --yes --json',
            exit: exitCode.api,
            file: JSON.stringify(LINK),
            has: ['"error_code": "duplicate_vendor_product_store_id"'],
            name: '--json prints the duplicate refusal with its code',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [{ body: DUPLICATE, status: 400 }],
        },
        {
            args: '--file FILE',
            exit: exitCode.confirmRequired,
            file: JSON.stringify(FFB_LINK),
            has: [
                'Link the funnelfox-billing store product',
                'Adapty checks the pair in the production organization and copies it into the sandbox organization when it is not there.',
            ],
            name: 'a funnelfox-billing body: the question says the pair is checked and copied into the sandbox',
            sent: [],
            steps: [ok({ ...FFB_LINK, vendor_product_id: 'v-4' })],
        },
        {
            args: '--file FILE --yes',
            body: FFB_LINK,
            exit: exitCode.api,
            file: JSON.stringify(FFB_LINK),
            has: [
                'price_id: The production organization has no price with this ID for this product',
                'adapty stores catalog --app <app> --store funnelfox-billing --period <period>',
            ],
            name: 'a funnelfox-billing pair the organization lacks exits 4 with the server text and the catalog hint',
            sent: [`POST ${STORE_PRODUCTS_PATH}`],
            steps: [{ body: FFB_NOT_FOUND, status: 400 }],
        },
        {
            args: '--file FILE --yes',
            exit: exitCode.usage,
            file: JSON.stringify([LINK]),
            has: ['must hold a JSON object'],
            name: 'a file with an array is refused before any request',
            sent: [],
            steps: [ok(SAVED)],
        },
        {
            args: '--file FILE --yes',
            exit: exitCode.usage,
            file: '{"store":',
            has: ['JSON'],
            name: 'a file that is not JSON is refused before any request',
            sent: [],
            steps: [ok(SAVED)],
        },
    ];

    for (const row of upserts) {
        it(`upsert: ${row.name}`, async () => {
            expect(await runWithFile('products store-products upsert', row)).to.deep.equal([]);
        });
    }

    it('upsert --help carries the same-ID line and the products list hint for a duplicate ID', async () => {
        const { stdout } = await captureOutput(async () => run(['products', 'store-products', 'upsert', '--help'], { root: ROOT }));
        const help = stdout.replaceAll(/\s+/g, ' ');

        for (const text of [
            'An upsert with the same IDs rewrites the stored store product: it clears store_status, the App Store subscription_group_id and the Google Play fallback product.',
            'duplicate_vendor_product_store_id: find the product that has it with `products list`',
            'except an old funnelfox-billing store product listed with price_id null: the server refuses it',
            'no product of another app of the organization may link it (400 funnelfox_billing_price_linked_in_other_app)',
            'A refusal links nothing',
        ]) {
            expect(help).to.contain(text);
        }

        expect(help).not.to.contain('fallback_product is cleared always');
    });

    // External behavior: the delete asks with no read first, then deletes the
    // store product by its ID; a 404 exits 4 (PRD R6, R9).
    const deletes: Row[] = [
        {
            args: STORE_PRODUCT_ID,
            exit: exitCode.confirmRequired,
            has: [`Remove store product ${STORE_PRODUCT_ID} from product ${TEST_RESOURCE_ID}`, 'Re-run with --yes'],
            name: 'no terminal and no --yes exits 6 and sends nothing',
            sent: [],
            steps: [ok({ deleted: true, id: STORE_PRODUCT_ID })],
        },
        {
            args: `${STORE_PRODUCT_ID} --yes`,
            exit: 0,
            has: [`Removed store product ${STORE_PRODUCT_ID}.`],
            name: '--yes sends the DELETE of the ID and prints it',
            sent: [`DELETE ${STORE_PRODUCTS_PATH}${STORE_PRODUCT_ID}/`],
            steps: [ok({ deleted: true, id: STORE_PRODUCT_ID })],
        },
        {
            args: `${STORE_PRODUCT_ID} --yes --json`,
            exit: 0,
            json: { deleted: true, id: STORE_PRODUCT_ID },
            name: '--json prints {id, deleted: true}',
            sent: [`DELETE ${STORE_PRODUCTS_PATH}${STORE_PRODUCT_ID}/`],
            steps: [ok({ deleted: true, id: STORE_PRODUCT_ID })],
        },
        {
            args: `${STORE_PRODUCT_ID} --yes`,
            exit: exitCode.api,
            has: ['Vendor product does not exist.'],
            name: 'an ID that the product does not have exits 4 on the 404 of the server',
            sent: [`DELETE ${STORE_PRODUCTS_PATH}${STORE_PRODUCT_ID}/`],
            steps: [{ body: NOT_FOUND, status: 404 }],
        },
        {
            args: 'play_store --yes',
            exit: exitCode.usage,
            has: ['Invalid store product ID format.'],
            name: 'an ID that is not a UUID is refused before any request',
            sent: [],
            steps: [ok({ deleted: true, id: STORE_PRODUCT_ID })],
        },
    ];

    for (const row of deletes) {
        it(`delete: ${row.name}`, async () => {
            expect(await runRow('products store-products delete', row)).to.deep.equal([]);
        });
    }
});
