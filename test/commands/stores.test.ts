import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { restoreFetch } from '../helpers/mock-fetch.js';
import { APP, runCli, sent, serve, tempFolder, useStreams, writes } from '../helpers/retention-messaging.js';

import type { Answer } from '../helpers/retention-messaging.js';
import type * as sinon from 'sinon';

const BASE = `/apps/${APP}/stores`;

/** Fake key texts: the CLI sends a key as it reads it and leaves its checks to the server. */
const P8 = 'fake-p8-key-line-one\nfake-p8-key-line-two\n';
const SHARED_SECRET = 'fake-shared-secret-of-the-app';
const GOOGLE = '{"type": "service_account", "private_key_id": "g1", "private_key": "fake-rsa-key"}';
const ISSUER = '57246542-96fe-1a63-e053-0824d011072a';

const unset = { issuer_id: null, key_id: null, set: false };

/** A status; `stored` sets the keys that a write would replace. */
type Stored = { asc?: string; google?: string; iap?: string; promo?: string | undefined; secret?: boolean };

const unsetPromo = { key_id: null, set: false };

const status = (stored: Stored = {}) => ({
    app_store: {
        app_store_connect_key: stored.asc === undefined ? unset : { issuer_id: ISSUER, key_id: stored.asc, set: true },
        apple_app_id: null,
        bundle_id: 'com.example.app',
        in_app_purchase_key: stored.iap === undefined ? unset : { issuer_id: ISSUER, key_id: stored.iap, set: true },
        notifications: { last_notification_at: null, last_test_notification_at: null, url: 'https://example.test/apple/webhook/t/' },
        promotional_offers_key: stored.promo === undefined ? unsetPromo : { key_id: stored.promo, set: true },
        shared_secret: { set: stored.secret === true, valid: stored.secret === true ? true : null },
    },
    play_store: {
        bundle_id: 'com.example.app',
        notifications: {
            access_url: null as null | string,
            last_notification_at: null,
            topic: null as null | string,
            topic_created: false,
            url: 'https://example.test/google/webhook/t/',
        },
        service_account_key: stored.google === undefined
            ? { client_email: null, key_id: null, set: false, valid: null }
            : { client_email: 'x@p.iam.gserviceaccount.com', key_id: stored.google, set: true, valid: true },
    },
});

/** The answer of an App Store settings write: the status and the `written` list of the server. */
const writeAnswer = (written: unknown[] = [], stored: Stored = {}) => ({ ...status(stored), written });

/** The 409 of a write over a stored key, in the envelope of the store routes. */
const REPLACE_TEXT = '`shared_secret` is set already (a shared secret is set). Nothing changed. To replace it, send the request again with `replace` true.';

const replaceRefusal: Answer = {
    body: { error_code: 'store_key_already_set', errors: { shared_secret: [REPLACE_TEXT] }, status_code: 409 },
    status: 409,
};

