import { PassThrough } from 'node:stream';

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
const status = (stored: { asc?: string; google?: string; iap?: string; secret?: boolean } = {}) => ({
    app_store: {
        app_store_connect_key: stored.asc === undefined ? unset : { issuer_id: ISSUER, key_id: stored.asc, set: true },
        apple_app_id: null,
        bundle_id: 'com.example.app',
        in_app_purchase_key: stored.iap === undefined ? unset : { issuer_id: ISSUER, key_id: stored.iap, set: true },
        next_step: 'in_app_purchase_key',
        notifications: { last_notification_at: null, last_test_notification_at: null, url: 'https://example.test/apple/webhook/t/' },
        promotional_offers_key: { key_id: null, set: false },
        shared_secret: { set: stored.secret === true, valid: stored.secret === true ? true : null },
    },
    play_store: {
        bundle_id: 'com.example.app',
        next_step: 'google_service_account_key',
        notifications: {
            last_notification_at: null,
            topic: null as null | string,
            topic_source: null as null | string,
            url: 'https://example.test/google/webhook/t/',
        },
        service_account_key: stored.google === undefined
            ? { client_email: null, key_id: null, set: false, valid: null }
            : { client_email: 'x@p.iam.gserviceaccount.com', key_id: stored.google, set: true, valid: true },
    },
});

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
            { args: ['status'], method: 'GET', path: `${BASE}/`, shows: 'Next step: write the In-App Purchase key' },
            {
                args: ['notification-urls'],
                method: 'GET',
                path: `${BASE}/notification-urls/`,
                shows: 'App Store server notification URL: https://a\nGoogle Play push URL: https://g',
            },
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

            if (row.args[0] === 'notification-urls') {
                return { app_store: { url: 'https://a' }, play_store: { url: 'https://g' } };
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

    // external + hard-limit (secret): each write sends the keys it read from a file or stdin, and never prints them
    describe('readSecrets: each write sends the key of its file or stdin with --yes', () => {
        type Row = {
            args: () => Promise<string[]>;
            body: unknown;
            id: string;
            method: string;
            path: string;
            stdin?: string;
        };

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
            {
                args: async () => ['app-store', 'connect-key', '--key-file', await files.write('asc.p8', P8), '--issuer-id', ISSUER, '--key-id', 'ASCKEY'],
                body: { issuer_id: ISSUER, key_id: 'ASCKEY', private_key: P8 },
                id: 'app-store connect-key',
                method: 'PUT',
                path: `${BASE}/app-store/app-store-connect-key/`,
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

                fetchStub = serve([{ body: status() }, { body: status() }]);

                const result = await piped(['stores', ...args, '--app', APP, '--yes'], row.stdin);

                const sentWrites = writes(fetchStub);

                expect(result.error, 'error').to.equal(undefined);
                expect(sentWrites.map(({ method, path }) => `${method} ${path}`)).to.deep.equal([`${row.method} ${row.path}`]);
                expect(JSON.parse(String(sentWrites[0]?.body)), 'body').to.deep.equal(row.body);
                expect(`${result.stdout}${result.stderr}`, 'output').not.to.contain('fake-p8-key').and.not.to.contain(SHARED_SECRET);
            });
        }
    });

    // hard-limit (secret): a key given as a flag value is refused with exit 2 before any request; no output holds it
    describe('refuseSecretValues and readSecret: a key on the command line', () => {
        const VALUE = 'f00dfeedSECRETVALUE';

        type Row = { args: string[]; id: string };

        const rows: Row[] = [
            { args: ['app-store', 'set', `--shared-secret=${VALUE}`], id: 'the value flag of the shared secret' },
            { args: ['app-store', 'set', `--shared-secret=${VALUE}`, '--json'], id: 'the same with --json' },
            {
                args: ['app-store', 'connect-key', '--key-file', `${VALUE}\n`, '--issuer-id', ISSUER, '--key-id', 'K'],
                id: 'a key with a newline in place of the path',
            },
            { args: ['play-store', 'set', '--service-account-key-file', `{"private_key": "${VALUE}"}`], id: 'a JSON key in place of the path' },
            { args: ['app-store', 'set', `--app-store-connect-key=${VALUE}`], id: 'the App Store Connect key on app-store set' },
            { args: ['app-store', 'set', `--secret=${VALUE}`], id: 'a hidden key-like name' },
            { args: ['app-store', 'set', `--no-such-flag=${VALUE}`], id: 'an unknown flag with a value' },
            { args: ['app-store', 'set', `--no-such-flag=${VALUE}`, '--json'], id: 'an unknown flag with a value, with --json' },
            { args: ['app-store', 'set', `-----${VALUE}`], id: 'a key that starts with dashes, as a PEM line does' },
            { args: ['app-store', 'set', `-p${VALUE}`], id: 'a value glued to an unknown short flag, as in -pPASSWORD' },
            {
                args: ['app-store', 'connect-key', '--key-file', 'x', '--issuer-id', ISSUER, '--key-id', 'K', VALUE],
                id: 'a stray argument',
            },
            { args: ['play-store', 'topic', '--topic', 'projects/p/topics/t', VALUE], id: 'a stray argument of play-store topic' },
            { args: ['app-store', 'set', '--apple-app-id', ''], id: 'an empty Apple App ID, before the status read' },
            { args: ['play-store', 'set', '--service-account-key-file', 'x', '--service-account-key', VALUE], id: 'the value flag of the Google key' },
            { args: ['app-store', 'set', '--shared-secret-file', `/no/such/dir/${VALUE}`], id: 'a path with no file' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                process.exitCode = undefined;
                fetchStub = serve([{ body: status() }]);

                const result = await runCli(['stores', ...row.args, '--app', APP, '--yes']);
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
            {
                args: ['app-store', 'connect-key', VALUE, '--app', APP, '--key-file', 'x', '--issuer-id', ISSUER, '--key-id', 'K'],
                id: 'a key-like word before the flags of app-store connect-key',
                names: '`adapty stores app-store connect-key` takes no argument',
            },
            {
                args: ['app-store', 'connect-key', `-----${VALUE}`, '--app', APP],
                id: 'a word that starts with dashes, as a PEM line does, before the flags of app-store connect-key',
            },
            { args: ['status', VALUE, '--app', APP], id: 'a word before the flags of status', names: '`adapty stores status` takes no argument' },
            { args: ['status', VALUE, '--app', APP, '--json'], id: 'the same with --json' },
            { args: ['status', '--app', APP, VALUE], id: 'a word after the flags of status' },
            { args: ['status', '--app', APP, VALUE, '--json'], id: 'a word after the flags of status, with --json' },
            { args: ['notification-urls', '--app', APP, VALUE], id: 'a word after the flags of notification-urls' },
            { args: ['app-store', 'check', '--app', APP, VALUE], id: 'a word after the flags of app-store check' },
            { args: ['play-store', 'test-result', '--app', APP, '--requested-at', '2026-12-01T10:00:00Z', VALUE], id: 'a word after the flags of play-store test-result' },
            { args: ['play-store', VALUE, '--app', APP], id: 'a word in place of a play-store command', names: 'No command of `adapty stores play-store` matches' },
            { args: [VALUE, 'status', '--app', APP], id: 'a word in place of a stores command', names: 'No command of `adapty stores` matches' },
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

                fetchStub = serve([{ body: status() }, { body: status() }]);

                const result = await runRow(row, args);

                expect(result.error?.oclif?.exit, 'exit').to.equal(row.exit);
                expect(writes(fetchStub).length, 'writes').to.equal(row.writes);
                expect(`${result.error?.message ?? ''}${result.stderr}`, 'effect').to.contain('Write the App Store settings');
            });
        }
    });

    // external: a write over a stored key needs a separate yes that names the stored key (exit 6 with no terminal)
    describe('confirmStoreWrite over a stored key', () => {
        type Row = {
            args: () => Promise<string[]>;
            exit?: number;
            id: string;
            names: string;
            /** The questions asked; the second one names the stored key. */
            prompts?: number;
            replace?: boolean;
            stored: Parameters<typeof status>[0];
            typed?: string;
        };

        const ascKey = async (...extra: string[]) =>
            ['app-store', 'connect-key', '--key-file', await files.write('asc.p8', P8), '--issuer-id', ISSUER, '--key-id', 'NEWKEY', ...extra];

        const rows: Row[] = [
            { args: () => ascKey('--yes'), exit: exitCode.confirmRequired, id: '(a) no terminal, --yes only', names: 'key id OLDKEY', stored: { asc: 'OLDKEY' } },
            { args: () => ascKey('--replace', '--yes'), id: '(b) no terminal, --replace --yes', names: '', replace: true, stored: { asc: 'OLDKEY' } },
            { args: () => ascKey(), id: '(c) terminal, "y" twice', names: 'key id OLDKEY', prompts: 2, replace: true, stored: { asc: 'OLDKEY' }, typed: 'y\ny' },
            { args: () => ascKey('--yes'), exit: 1, id: '(d) terminal, --yes, "n"', names: 'key id OLDKEY', prompts: 1, stored: { asc: 'OLDKEY' }, typed: 'n' },
            {
                args: async () => ['app-store', 'set', '--shared-secret-file', await files.write('s.txt', SHARED_SECRET), '--yes'],
                exit: exitCode.confirmRequired,
                id: '(e) a stored shared secret',
                names: 'a shared secret is stored; it has no key id',
                stored: { secret: true },
            },
            {
                args: async () => ['play-store', 'set', '--service-account-key-file', await files.write('k.json', GOOGLE), '--yes'],
                exit: exitCode.confirmRequired,
                id: '(f) a stored Google key',
                names: 'private_key_id GOLD',
                stored: { google: 'GOLD' },
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const args = ['stores', ...(await row.args()), '--app', APP];
                const answers: Answer[] = [{ body: status(row.stored) }, { body: status(row.stored) }];

                fetchStub = serve(answers);

                const result = row.typed === undefined ? await runCli(args) : await atTerminal(args, row.typed);
                const sentWrites = writes(fetchStub);

                expect(result.error?.oclif?.exit, 'exit').to.equal(row.exit);
                expect(sentWrites.length, 'writes').to.equal(row.replace === true ? 1 : 0);
                expect(`${result.error?.message ?? ''}${result.stderr}`, 'names the stored key').to.contain(row.names);
                expect(result.stderr.split('Apply? [y/N]').length - 1, 'questions').to.equal(row.prompts ?? 0);

                if (row.replace === true) {
                    expect((JSON.parse(String(sentWrites[0]?.body)) as { replace?: boolean }).replace, 'replace').to.equal(true);
                }
            });
        }
    });

    // external: play-store topic asks first and sends the topic
    it('play-store topic sends the topic after a yes', async () => {
        const topic = 'projects/p/topics/t';

        fetchStub = serve([{ body: { status: status(), topic } }]);

        const refused = await runCli(['stores', 'play-store', 'topic', '--app', APP, '--topic', topic]);
        const done = await runCli(['stores', 'play-store', 'topic', '--app', APP, '--topic', topic, '--yes']);

        expect(refused.error?.oclif?.exit, 'exit without --yes').to.equal(exitCode.confirmRequired);
        expect(done.error, 'error').to.equal(undefined);

        expect(writes(fetchStub).map(request => `${request.method} ${request.path} ${String(request.body)}`))
            .to.deep.equal([`PUT ${BASE}/play-store/topic/ {"topic":"${topic}"}`]);
    });

    // external: the topic line of `status` says whether the topic was read from Google now or is the fallback
    describe('status shows where the Play Console topic comes from', () => {
        const topic = 'projects/p/topics/adapty-t';

        const rows: { id: string; shows: string; source: null | string; topic: null | string }[] = [
            { id: 'push_subscription', shows: `${topic} (read from the push subscription)`, source: 'push_subscription', topic },
            { id: 'adapty_created', shows: `${topic} (fallback: the topic that Adapty created`, source: 'adapty_created', topic },
            { id: 'no topic', shows: 'Topic for Play Console: none', source: null, topic: null },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const answer = status({ google: 'g1' });

                answer.play_store.notifications.topic = row.topic;
                answer.play_store.notifications.topic_source = row.source;
                fetchStub = serve([{ body: answer }]);

                const { error, stdout } = await runCli(['stores', 'status', '--app', APP]);

                expect(error, 'error').to.equal(undefined);
                expect(stdout).to.contain(row.shows);
            });
        }
    });

    // external: storesCall: a server without the store routes answers 404 with no code; the CLI says that it does
    // not support them yet
    describe('storesCall: a server without the store routes', () => {
        const rows: { answer: Answer; id: string; text: string }[] = [
            { answer: { body: '<html>Not Found</html>', status: 404 }, id: 'a 404 with no code', text: 'does not support the stores commands yet' },
            { answer: { body: { error_code: 'app_not_found', errors: { app: ['No app.'] } }, status: 404 }, id: 'a 404 with a code', text: 'app: No app.' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                fetchStub = serve([row.answer]);

                const { error } = await runCli(['stores', 'status', '--app', APP]);

                expect(error?.oclif?.exit, 'exit').to.equal(exitCode.api);
                expect(error?.message).to.contain(row.text);
            });
        }
    });
});
