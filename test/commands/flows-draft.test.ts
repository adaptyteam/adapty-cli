import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { restoreFetch } from '../helpers/mock-fetch.js';
import { APP, runCli, sent, serve, tempFolder, useStreams, writes } from '../helpers/retention-messaging.js';

import type { Answer, Sent } from '../helpers/retention-messaging.js';
import type * as sinon from 'sinon';

/** The draft and layout commands of `flows`: the table, the write of the whole draft, the question and the refusals. */

const FLOW = '0b0c7e9e-3c06-4f7a-9d7e-2f2f6d3c1b11';
const VERSION = 'a1a1a1a1-0000-4000-8000-000000000001';
const PHONE = 'c3c3c3c3-0000-4000-8000-000000000001';
const TABLET = 'c3c3c3c3-0000-4000-8000-000000000002';
const UNKNOWN = 'c3c3c3c3-0000-4000-8000-000000000009';
const PATH = `/apps/${APP}/flows/${FLOW}/draft/`;
const TOKEN = 1_794_219_300_000;

const screens = { _meta: { screens: {} }, screens: [{ id: 'scr_1' }, { id: 'scr_2' }] };

const phone = {
    breakpoint: { device: 'phone', minWidth: null, name: 'Phone', platform: 'universal', size: null },
    config: screens,
    flow_version_layout_id: PHONE,
    is_default: true,
    updated_at: TOKEN - 5,
};

const tablet = {
    breakpoint: { device: 'tablet', minWidth: null, name: 'Tablet', orientation: 'landscape', platform: 'ios', size: 'large' },
    config: screens,
    flow_version_layout_id: TABLET,
    is_default: false,
    updated_at: TOKEN,
};

const draft = (layouts: unknown[] = [phone, tablet]) => ({
    flow_version_id: VERSION,
    layouts,
    remote_configs: [{ data: '{"a":1}', locale: 'en' }],
    shared_config: { components: null, defaultLocale: 'en', schemaVersion: '1.4' },
    state: 'draft',
    updated_at: TOKEN,
    version: 3,
});

/** A layout as a write sends it back: the read without its `updated_at`. */
const written = ({ updated_at: _token, ...layout }: Record<string, unknown>) => layout;

const READ: Answer = { body: draft() };

const SAVED: Answer = {
    body: { ...draft(), layout_id_map: { [PHONE]: PHONE, [TABLET]: TABLET }, updated_at: TOKEN + 1 },
};

const refusal = (status: number, code: string, field: string, message: string): Answer =>
    ({ body: { error_code: code, errors: { [field]: [message] }, status_code: status }, status });

const MISSING = refusal(400, 'flow_draft_layouts_missing', 'layouts', `The write does not name these layouts of the draft: Layout "Tablet" (${TABLET}). Name each layout of the draft in layouts or in deleted_layout_ids.`);
const CONFLICT = refusal(409, 'flow_config_conflict', 'non_field_errors', 'This flow configuration was already updated.');
const WRONG_ID = refusal(400, 'flow_draft_layout_unknown', 'layouts.1', `Layout 1 "Tablet" (${UNKNOWN}): The draft has no layout with this id: use the layout ids of the draft read; if the layout was deleted after your read, read the draft again.`);

const bodyOf = (request: Sent | undefined): Record<string, unknown> =>
    JSON.parse(String(request?.body)) as Record<string, unknown>;

/** Under --json oclif prints the error as JSON and sets the process exit code instead of throwing. */
const runJson = async (args: string[]): Promise<{ error: Record<string, unknown>; exit: unknown }> => {
    process.exitCode = undefined;

    const { stdout } = await runCli([...args, '--json']);
    const exit = process.exitCode;

    process.exitCode = undefined;

    return { error: (JSON.parse(stdout) as { error: Record<string, unknown> }).error, exit };
};