describe('stores', () => {
    let fetchStub: sinon.SinonStub | undefined;
    let restoreStreams: () => void;
    let files: Awaited<ReturnType<typeof tempFolder>>;

    beforeEach(async () => {
        process.env.ADAPTY_TOKEN = 'test-token';
        restoreStreams = useStreams({ terminal: false });
        files = await tempFolder();
    });

    afterEach(async () => {
        if (fetchStub) {
            restoreFetch(fetchStub);
            fetchStub = undefined;
        }

        restoreStreams();
        await files.remove();
        delete process.env.ADAPTY_TOKEN;
    });

    /**
     * A run with the streams of a person at a terminal who types one line of `typed` for each question. Each question
     * opens its own reader, which drops the lines it buffered when it closes, so a line is typed only when a reader
     * resumes the input.
     */
    const atTerminal = async (args: string[], typed: string) => {
        const restore = useStreams({ terminal: true });
        const lines = typed.split('\n');
        const input = Object.assign(new PassThrough(), { isTTY: true });

        input.on('resume', () => {
            const line = lines.shift();

            if (line === undefined) {
                input.end();
            } else {
                input.write(`${line}\n`);
            }
        });

        Object.defineProperty(process, 'stdin', { configurable: true, value: input });

        try {
            return await runCli(args);
        } finally {
            restore();
        }
    };

    /** A run with no terminal; `stdin` is what a program pipes in. */
    const piped = async (args: string[], stdin: string | undefined) => {
        const restore = stdin === undefined ? () => undefined : useStreams({ terminal: false, typed: stdin });

        try {
            return await runCli(args);
        } finally {
            restore();
        }
    };

    // external: the route, method and body that each read, check and test command sends; it asks nothing
    describe('each command without a write sends its request', () => {
        type Row = { args: string[]; body?: unknown; method: string; path: string; shows?: string };

        const rows: Row[] = [
            { args: ['status'], method: 'GET', path: `${BASE}/`, shows: 'In-App Purchase key: not set' },
            { args: ['app-store', 'check'], method: 'POST', path: `${BASE}/app-store/check/`, shows: 'In-App Purchase key: not valid — refused' },
            { args: ['play-store', 'check'], method: 'POST', path: `${BASE}/play-store/check/`, shows: 'In-App Purchase key: not valid — refused' },
            {
                args: ['app-store', 'test-notification'],
                method: 'POST',
                path: `${BASE}/app-store/test-notification/`,
                shows: `Read the result: adapty stores app-store test-result --app ${APP} --token tok --requested-at t`,
            },
            {
                args: ['app-store', 'test-result', '--token', 'tok', '--requested-at', '2026-12-01T10:00:00Z'],
                body: { requested_at: '2026-12-01T10:00:00Z', test_notification_token: 'tok' },
                method: 'POST',
                path: `${BASE}/app-store/test-notification/result/`,
                shows: 'Test notification: pending',
            },
            {
                args: ['play-store', 'test-notification'],
                method: 'POST',
                path: `${BASE}/play-store/test-notification/`,
                shows: `Read the result: adapty stores play-store test-result --app ${APP} --requested-at t`,
            },
            {
                args: ['play-store', 'test-result', '--requested-at', '2026-12-01T10:00:00Z'],
                body: { requested_at: '2026-12-01T10:00:00Z' },
                method: 'POST',
                path: `${BASE}/play-store/test-notification/result/`,
                shows: 'Test notification: pending',
            },
        ];

        const answerOf = (row: Row): unknown => {
            if (row.args[0] === 'status') {
                return status();
            }

            return row.args[1] === 'check'
                ? { keys: [{ detail: 'refused', result: 'not_valid', setting: 'in_app_purchase_key' }] }
                : { cause: null, message_id: 'm', note: 'n', requested_at: 't', status: 'pending', test_notification_token: 'tok' };
        };

        for (const row of rows) {
            it(row.args.slice(0, 2).join(' '), async () => {
                fetchStub = serve([{ body: answerOf(row) }]);

                const { error, stdout } = await runCli(['stores', ...row.args, '--app', APP]);
                const requests = sent(fetchStub);

                expect(error, 'error').to.equal(undefined);
                expect(requests.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`${row.method} ${row.path}`]);
                const body = requests[0]?.body;

                expect(typeof body === 'string' ? JSON.parse(body) : body, 'body').to.deep.equal(row.body);
                expect(stdout, 'output').to.contain(row.shows ?? '');
            });
        }
    });

    // external + hard-limit (secret): the status shows the shared secret not set and both notification URLs, gives no
    // next step, and no key value
    describe('status with the In-App Purchase key and no shared secret gives no next step', () => {
        for (const json of [false, true]) {
            it(json ? 'with --json' : 'as text', async () => {
                fetchStub = serve([{ body: status({ iap: 'IAPKEY' }) }]);

                const { error, stdout } = await runCli(['stores', 'status', '--app', APP, ...(json ? ['--json'] : [])]);

                expect(error, 'error').to.equal(undefined);

                if (json) {
                    const shown = JSON.parse(stdout) as ReturnType<typeof status>;

                    expect(shown.app_store.shared_secret.set, 'shared secret').to.equal(false);
                    expect(shown.app_store.notifications.url, 'App Store URL').to.equal('https://example.test/apple/webhook/t/');
                    expect(shown.play_store.notifications.url, 'Google Play URL').to.equal('https://example.test/google/webhook/t/');
                } else {
                    expect(stdout).to.contain('Shared secret: not set');
                    expect(stdout).to.contain('Notification URL: https://example.test/apple/webhook/t/');
                    expect(stdout).to.contain('Push URL: https://example.test/google/webhook/t/');
                }

                expect(stdout.toLowerCase()).not.to.contain('next step');
                expect(stdout).not.to.contain('next_step');
                expect(stdout).not.to.contain(SHARED_SECRET);
                expect(stdout).not.to.contain('fake-p8-key');
            });
        }
    });

    // external + hard-limit (secret): each write sends the keys it read from a file or stdin in one request with no
    // status read, and never prints them
    describe('readSecrets: each write sends the key of its file or stdin with --yes', () => {
        type Row = {
            /** The answer of the server; `--json` prints it as it came. */
            answer?: unknown;
            args: () => Promise<string[]>;
            body: unknown;
            id: string;
            method: string;
            path: string;
            /** Lines of the human output. */
            shows?: string[];
            stdin?: string;
        };

        const iapArgs = async () => ['--in-app-purchase-key-file', await files.write('iap.p8', P8), '--in-app-purchase-issuer-id', ISSUER,
            '--in-app-purchase-key-id', 'IAPKEY'];

        const filled = [
            { key_id: 'IAPKEY', result: 'saved', setting: 'in_app_purchase_key' },
            { key_id: 'IAPKEY', result: 'saved', same_key_as: 'in_app_purchase_key', setting: 'promotional_offers_key' },
        ];

        const rows: Row[] = [
            {
                args: async () => ['app-store', 'set', '--apple-app-id', '123',
                    '--in-app-purchase-key-file', await files.write('iap.p8', P8), '--in-app-purchase-issuer-id', ISSUER,
                    '--in-app-purchase-key-id', 'IAPKEY', '--shared-secret-file', await files.write('secret.txt', SHARED_SECRET),
                    '--promotional-offers-key-file', await files.write('promo.p8', P8), '--promotional-offers-key-id', 'PROMO'],
                body: {
                    apple_app_id: '123',
                    in_app_purchase_key: { issuer_id: ISSUER, key_id: 'IAPKEY', private_key: P8 },
                    promotional_offers_key: { key_id: 'PROMO', private_key: P8 },
                    shared_secret: SHARED_SECRET,
                },
                id: 'app-store set, every setting from files',
                method: 'PATCH',
                path: `${BASE}/app-store/`,
            },
            {
                args: () => Promise.resolve(['app-store', 'set', '--shared-secret-file', '-']),
                body: { shared_secret: `${SHARED_SECRET}\n` },
                id: 'app-store set, the shared secret from stdin',
                method: 'PATCH',
                path: `${BASE}/app-store/`,
                stdin: SHARED_SECRET,
            },
            // The server fills the promotional offers key, and --json is its answer as it came
            {
                answer: writeAnswer(filled, { iap: 'IAPKEY', promo: 'IAPKEY' }),
                args: async () => ['app-store', 'set', ...(await iapArgs()), '--json'],
                body: { in_app_purchase_key: { issuer_id: ISSUER, key_id: 'IAPKEY', private_key: P8 } },
                id: 'app-store set, the In-App Purchase key; --json prints the answer with written',
                method: 'PATCH',
                path: `${BASE}/app-store/`,
            },
            {
                answer: writeAnswer(filled, { iap: 'IAPKEY', promo: 'IAPKEY' }),
                args: async () => ['app-store', 'set', ...(await iapArgs())],
                body: { in_app_purchase_key: { issuer_id: ISSUER, key_id: 'IAPKEY', private_key: P8 } },
                id: 'app-store set, the In-App Purchase key; the output prints each written row',
                method: 'PATCH',
                path: `${BASE}/app-store/`,
                shows: [
                    'In-App Purchase key: saved (key id IAPKEY)',
                    'Promotional offers key: saved, the same key as the In-App Purchase key (key id IAPKEY)',
                ],
            },
            // D-42: the App Store Connect API key goes in the App Store write
            {
                args: async () => ['app-store', 'set', '--app-store-connect-key-file', await files.write('asc.p8', P8),
                    '--app-store-connect-issuer-id', ISSUER, '--app-store-connect-key-id', 'ASCKEY'],
                body: { app_store_connect_key: { issuer_id: ISSUER, key_id: 'ASCKEY', private_key: P8 } },
                id: 'app-store set, the App Store Connect API key',
                method: 'PATCH',
                path: `${BASE}/app-store/`,
            },
            {
                args: async () => ['play-store', 'set', '--service-account-key-file', await files.write('key.json', GOOGLE)],
                body: { service_account_key: GOOGLE },
                id: 'play-store set',
                method: 'PUT',
                path: `${BASE}/play-store/service-account-key/`,
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const args = await row.args();
                const answer = row.answer ?? (row.method === 'PATCH' ? writeAnswer() : status());

                fetchStub = serve([{ body: answer }]);

                const result = await piped(['stores', ...args, '--app', APP, '--yes'], row.stdin);

                const requests = sent(fetchStub);

                expect(result.error, 'error').to.equal(undefined);
                expect(requests.map(({ method, path }) => `${method} ${path}`), 'one request, no status read').to.deep.equal([`${row.method} ${row.path}`]);
                expect(JSON.parse(String(requests[0]?.body)), 'body').to.deep.equal(row.body);

                if (args.includes('--json')) {
                    expect(JSON.parse(result.stdout), 'the answer as it came').to.deep.equal(answer);
                }

                for (const line of row.shows ?? []) {
                    expect(result.stdout, 'output').to.contain(line);
                }

                expect(`${result.stdout}${result.stderr}`, 'output').not.to.contain('fake-p8-key').and.not.to.contain(SHARED_SECRET);
            });
        }
    });

    // hard-limit (secret): a key given as a flag value is refused with exit 2 before any request; no output holds it
    describe('refuseSecretValues and readSecret: a key on the command line', () => {
        const VALUE = 'f00dfeedSECRETVALUE';

        /** `noYes`: no --yes and no terminal, so a question before the refusal would exit 6, not 2. */
        type Row = { args: string[]; id: string; noYes?: true };

        const rows: Row[] = [
            { args: ['app-store', 'set'], id: 'no setting: exit 2 before any question', noYes: true },
            { args: ['app-store', 'set', `--shared-secret=${VALUE}`], id: 'the value flag of the shared secret' },
            { args: ['app-store', 'set', `--shared-secret=${VALUE}`, '--json'], id: 'the same with --json' },
            {
                args: ['app-store', 'set', '--app-store-connect-key-file', `${VALUE}\n`, '--app-store-connect-issuer-id', ISSUER,
                    '--app-store-connect-key-id', 'K'],
                id: 'a key with a newline in place of the path',
            },
            { args: ['play-store', 'set', '--service-account-key-file', `{"private_key": "${VALUE}"}`], id: 'a JSON key in place of the path' },
            { args: ['app-store', 'set', `--no-such-flag=${VALUE}`], id: 'an unknown flag with a value' },
            { args: ['app-store', 'set', `-----${VALUE}`], id: 'a key that starts with dashes, as a PEM line does' },
            { args: ['app-store', 'set', `-p${VALUE}`], id: 'a value glued to an unknown short flag, as in -pPASSWORD' },
            {
                args: ['app-store', 'set', '--app-store-connect-key-file', 'x', '--app-store-connect-issuer-id', ISSUER,
                    '--app-store-connect-key-id', 'K', VALUE],
                id: 'a stray argument',
            },
            { args: ['play-store', 'create-topic', VALUE], id: 'a stray argument of play-store create-topic' },
            { args: ['app-store', 'set', '--apple-app-id', ''], id: 'an empty Apple App ID, before any question', noYes: true },
            { args: ['play-store', 'set', '--service-account-key-file', 'x', '--service-account-key', VALUE], id: 'the value flag of the Google key' },
            // review CLI-E1: oclif gives a value flag typed after an ID flag with no value to that ID flag
            { args: ['app-store', 'set', '--apple-app-id', `--shared-secret=${VALUE}`], id: 'a value flag taken as the value of an ID flag' },
            {
                // a key file that exists, so that only the key ID can stop the write
                args: ['app-store', 'set', '--in-app-purchase-key-file', fileURLToPath(import.meta.url), '--in-app-purchase-issuer-id',
                    ISSUER, '--in-app-purchase-key-id', `MIGT${VALUE}\nline-two`],
                id: 'a key pasted in place of a key ID',
            },
            { args: ['app-store', 'set', '--shared-secret-file', `/no/such/dir/${VALUE}`], id: 'a path with no file' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                process.exitCode = undefined;
                fetchStub = serve([{ body: status() }]);

                const result = await runCli(['stores', ...row.args, '--app', APP, ...(row.noYes ? [] : ['--yes'])]);
                const exit = result.error?.oclif?.exit ?? process.exitCode;

                process.exitCode = undefined;

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(fetchStub.callCount, 'requests').to.equal(0);
                expect(`${result.error?.message ?? ''}${result.stdout}${result.stderr}`, 'output').not.to.contain(VALUE);
            });
        }
    });

    // hard-limit (secret): a stray word of a stores command, also one typed before the flags (oclif then reads it as
    // a word of the command ID and finds no command), also with --help or after the help command, exits 2 with no
    // request; no output holds it
    describe('command_not_found and init hooks and parseHidingValues: a stray word of a stores command', () => {
        const VALUE = 'f00dfeedSECRETVALUE';

        type Row = { args: string[]; help?: string[] | true; id: string; names?: string };

        const rows: Row[] = [
            { args: ['status', VALUE, '--app', APP], id: 'a word before the flags of status', names: '`adapty stores status` takes no argument' },
            { args: ['status', VALUE, '--app', APP, '--json'], id: 'the same with --json' },
            { args: ['status', '--app', APP, VALUE], id: 'a word after the flags of status' },
            { args: ['status', '--app', APP, VALUE, '--json'], id: 'a word after the flags of status, with --json' },
            { args: ['app-store', 'check', '--app', APP, VALUE], id: 'a word after the flags of app-store check' },
            { args: ['play-store', 'test-result', '--app', APP, '--requested-at', '2026-12-01T10:00:00Z', VALUE], id: 'a word after the flags of play-store test-result' },
            { args: ['play-store', VALUE, '--app', APP], id: 'a word in place of a play-store command', names: 'No command of `adapty stores play-store` matches' },
            { args: [VALUE, 'status', '--app', APP], id: 'a word in place of a stores command', names: 'No command of `adapty stores` matches' },
            // PRD example 8: the connect-key command left by D-42, so both words name no command
            {
                args: ['app-store', 'connect-key', VALUE, '--app', APP],
                id: 'a word after the removed app-store connect-key, before the flags',
                names: 'No command of `adapty stores app-store` matches',
            },
            { args: ['app-store', 'set', VALUE, '--app', APP], id: 'a word before the flags of app-store set', names: '`adapty stores app-store set` takes no argument' },
            { args: ['status', VALUE, '--app', APP, '--help'], id: 'a word before the flags of status, with --help', names: '`adapty stores status` takes no argument' },
            { args: ['status', VALUE, '--help', '--json'], id: 'a word before --help of status, with --json' },
            { args: [VALUE, '--help'], id: 'a word in place of a stores command, with --help', names: 'No command of `adapty stores` matches' },
            { args: ['status', VALUE], help: true, id: 'a word after the stores words of the help command', names: '`adapty stores status` takes no argument' },
            {
                args: ['app-store', 'set', `--shared-secret=${VALUE}`],
                help: true,
                id: 'a flag value after the stores words of the help command',
                names: 'Nonexistent flag: --shared-secret.',
            },
            {
                args: ['app-store', 'set', `--shared-secret=${VALUE}`],
                help: ['-n'],
                id: 'a flag value after the stores words of the help command with -n',
                names: 'Nonexistent flag: --shared-secret.',
            },
            {
                args: ['app-store', 'set'],
                help: [`--shared-secret=${VALUE}`],
                id: 'a flag value before the stores words of the help command',
                names: 'Nonexistent flag: --shared-secret.',
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                process.exitCode = undefined;
                fetchStub = serve([{ body: status() }]);

                const result = await runCli([...(row.help ? ['help', ...(row.help === true ? [] : row.help)] : []), 'stores', ...row.args]);
                const exit = result.error?.oclif?.exit ?? process.exitCode;
                const output = `${result.error?.message ?? ''}${result.stdout}${result.stderr}`;

                process.exitCode = undefined;

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(fetchStub.callCount, 'requests').to.equal(0);
                expect(output, 'output').not.to.contain(VALUE);

                if (row.names !== undefined) {
                    expect(output, 'names the command words').to.contain(row.names);
                }

                if (row.args.includes('--json')) {
                    expect((JSON.parse(result.stdout) as { error: { message: string } }).error.message, '--json error').to.contain('not printed');
                }
            });
        }

        for (const argv of [['stores', 'status', '--help'], ['help', 'stores', 'status']]) {
            it(`${argv.join(' ')} still shows the help of the command`, async () => {
                const { error, stdout } = await runCli(argv);

                expect(error, 'error').to.equal(undefined);
                expect(stdout).to.contain('adapty stores status --app');
            });
        }

        it('another topic keeps the error of oclif', async () => {
            const { error } = await runCli(['apps', 'no-such-command']);

            expect(error?.oclif?.exit, 'exit').to.equal(exitCode.usage);
            expect(error?.message).to.equal('command apps:no-such-command not found');
        });
    });

    // external: a write asks first; with no terminal and no --yes it exits 6, also with the key on stdin
    describe('confirmStoreWrite: the yes before a write', () => {
        type Row = {
            exit?: number;
            extra: string[];
            id: string;
            stdin?: string;
            /** The key is typed on the stdin of a terminal (stdin and stdout are terminals). */
            stdinAtTerminal?: true;
            terminal?: string;
            writes: number;
        };

        const rows: Row[] = [
            { exit: exitCode.confirmRequired, extra: [], id: '(a) no terminal, no --yes', writes: 0 },
            { exit: exitCode.confirmRequired, extra: [], id: '(b) the key on stdin, no --yes', stdin: SHARED_SECRET, writes: 0 },
            { exit: 1, extra: [], id: '(c) terminal, "n"', terminal: 'n', writes: 0 },
            { extra: [], id: '(d) terminal, "y"', terminal: 'y', writes: 1 },
            // defect (code review): the question read the used-up stdin and the process ended with exit 13
            {
                exit: exitCode.confirmRequired,
                extra: [],
                id: '(e) terminal, the key typed on stdin, no --yes',
                stdin: SHARED_SECRET,
                stdinAtTerminal: true,
                writes: 0,
            },
        ];

        const runRow = async (row: Row, args: string[]) => {
            if (row.stdinAtTerminal === true) {
                const restore = useStreams({ terminal: true, typed: row.stdin ?? '' });

                try {
                    return await runCli(args);
                } finally {
                    restore();
                }
            }

            return row.terminal === undefined ? piped(args, row.stdin) : atTerminal(args, row.terminal);
        };

        for (const row of rows) {
            it(row.id, async () => {
                const file = row.stdin === undefined ? await files.write('secret.txt', SHARED_SECRET) : '-';
                const args = ['stores', 'app-store', 'set', '--app', APP, '--shared-secret-file', file, ...row.extra];

                fetchStub = serve([{ body: writeAnswer() }]);

                const result = await runRow(row, args);

                expect(result.error?.oclif?.exit, 'exit').to.equal(row.exit);
                expect(writes(fetchStub).length, 'writes').to.equal(row.writes);
                expect(`${result.error?.message ?? ''}${result.stderr}`, 'effect').to.contain('Write the App Store settings');
            });
        }
    });

    // external: the replace decision comes from the server. The write goes with no status read; its 409
    // store_key_already_set gives the second question with the server text, or exit 6 when nobody can answer
    describe('sendStoreWrite: a write over a stored shared secret', () => {
        type Row = {
            exit?: number;
            extra: string[];
            id: string;
            /** The questions asked; the second one shows the server text. */
            prompts: number;
            /** The `replace` of each request sent. */
            replaces: (boolean | undefined)[];
            typed?: string;
        };

        const rows: Row[] = [
            { extra: [], id: 'terminal, yes twice: the write goes again with replace', prompts: 2, replaces: [undefined, true], typed: 'y\ny' },
            { exit: 1, extra: [], id: 'terminal, yes then no: cancelled after one request', prompts: 2, replaces: [undefined], typed: 'y\nn' },
            { exit: exitCode.confirmRequired, extra: ['--yes'], id: 'no terminal, --yes only: exit 6 with the server text', prompts: 0, replaces: [undefined] },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const args = ['stores', 'app-store', 'set', '--app', APP, '--shared-secret-file', await files.write('s.txt', SHARED_SECRET), ...row.extra];

                fetchStub = serve([replaceRefusal, { body: writeAnswer([{ key_id: null, result: 'saved', setting: 'shared_secret' }], { secret: true }) }]);

                const result = row.typed === undefined ? await runCli(args) : await atTerminal(args, row.typed);
                const requests = sent(fetchStub);

                expect(result.error?.oclif?.exit, 'exit').to.equal(row.exit);
                expect(requests.map(({ method }) => method), 'no status read').to.deep.equal(row.replaces.map(() => 'PATCH'));
                expect(requests.map(({ body }) => (JSON.parse(String(body)) as { replace?: boolean }).replace), 'replace').to.deep.equal(row.replaces);
                expect(result.stderr.split('Apply? [y/N]').length - 1, 'questions').to.equal(row.prompts);
                expect(`${result.error?.message ?? ''}${result.stderr}`, 'the server text').to.contain('is set already (a shared secret is set)');
                expect(`${result.error?.message ?? ''}${result.stdout}${result.stderr}`, 'no key').not.to.contain(SHARED_SECRET);

                if (row.exit === exitCode.confirmRequired) {
                    expect(result.error?.message, 'the re-run hint').to.contain('re-run with --replace --yes');
                }
            });
        }
    });

    // external: play-store create-topic asks first and sends the create again with no body
    it('play-store create-topic sends the create again after a yes', async () => {
        const answer = status({ google: 'g1' });

        answer.play_store.notifications.topic = 'projects/p/topics/adapty-t';
        answer.play_store.notifications.topic_created = true;
        fetchStub = serve([{ body: answer }]);

        const refused = await runCli(['stores', 'play-store', 'create-topic', '--app', APP]);
        const done = await runCli(['stores', 'play-store', 'create-topic', '--app', APP, '--yes']);

        expect(refused.error?.oclif?.exit, 'exit without --yes').to.equal(exitCode.confirmRequired);
        expect(done.error, 'error').to.equal(undefined);
        expect(done.stdout).to.contain('Topic created: yes');

        expect(writes(fetchStub).map(request => `${request.method} ${request.path}`)).to.deep.equal([`POST ${BASE}/play-store/topic/`]);
        expect(writes(fetchStub)[0]?.body, 'no topic in the body').to.equal(undefined);
    });

    // external: the topic lines of `status` show the topic and the topic-created flag as the server gives them
    describe('status shows the Play Console topic and whether it is created', () => {
        const topic = 'projects/p/topics/adapty-t';

        type Row = { accessUrl?: string; created: boolean; id: string; shows: string[]; topic: null | string };

        const rows: Row[] = [
            { created: true, id: 'created', shows: [`Topic for Play Console: ${topic}`, 'Topic created: yes'], topic },
            { created: false, id: 'not created', shows: [`Topic for Play Console: ${topic}`, 'Topic created: no'], topic },
            {
                accessUrl: 'https://console.example.test/t',
                created: true,
                id: 'with an access URL',
                shows: ['Topic access URL: https://console.example.test/t'],
                topic,
            },
            { created: false, id: 'no topic', shows: ['Topic for Play Console: none', 'Topic created: no'], topic: null },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const answer = status({ google: 'g1' });

                answer.play_store.notifications.topic = row.topic;
                answer.play_store.notifications.topic_created = row.created;
                answer.play_store.notifications.access_url = row.accessUrl ?? null;
                fetchStub = serve([{ body: answer }]);

                const { error, stdout } = await runCli(['stores', 'status', '--app', APP]);

                expect(error, 'error').to.equal(undefined);

                for (const shown of row.shows) {
                    expect(stdout).to.contain(shown);
                }
            });
        }
    });

    // external: the FunnelFox Billing block of the status, as the server gives it; with no connection the status sends
    // the person to the dashboard, the only place that connects it
    describe('status shows the FunnelFox Billing connection', () => {
        const CONNECTED = {
            can_create_products: true,
            checkout_settings: { app_return_url: 'myapp://checkout', template: 'tiles' },
            connected: true,
            payment_provider_type: 'stripe',
            production_org_id: 'live_c11e47',
            sandbox_org_id: 'sndbx_c11e47',
        };

        const NOT_CONNECTED = {
            can_create_products: true,
            checkout_settings: { app_return_url: null, template: 'express' },
            connected: false,
            payment_provider_type: null,
            production_org_id: null,
            sandbox_org_id: null,
        };

        type Row = { block?: unknown; hides?: string[]; id: string; shows: string[] };

        const rows: Row[] = [
            {
                block: CONNECTED,
                hides: ['App settings → FunnelFox Billing'],
                id: 'connected',
                shows: [
                    'FunnelFox Billing',
                    '  Connected: yes',
                    '  Production organization: live_c11e47',
                    '  Sandbox organization: sndbx_c11e47',
                    '  Payment provider: stripe',
                    '  Adapty can create products: yes',
                    '  Checkout template: tiles',
                    '  Checkout app return URL: myapp://checkout',
                ],
            },
            {
                block: { ...CONNECTED, can_create_products: false, payment_provider_type: null, sandbox_org_id: null },
                id: 'connected, with no sandbox twin, no provider and no service key',
                shows: [
                    '  Sandbox organization: none',
                    '  Payment provider: none',
                    '  Adapty can create products: no (products push --store funnelfox-billing and the sandbox copy of a link are refused with funnelfox_billing_key_missing)',
                ],
            },
            {
                block: NOT_CONNECTED,
                hides: ['Production organization', 'Adapty can create products'],
                id: 'not connected',
                shows: [
                    'FunnelFox Billing',
                    '  Connected: no. Connect it in the Adapty Dashboard: App settings → FunnelFox Billing.',
                    '  Checkout template: express',
                    '  Checkout app return URL: none (no "Back to the app" button)',
                ],
            },
            { hides: ['FunnelFox Billing'], id: 'an answer with no block, of a server before it', shows: ['Google Play'] },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const answer = row.block === undefined ? status() : { ...status(), funnelfox_billing: row.block };

                fetchStub = serve([{ body: answer }]);

                const { error, stdout } = await runCli(['stores', 'status', '--app', APP]);

                expect(error, 'error').to.equal(undefined);

                for (const shown of row.shows) {
                    expect(stdout).to.contain(shown);
                }

                for (const hidden of row.hides ?? []) {
                    expect(stdout).not.to.contain(hidden);
                }
            });
        }

        it('--json prints the block as the server sent it', async () => {
            fetchStub = serve([{ body: { ...status(), funnelfox_billing: CONNECTED } }]);

            const { error, stdout } = await runCli(['stores', 'status', '--app', APP, '--json']);

            expect(error, 'error').to.equal(undefined);
            expect((JSON.parse(stdout) as { funnelfox_billing: unknown }).funnelfox_billing).to.deep.equal(CONNECTED);
        });
    });

    // external: the checkout settings write sends both settings in one PUT, never fills one in from a read, and asks
    describe('funnelfox-billing checkout-settings set', () => {
        const SET = ['stores', 'funnelfox-billing', 'checkout-settings', 'set', '--app', APP];
        const PATH = `${BASE}/funnelfox-billing/checkout-settings/`;

        const saved = (settings: { app_return_url: null | string; template: string }) => ({
            ...status(),
            funnelfox_billing: {
                can_create_products: true,
                checkout_settings: settings,
                connected: false,
                payment_provider_type: null,
                production_org_id: null,
                sandbox_org_id: null,
            },
        });

        type Row = { args: string[]; body: unknown; id: string; shows: string };

        const rows: Row[] = [
            {
                args: ['--template', 'express', '--app-return-url', ' myapp://checkout ', '--yes'],
                body: { app_return_url: ' myapp://checkout ', template: 'express' },
                id: 'a template and a URL, sent as given',
                shows: 'Checkout app return URL: myapp://checkout',
            },
            {
                args: ['--template', 'wallet-first', '--no-app-return-url', '--yes'],
                body: { app_return_url: null, template: 'wallet-first' },
                id: '--no-app-return-url sends null',
                shows: 'Checkout app return URL: none',
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const body = row.body as { app_return_url: null | string; template: string };

                const settings = { app_return_url: body.app_return_url?.trim() ?? null, template: body.template };

                fetchStub = serve([{ body: saved(settings) }]);

                const { error, stdout } = await runCli([...SET, ...row.args]);
                const requests = sent(fetchStub);

                expect(error, 'error').to.equal(undefined);
                expect(requests.map(({ method, path }) => `${method} ${path}`), 'one PUT, no read').to.deep.equal([`PUT ${PATH}`]);
                expect(JSON.parse(requests[0]?.body as string)).to.deep.equal(row.body);
                expect(stdout).to.contain(row.shows);
            });
        }

        for (const { args, id, says } of [
            { args: ['--template', 'express'], id: 'neither URL flag', says: '--app-return-url' },
            { args: ['--template', 'express', '--app-return-url', 'myapp://x', '--no-app-return-url'], id: 'both URL flags', says: '--no-app-return-url' },
            { args: ['--app-return-url', 'myapp://x'], id: 'no --template', says: 'Missing required flag template' },
            { args: ['--template', 'modern', '--no-app-return-url'], id: 'an unknown template', says: 'express' },
            { args: ['--template', 'express', '--app-return-url', ' '], id: 'an empty URL', says: 'to remove the button, give --no-app-return-url' },
        ]) {
            it(`refuses ${id} with exit 2 and sends nothing`, async () => {
                fetchStub = serve([{ body: saved({ app_return_url: null, template: 'express' }) }]);

                const { error } = await runCli([...SET, ...args, '--yes']);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(error?.message).to.contain(says);
                expect(sent(fetchStub)).to.deep.equal([]);
            });
        }

        it('asks first: with no terminal and no --yes it exits 6, says both settings and sends nothing', async () => {
            fetchStub = serve([{ body: saved({ app_return_url: null, template: 'express' }) }]);

            const { error } = await runCli([...SET, '--template', 'classic', '--no-app-return-url']);

            expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
            expect(error?.message).to.contain('template classic, no "Back to the app" button');
            expect(sent(fetchStub)).to.deep.equal([]);
        });

        it('at a terminal a yes sends the write', async () => {
            fetchStub = serve([{ body: saved({ app_return_url: 'myapp://x', template: 'tiles' }) }]);

            const { error } = await atTerminal([...SET, '--template', 'tiles', '--app-return-url', 'myapp://x'], 'y');

            expect(error, 'error').to.equal(undefined);
            expect(writes(fetchStub).map(({ method }) => method)).to.deep.equal(['PUT']);
        });

        it('a URL the server refuses exits 4 with its text, and --json keeps the field', async () => {
            const refusal = {
                body: { error_code: 'base_error', errors: { app_return_url: ['Enter a URL with a scheme, such as myapp://checkout'] }, status_code: 400 },
                status: 400,
            };

            fetchStub = serve([refusal]);

            const { error } = await runCli([...SET, '--template', 'express', '--app-return-url', 'https:/x', '--yes']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error?.message).to.contain('app_return_url: Enter a URL with a scheme');

            const json = await runCli([...SET, '--template', 'express', '--app-return-url', 'https:/x', '--yes', '--json']);

            process.exitCode = 0;
            const printed = JSON.parse(json.stdout) as { error: { errors: unknown } };

            expect(printed.error.errors).to.deep.equal(refusal.body.errors);
        });
    });

    // external: the catalog is a read of one store for one period: it asks nothing, prints one row per item with the
    // fields that decide a link, and says how to link one
    describe('catalog lists the products of a store to link', () => {
        const page = (data: unknown[]) => ({ data, meta: { pagination: { count: data.length, page: 1, pages: 1 } } });

        const FFB_ITEM = {
            in_sandbox: true,
            intro: { period: 7, price: null, type: 'free_trial', unit: 'days' },
            linked_in_other_app: false,
            price: { amount: '9.99', currency: 'USD' },
            price_id: 'premium_monthly',
            product_title: 'Premium access',
            product_type: 'funnelfox_billing',
            store_product_id: 'premium',
            vendor_product_id: null,
        };

        const FFB_OTHER = {
            ...FFB_ITEM,
            in_sandbox: false,
            intro: { period: 1, price: '0.99', type: 'paid_trial', unit: 'months' },
            linked_in_other_app: true,
            price_id: 'premium_monthly_b',
            product_title: null,
            vendor_product_id: 'vp-1',
        };

        type Row = {
            answer: unknown;
            hides?: string[];
            id: string;
            period: string;
            shows: string[];
            store: string;
        };

        const rows: Row[] = [
            {
                answer: page([FFB_ITEM]),
                hides: ['linked_in_other_app', 'copies it into the sandbox'],
                id: 'FunnelFox Billing: a price that no app links',
                period: 'monthly',
                shows: [
                    'Product ID  Price ID         Title           Price     Intro              In sandbox  Linked in other app  Linked here',
                    'premium     premium_monthly  Premium access  9.99 USD  free trial 7 days  yes         no                   no',
                    `adapty products store-products upsert --app ${APP} --product PRODUCT_ID --file BODY.json`,
                    '{"store":"funnelfox-billing","product_id":"<Product ID>","price_id":"<Price ID>"}',
                ],
                store: 'funnelfox-billing',
            },
            {
                answer: page([FFB_ITEM, FFB_OTHER]),
                id: 'FunnelFox Billing: a price that another app links, not in the sandbox, linked here',
                period: 'monthly',
                shows: [
                    'premium     premium_monthly_b  —               9.99 USD  paid trial 1 month at 0.99 USD  no          yes                  yes',
                    'Linked in other app "yes": another app of this FunnelFox Billing organization links it, and a link here is refused',
                    'In sandbox "no": Adapty copies it into the sandbox organization when you link it.',
                    'Linked here "yes": a product of this app links it already',
                ],
                store: 'funnelfox-billing',
            },
            {
                answer: page([
                    { product_type: 'app_store_subscription', store_product_id: 'com.app.monthly', subscription_group_id: '2100', vendor_product_id: null },
                ]),
                id: 'App Store: a subscription with its group',
                period: 'monthly',
                shows: [
                    'Product ID       Type          Group ID  Linked here',
                    'com.app.monthly  subscription  2100      no',
                    '{"store":"app_store","app_store_id":"<Product ID>","subscription_group_id":"<Group ID>"}',
                ],
                store: 'app_store',
            },
            {
                answer: page([
                    { base_plan_id: 'monthly', product_type: 'play_store_subscription', store_product_id: 'premium', vendor_product_id: 'vp-2' },
                    { product_type: 'play_store_in_app', store_product_id: 'coins', vendor_product_id: null },
                ]),
                id: 'Google Play: a subscription base plan and an in-app product',
                period: 'monthly',
                shows: [
                    'Product ID  Type          Base plan ID  Linked here',
                    'premium     subscription  monthly       yes',
                    'coins       in-app        —             no',
                    '{"store":"play_store","play_store_id":"<Product ID>","base_plan_id":"<Base plan ID>"}',
                ],
                store: 'play_store',
            },
            {
                answer: page([]),
                hides: ['Product ID'],
                id: 'an empty catalog says so',
                period: 'lifetime',
                shows: ['No FunnelFox Billing products for the period lifetime.'],
                store: 'funnelfox-billing',
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                fetchStub = serve([{ body: row.answer }]);

                const { error, stdout } = await runCli(['stores', 'catalog', '--app', APP, '--store', row.store, '--period', row.period]);
                const requests = sent(fetchStub);

                expect(error, 'error').to.equal(undefined);
                expect(requests.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`GET /apps/${APP}/store-catalog/${row.store}/`]);
                expect(requests[0]?.query.get('product_period')).to.equal(row.period);

                for (const shown of row.shows) {
                    expect(stdout).to.contain(shown);
                }

                for (const hidden of row.hides ?? []) {
                    expect(stdout).not.to.contain(hidden);
                }
            });
        }

        it('--json prints the answer as the server sent it', async () => {
            const answer = page([FFB_ITEM, FFB_OTHER]);

            fetchStub = serve([{ body: answer }]);

            const { error, stdout } = await runCli(['stores', 'catalog', '--app', APP, '--store', 'funnelfox-billing', '--period', 'monthly', '--json']);

            expect(error, 'error').to.equal(undefined);
            expect(JSON.parse(stdout)).to.deep.equal(answer);
        });

        for (const { args, id } of [
            { args: ['--store', 'stripe', '--period', 'monthly'], id: 'a store with no catalog' },
            { args: ['--store', 'app_store', '--period', 'daily'], id: 'an unknown period' },
            { args: ['--store', 'app_store'], id: 'no period' },
        ]) {
            it(`refuses ${id} with exit 2 and sends nothing`, async () => {
                fetchStub = serve([{ body: page([]) }]);

                const { error } = await runCli(['stores', 'catalog', '--app', APP, ...args]);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(sent(fetchStub)).to.deep.equal([]);
            });
        }

        it('an app with no FunnelFox Billing connection exits 4 and is sent to the dashboard', async () => {
            fetchStub = serve([{
                body: { error_code: 'funnelfox_billing_not_connected', errors: { non_field_errors: ['Connect the app to FunnelFox Billing first'] }, status_code: 404 },
                status: 404,
            }]);

            const { error } = await runCli(['stores', 'catalog', '--app', APP, '--store', 'funnelfox-billing', '--period', 'monthly']);

            expect(error?.oclif?.exit).to.equal(exitCode.api);
            expect(error?.message).to.contain('Connect the app to FunnelFox Billing first');
            expect(error?.message).to.contain('App settings → FunnelFox Billing');
        });

        it('--help says how to link an item and what linked_in_other_app means', async () => {
            const { stdout } = await runCli(['stores', 'catalog', '--help']);
            const help = stdout.replaceAll(/\s+/g, ' ');

            expect(help).to.contain('products store-products upsert');
            // oclif breaks a long word at the width of the terminal
            expect(stdout.replaceAll(/\s+/g, '')).to.contain('{"store":"funnelfox-billing","product_id":"<store_product_id>","price_id":"<price_id>"}');
            expect(help).to.contain('linked_in_other_app true means another app connected to the same FunnelFox Billing organization links it');
        });
    });
});
