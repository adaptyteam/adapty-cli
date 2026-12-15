import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { restoreFetch } from '../helpers/mock-fetch.js';
import { APP, BASE, defaultMessage, MESSAGE, runCli, sent, serve, useStreams } from '../helpers/retention-messaging.js';

import type { Answer } from '../helpers/retention-messaging.js';
import type * as sinon from 'sinon';

const ASK = 'Show this text to the user and wait for a clear yes before you re-run with --yes.';

const ACTIONS = [
    {
        args: ['retry', MESSAGE],
        effect: `Send again to Apple everything in retention message ${MESSAGE} that failed to send. The content stays the same. `
            + 'After Apple approves it, an active message shows it to subscribers.',
        path: 'retry',
        unchanged: 'The message now. If nothing had failed to send, nothing changed.',
    },
    {
        args: ['resubmit', MESSAGE],
        effect: `Send again to Apple everything that Apple rejected in retention message ${MESSAGE}, with no change. Apple can `
            + 'reject the same content again. After Apple approves it, an active message shows it to subscribers.',
        path: 'resubmit',
        unchanged: 'The message now. If Apple had rejected nothing, nothing changed.',
    },
    {
        args: ['discard-locale', MESSAGE, 'de-DE'],
        effect: `Discard the de-DE text edit of retention message ${MESSAGE}, also if it is in review. This cannot be undone. The `
            + 'live text comes back. If de-DE has no live version, the language is removed from the message. Image edits stay.',
        path: 'localizations/de-DE/discard',
        unchanged: 'The message now. If de-DE had no text edit, nothing changed.',
    },
    {
        args: ['discard-images', MESSAGE],
        effect: `Discard the edits of the header image and the bullet icons of retention message ${MESSAGE}, in all languages. This `
            + 'cannot be undone. The live images come back. Text edits stay and can go to Apple review again.',
        path: 'image/discard',
        unchanged: 'The message now. If no image had an edit or no language had a live version, nothing changed.',
    },
] as const;

const [RETRY, RESUBMIT, DISCARD_LOCALE] = ACTIONS;

const messages = (args: readonly string[]) => ['retention-messaging', 'messages', ...args, '--app', APP];

const refusal = (status: number, code: string, text: string): Answer => ({
    body: { error_code: code, errors: { non_field_errors: [text] }, status_code: status },
    status,
});