describe('flows draft and flows layouts', () => {
    let fetchStub: sinon.SinonStub | undefined;
    let restoreStreams: () => void;
    let files: Awaited<ReturnType<typeof tempFolder>>;

    const draftFile = (content: unknown): Promise<string> => files.write('draft.json', JSON.stringify(content));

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

    describe('flows draft get', () => {
        it('prints one row for each layout with its metadata, the default mark on the default only, and its id', async () => {
            fetchStub = serve([READ]);

            const { stdout } = await runCli(['flows', 'draft', 'get', FLOW, '--app', APP]);
            const lines = stdout.split('\n');
            const header = lines.findIndex(line => line.startsWith('Name'));

            expect(sent(fetchStub).map(request => `${request.method} ${request.path}`)).to.deep.equal([`GET ${PATH}`]);
            expect(lines[header]).to.match(/^Name\s+Platform\s+Device\s+Min width\s+Size\s+Default\s+Layout ID$/);
            expect(lines[header + 1]?.split(/\s{2,}/)).to.deep.equal(['Phone', 'universal', 'phone', '—', '—', 'yes', PHONE]);
            expect(lines[header + 2]?.split(/\s{2,}/)).to.deep.equal(['Tablet', 'ios', 'tablet', '—', 'large', TABLET]);
            expect(stdout).to.contain(`updated_at ${TOKEN}`);
        });

        it('--json prints the read unchanged: the shared config, every layout with its config and metadata, the token', async () => {
            fetchStub = serve([READ]);

            const { stdout } = await runCli(['flows', 'draft', 'get', FLOW, '--app', APP, '--json']);

            expect(JSON.parse(stdout)).to.deep.equal(draft());
        });

        it('a breakpoint with no name shows — in the name cell, not a crash of the table', async () => {
            const { name: _name, ...noName } = tablet.breakpoint;

            fetchStub = serve([{ body: draft([phone, { ...tablet, breakpoint: noName }]) }]);

            const { error, stdout } = await runCli(['flows', 'draft', 'get', FLOW, '--app', APP]);
            const lines = stdout.split('\n');
            const header = lines.findIndex(line => line.startsWith('Name'));

            expect(error).to.equal(undefined);
            expect(lines[header + 2]?.split(/\s{2,}/)).to.deep.equal(['—', 'ios', 'tablet', '—', 'large', TABLET]);
        });

        it('a read that is not the whole draft is malformed_response, not an empty list', async () => {
            fetchStub = serve([{ body: { ...draft(), layouts: undefined } }]);

            const { error, exit } = await runJson(['flows', 'draft', 'get', FLOW, '--app', APP]);

            expect(exit).to.equal(exitCode.api);
            expect(error.code).to.equal('malformed_response');
            expect(error.message).to.contain('layouts');
        });
    });

    describe('flows draft update', () => {
        it('sends the file of draft get --json back as the whole draft: the token as expected_updated_at, no read-only keys, an unknown breakpoint key kept', async () => {
            fetchStub = serve([SAVED]);

            const file = await draftFile({ ...draft(), layout_id_map: { [PHONE]: PHONE } });

            await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', file, '--yes']);

            expect(sent(fetchStub).map(request => `${request.method} ${request.path}`)).to.deep.equal([`PUT ${PATH}`]);

            expect(bodyOf(writes(fetchStub)[0])).to.deep.equal({
                deleted_layout_ids: [],
                expected_updated_at: TOKEN,
                layouts: [written(phone), written(tablet)],
                remote_configs: draft().remote_configs,
                shared_config: draft().shared_config,
            });
        });

        it('keeps the deleted_layout_ids of the file', async () => {
            fetchStub = serve([SAVED]);

            const file = await draftFile({ ...draft([phone]), deleted_layout_ids: [TABLET] });

            await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', file, '--yes']);

            const body = bodyOf(writes(fetchStub)[0]);

            expect(body.deleted_layout_ids).to.deep.equal([TABLET]);
            expect(body.layouts).to.deep.equal([written(phone)]);
        });

        const questions = [
            { name: 'no terminal and no --yes: exit 6, nothing sent', puts: 0, run: { terminal: false }, exit: exitCode.confirmRequired },
            { name: '--yes: one write', puts: 1, run: { terminal: false, yes: true }, exit: undefined },
            { name: 'a yes at the terminal: one write', puts: 1, run: { terminal: true, typed: 'y' }, exit: undefined },
            { name: 'a no at the terminal: exit 1, nothing sent', puts: 0, run: { terminal: true, typed: 'n' }, exit: 1 },
        ];

        for (const row of questions) {
            it(`asks first: ${row.name}`, async () => {
                restoreStreams();
                restoreStreams = useStreams(row.run);
                fetchStub = serve([SAVED]);

                const file = await draftFile(draft());
                const { error } = await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', file, ...(row.run.yes ? ['--yes'] : [])]);

                expect(writes(fetchStub)).to.have.length(row.puts);
                expect(error?.oclif?.exit).to.equal(row.exit);
            });
        }

        it('the question names the remote configs of the file and says that one left out is deleted', async () => {
            fetchStub = serve([SAVED]);

            const { error } = await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', await draftFile({ ...draft(), remote_configs: [] })]);

            expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
            expect(error?.message).to.contain('0 remote config(s)').and.to.contain('A stored remote config that the file leaves out is deleted');
            expect(writes(fetchStub)).to.have.length(0);
        });

        it('a file with no updated_at is refused with exit 2 before any request', async () => {
            fetchStub = serve([SAVED]);

            const { updated_at: _token, ...noToken } = draft();
            const { error } = await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', await draftFile(noToken), '--yes']);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(error?.message).to.contain('updated_at');
            expect(sent(fetchStub)).to.deep.equal([]);
        });
    });

    describe('flows layouts list', () => {
        it('prints the layout table, and --json gives the layouts of the draft read', async () => {
            fetchStub = serve([READ]);

            const { stdout } = await runCli(['flows', 'layouts', 'list', FLOW, '--app', APP]);

            expect(stdout.split('\n')[0]).to.match(/^Name\s+Platform/);
            expect(stdout.split('\n')[1]).to.contain('Phone').and.to.contain(PHONE).and.to.contain('yes');
            expect(stdout.split('\n')[2]).to.contain('Tablet').and.to.contain(TABLET);

            const json = await runCli(['flows', 'layouts', 'list', FLOW, '--app', APP, '--json']);

            expect(JSON.parse(json.stdout)).to.deep.equal(draft().layouts);
        });
    });

    describe('flows layouts add', () => {
        it('--device tablet: one read and one write of every layout as read plus a Tablet copy of the default', async () => {
            const legacy = { ...phone, breakpoint: null };

            fetchStub = serve([{ body: draft([legacy]) }, SAVED]);

            await runCli(['flows', 'layouts', 'add', FLOW, '--app', APP, '--device', 'tablet']);

            expect(sent(fetchStub).map(request => request.method)).to.deep.equal(['GET', 'PUT']);

            expect(bodyOf(writes(fetchStub)[0])).to.deep.equal({
                deleted_layout_ids: [],
                expected_updated_at: TOKEN,
                layouts: [
                    { config: screens, flow_version_layout_id: PHONE, is_default: true },
                    { breakpoint: { device: 'tablet', name: 'Tablet', platform: 'universal' }, copy_of: PHONE, is_default: false },
                ],
                remote_configs: draft().remote_configs,
                shared_config: draft().shared_config,
            });
        });

        it('--copy-of, --platform, --name and --min-width go into the new layout', async () => {
            fetchStub = serve([READ, SAVED]);

            await runCli(['flows', 'layouts', 'add', FLOW, '--app', APP, '--device', 'custom', '--min-width', '900', '--platform', 'android', '--copy-of', TABLET]);

            const layouts = bodyOf(writes(fetchStub)[0]).layouts as unknown[];

            expect(layouts.at(-1)).to.deep.equal({
                breakpoint: { device: 'custom', minWidth: 900, name: 'Android Custom 900', platform: 'android' },
                copy_of: TABLET,
                is_default: false,
            });
        });

        const refused = [
            { args: ['--device', 'custom'], name: 'a custom layout with no --min-width', reads: 0 },
            { args: ['--device', 'tablet', '--min-width', '600'], name: '--min-width on a tablet', reads: 0 },
            { args: ['--device', 'custom', '--min-width', '600', '--size', 'large'], name: '--size on a custom layout', reads: 0 },
            { args: ['--device', 'tablet', '--name', '  '], name: 'a blank --name', reads: 0 },
            { args: ['--device', 'tablet', '--copy-of', UNKNOWN], name: 'a --copy-of that the draft does not have', reads: 1 },
        ];

        for (const row of refused) {
            it(`refuses ${row.name} with exit 2 and writes nothing`, async () => {
                fetchStub = serve([READ, SAVED]);

                const { error } = await runCli(['flows', 'layouts', 'add', FLOW, '--app', APP, ...row.args]);

                expect(error?.oclif?.exit).to.equal(exitCode.usage);
                expect(sent(fetchStub)).to.have.length(row.reads);
            });
        }
    });

    describe('flows layouts delete', () => {
        it('asks first: with no terminal and no --yes it exits 6 after the read and writes nothing', async () => {
            fetchStub = serve([READ, SAVED]);

            const { error } = await runCli(['flows', 'layouts', 'delete', FLOW, TABLET, '--app', APP]);

            expect(error?.oclif?.exit).to.equal(exitCode.confirmRequired);
            expect(error?.message).to.contain(`'Tablet' (${TABLET})`);
            expect(sent(fetchStub).map(request => request.method)).to.deep.equal(['GET']);
        });

        it('--yes: one write of every other layout as read, with the id in deleted_layout_ids', async () => {
            fetchStub = serve([READ, SAVED]);

            await runCli(['flows', 'layouts', 'delete', FLOW, TABLET, '--app', APP, '--yes']);

            expect(bodyOf(writes(fetchStub)[0])).to.deep.equal({
                deleted_layout_ids: [TABLET],
                expected_updated_at: TOKEN,
                layouts: [written(phone)],
                remote_configs: draft().remote_configs,
                shared_config: draft().shared_config,
            });
        });

        it('a layout that the draft does not have is refused with exit 2 and nothing is written', async () => {
            fetchStub = serve([READ, SAVED]);

            const { error } = await runCli(['flows', 'layouts', 'delete', FLOW, UNKNOWN, '--app', APP, '--yes']);

            expect(error?.oclif?.exit).to.equal(exitCode.usage);
            expect(error?.message).to.contain(UNKNOWN);
            expect(writes(fetchStub)).to.deep.equal([]);
        });
    });

    describe('refusals of the server', () => {
        const writesOf = [
            {
                again: [`Read the draft again with \`adapty flows draft get ${FLOW} --app ${APP} --json\``, 'Never put the new updated_at into your old file'],
                args: (file: string) => ['flows', 'draft', 'update', FLOW, '--app', APP, '--file', file, '--yes'],
                name: 'draft update',
                reads: 0,
                read: `adapty flows draft get ${FLOW} --app ${APP} --json`,
            },
            {
                again: ['Run this command again: it reads the draft again.'],
                args: () => ['flows', 'layouts', 'add', FLOW, '--app', APP, '--device', 'tablet'],
                name: 'layouts add',
                reads: 1,
                read: `adapty flows layouts list ${FLOW} --app ${APP}`,
            },
            {
                again: ['Run this command again: it reads the draft again and asks again.'],
                args: () => ['flows', 'layouts', 'delete', FLOW, TABLET, '--app', APP, '--yes'],
                name: 'layouts delete',
                reads: 1,
                read: `adapty flows layouts list ${FLOW} --app ${APP}`,
            },
        ];

        for (const command of writesOf) {
            it(`${command.name}: a 400 shows its code and the layout by name and id, exit 4`, async () => {
                fetchStub = serve([...Array.from({ length: command.reads }, () => READ), MISSING]);

                const { error } = await runCli(command.args(await draftFile(draft())));

                expect(error?.oclif?.exit).to.equal(exitCode.api);
                expect(error?.code).to.equal('flow_draft_layouts_missing');
                expect(error?.message).to.contain(`"Tablet" (${TABLET})`);
            });

            it(`${command.name}: a 409 says that nothing was written and gives the next step of this command, and the write is sent once`, async () => {
                fetchStub = serve([...Array.from({ length: command.reads }, () => READ), CONFLICT]);

                const { error, exit } = await runJson(command.args(await draftFile(draft())));

                expect(exit).to.equal(exitCode.api);
                expect(error.error_code).to.equal('flow_config_conflict');
                expect(error.hint).to.contain('nothing was written').and.not.to.contain('retry with the updated_at');

                for (const step of command.again) {
                    expect(error.hint).to.contain(step);
                }

                expect(writes(fetchStub)).to.have.length(1);
            });

            it(`${command.name}: a 400 flow_draft_layout_unknown says that the id is wrong and names the read of this flow and app`, async () => {
                fetchStub = serve([...Array.from({ length: command.reads }, () => READ), WRONG_ID]);

                const { error, exit } = await runJson(command.args(await draftFile(draft())));

                expect(exit).to.equal(exitCode.api);
                expect(error.error_code).to.equal('flow_draft_layout_unknown');
                expect(error.message).to.contain(`Layout 1 "Tablet" (${UNKNOWN})`);
                expect(error.hint).to.contain('The layout id is wrong').and.to.contain(`\`${command.read}\``).and.not.to.contain('changed');
                expect(writes(fetchStub)).to.have.length(1);
            });
        }

        it('draft update: the 409 hint is under the server text in the human error too', async () => {
            fetchStub = serve([CONFLICT]);

            const { error } = await runCli(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', await draftFile(draft()), '--yes']);

            expect(error?.message).to.contain('This flow configuration was already updated.\nSomebody changed the draft after your read');
            expect(error?.message).to.contain('Never put the new updated_at into your old file');
        });

        it('a lost answer of a write is not sent again and says to read the draft first', async () => {
            fetchStub = serve([{ body: {}, status: 503 }]);

            const { error, exit } = await runJson(['flows', 'draft', 'update', FLOW, '--app', APP, '--file', await draftFile(draft()), '--yes']);

            expect(exit).to.equal(exitCode.api);
            expect(error.hint).to.contain(`adapty flows draft get ${FLOW} --app ${APP} --json`);
            expect(writes(fetchStub)).to.have.length(1);
        });
    });
});