describe('retention-messaging: find and fix the messages that need action', () => {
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
    });

    /** Runs a command against the scripted server and gives its requests as `METHOD path`, with the raw ones. */
    const runAgainst = async (answers: readonly Answer[], args: readonly string[]) => {
        const stub = serve(answers);

        fetchStub = stub;

        const result = await runCli(args);
        const requests = sent(stub);

        return { ...result, lines: requests.map(({ method, path }) => `${method} ${path}`), requests };
    };

    /** The exit code and the error object of a command under --json: oclif prints it and sets `process.exitCode`. */
    const runJson = async (answers: readonly Answer[], args: readonly string[]) => {
        process.exitCode = undefined;

        const result = await runAgainst(answers, [...args, '--json']);
        const exit = process.exitCode;

        process.exitCode = undefined;

        return { ...result, exit, json: JSON.parse(result.stdout) as Record<string, unknown> };
    };

    // external: the server gets exactly the filters the user gave; a wrong pair or value is refused before any request
    describe('messages list --status and --active / --inactive', () => {
        type Row = { args: string[]; filters?: Record<string, string>; page?: string; refused?: string[] };

        const statuses = ['ready', 'awaiting_review', 'source_rejected', 'send_failed', 'needs_action'];

        const rows: Row[] = [
            ...statuses.map(status => ({ args: ['--status', status], filters: { 'filter[status]': status } })),
            { args: ['--active'], filters: { 'filter[enabled]': 'true' } },
            { args: ['--inactive'], filters: { 'filter[enabled]': 'false' } },
            { args: [], filters: {} },
            {
                args: ['--inactive', '--status', 'needs_action', '--search', 'Win', '--page', '2'],
                filters: { 'filter[enabled]': 'false', 'filter[search]': 'Win', 'filter[status]': 'needs_action' },
                page: '2',
            },
            { args: ['--active', '--inactive'], refused: ['--active', '--inactive'] },
            { args: ['--status', 'broken'], refused: statuses },
        ];

        for (const row of rows) {
            it(row.args.join(' ') || 'no filter', async () => {
                const pagination = { count: 0, page: 1, pages: 1 };
                const answer = { body: { data: [], meta: { exists: true, pagination } } };
                const list = messages(['list', '--mode', 'production', ...row.args]);
                const { error, lines, requests } = await runAgainst([answer], list);

                if (row.refused !== undefined) {
                    expect(error?.oclif?.exit, 'exit').to.equal(exitCode.usage);
                    expect(lines, 'requests').to.deep.equal([]);

                    for (const text of row.refused) {
                        expect(error?.message, text).to.contain(text);
                    }

                    return;
                }

                const query = [...requests[0]?.query ?? []];
                const filters = Object.fromEntries(query.filter(([key]) => key.startsWith('filter')));

                expect(error, 'error').to.equal(undefined);
                expect(lines).to.deep.equal([`GET ${BASE}/messages/`]);
                expect(filters, 'filters').to.deep.equal(row.filters);
                expect(Object.fromEntries(query)['page[number]'], 'page').to.equal(row.page ?? '1');
            });
        }
    });

    // external: nothing is sent without a yes, and a yes sends one request with no body to the route of that command
    describe('each action asks first', () => {
        type Row = {
            args: readonly string[];
            exit?: number;
            id: string;
            path?: string;
            shown?: string;
            typed?: string;
        };

        const rows: Row[] = [
            ...ACTIONS.map(({ args, effect }) => ({
                args,
                exit: exitCode.confirmRequired,
                id: `${args[0]}, no terminal, no --yes`,
                shown: `${effect}\n${ASK}\n\nRe-run with --yes to do it.`,
            })),
            ...ACTIONS.map(({ args, path }) => ({ args: [...args, '--yes'], id: `${args[0]} --yes`, path })),
            { args: RETRY.args, exit: 1, id: 'retry, a terminal, "n"', shown: `${RETRY.effect}\n${ASK}\nApply? [y/N]`, typed: 'n' },
            { args: RETRY.args, id: 'retry, a terminal, "y"', path: RETRY.path, shown: `${RETRY.effect}\n${ASK}\nApply? [y/N]`, typed: 'y' },
            {
                args: ['discard-locale', MESSAGE, 'xx-Unknown', '--yes'],
                id: 'a code that Adapty does not list',
                path: 'localizations/xx-Unknown/discard',
            },
            { args: ['discard-locale', MESSAGE, '--yes'], exit: exitCode.usage, id: 'discard-locale with no language', shown: 'locale' },
            {
                args: ['retry', 'not-a-uuid', '--yes'],
                exit: exitCode.usage,
                id: 'a message ID that is not a UUID',
                shown: 'Invalid message ID format.',
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const restore = row.typed === undefined
                    ? () => undefined
                    : useStreams({ terminal: true, typed: row.typed });

                try {
                    const answer = { body: { data: defaultMessage() } };
                    const { error, lines, requests, stderr } = await runAgainst([answer], messages(row.args));

                    expect(error?.oclif?.exit, 'exit').to.equal(row.exit);

                    expect(lines, 'requests')
                        .to.deep.equal(row.path === undefined ? [] : [`POST ${BASE}/messages/${MESSAGE}/${row.path}/`]);

                    expect(requests.map(({ body }) => body), 'body').to.deep.equal(requests.map(() => undefined));
                    expect(`${stderr}${error?.message ?? ''}`, 'shown').to.contain(row.shown ?? '');
                    expect(stderr.includes('Apply?'), 'question').to.equal(row.typed !== undefined);
                } finally {
                    restore();
                }
            });
        }

        it('--json with no --yes', async () => {
            const { exit, json, lines } = await runJson([], messages(DISCARD_LOCALE.args));

            expect(exit, 'exit').to.equal(exitCode.confirmRequired);
            expect(json.error).to.include({ code: 'confirm_required' });
            expect((json.error as { message: string }).message).to.contain(DISCARD_LOCALE.effect);
            expect(lines, 'requests').to.deep.equal([]);
        });
    });

    // external: the user reads the message as it is now with no claim of a change, or the refusal of the server
    describe('the answer of an action', () => {
        for (const { args, unchanged } of ACTIONS) {
            it(`${args[0]}: the message now`, async () => {
                const answer = { body: { data: defaultMessage({ status: 'ready' }) } };
                const { error, stdout } = await runAgainst([answer], messages([...args, '--yes']));

                expect(error, 'error').to.equal(undefined);
                expect(stdout.startsWith(`${unchanged}\n`), stdout).to.equal(true);
                expect(stdout).to.contain('Name: Winter').and.to.contain('Status: ready');
                expect(stdout).not.to.match(/retried|resubmitted|discarded/i);
            });
        }

        it('--json: the body of the server as it is', async () => {
            const body = { data: defaultMessage({ pending_changes: { in_review: 1, rejected: 0, send_failed: 0 } }) };
            const { json } = await runJson([{ body }], messages([...RESUBMIT.args, '--yes']));

            expect(json).to.deep.equal(body);
        });

        const refusals = [
            { args: RETRY.args, code: 'retention_message_not_found', status: 404, text: 'Retention message not found' },
            {
                args: ['discard-locale', MESSAGE, 'en-US'],
                code: 'retention_source_locale_discard_unavailable',
                status: 409,
                text: 'English (US) has no approved version to return to',
            },
        ];

        for (const { args, code, status, text } of refusals) {
            it(`${status} ${code}`, async () => {
                const { error, lines } = await runAgainst([refusal(status, code, text)], messages([...args, '--yes']));

                expect(error?.oclif?.exit, 'exit').to.equal(exitCode.api);
                expect(error?.message).to.contain(text).and.not.to.contain('The result is unknown');
                expect(lines.length, 'requests').to.equal(1);
            });
        }
    });

    // external: an action whose answer is lost is never sent again, and the user learns how to check the message
    describe('a lost answer to an action', () => {
        const advice = 'The result is unknown: the answer to the write was lost. Do not repeat the action. Read the message with '
            + `\`adapty retention-messaging messages get ${MESSAGE} --app ${APP}\``;

        const rows: { answer: Answer; args: readonly string[]; exit: number; id: string }[] = [
            ...ACTIONS.map(({ args }) => ({ answer: 'network' as const, args, exit: exitCode.network, id: `${args[0]}, network error` })),
            { answer: { body: {}, status: 503 }, args: RETRY.args, exit: exitCode.api, id: 'retry, 503' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { error, lines } = await runAgainst([row.answer], messages([...row.args, '--yes']));

                expect(lines.length, 'requests').to.equal(1);
                expect(error?.oclif?.exit, 'exit').to.equal(row.exit);
                expect(error?.message).to.contain(advice);
            });
        }

        it('--json has the advice in hint', async () => {
            const { exit, json, lines } = await runJson(['network'], messages([...RETRY.args, '--yes']));

            expect(lines.length, 'requests').to.equal(1);
            expect(exit, 'exit').to.equal(exitCode.network);
            expect((json.error as { hint: string }).hint).to.contain(advice);
        });
    });
});
