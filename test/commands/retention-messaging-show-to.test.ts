import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { opaquePng } from '../helpers/png.js';
import {
    APP,
    defaultBody,
    defaultMessage,
    formData,
    MESSAGE,
    promoMessage,
    refusal,
    runRetention,
    tempFolder,
} from '../helpers/retention-messaging.js';

const SEGMENT = '33333333-3333-4333-8333-333333333333';
const AUDIENCE = '11111111-1111-4111-8111-111111111111';
const TEST = '44444444-4444-4444-8444-444444444444';

const fileOf = (type: string, extra: Record<string, unknown> = {}) =>
    ({ body: 'Body', name: 'Winter', title: 'Title', type, ...extra });

describe('retention-messaging messages: realtime texts and Show to', () => {
    let files: Awaited<ReturnType<typeof tempFolder>>;

    beforeEach(async () => {
        files = await tempFolder();
    });

    afterEach(() => files.remove());

    const create = async (
        file: Record<string, unknown>,
        args: readonly string[],
        options?: Parameters<typeof runRetention>[1],
    ) => {
        const path = await files.write('m.json', JSON.stringify(file));

        return runRetention(['messages', 'create', '--mode', 'production', '--file', path, ...args], options);
    };

    const created = { body: { data: promoMessage() }, status: 201 };

    // external: show_to is sent only when the user says it, so an app with audiences off works as before
    describe('what the create sends as show_to', () => {
        const rows: { args: string[]; showTo?: unknown }[] = [
            { args: [] },
            { args: ['--show-to', 'nobody'], showTo: { type: 'nobody' } },
            { args: ['--show-to', 'everyone', '--list-version', '0'], showTo: { type: 'everyone', version: 0 } },
            {
                args: ['--show-to', 'some', '--segment', SEGMENT, '--template', 'new_users:7', '--template', 'paying', '--list-version', '7'],
                showTo: { segment_ids: [SEGMENT], templates: [{ days: 7, template: 'new_users' }, { template: 'paying' }], type: 'some', version: 7 },
            },
        ];

        for (const { args, showTo } of rows) {
            it(args.slice(0, 2).join(' ') || 'no --show-to', async () => {
                const { exit, lines, requests } = await create(fileOf('promo'), [...args, '--yes'], { answers: [created] });

                expect(exit, 'exit').to.equal(undefined);
                expect(lines).to.deep.equal(['POST /messages/']);

                expect(formData(requests[0])).to.deep.equal({
                    ...fileOf('promo'), bullet_points: [], ...(showTo === undefined ? {} : { show_to: showTo }),
                });
            });
        }
    });

    // external: the question names who will see the message, also when the user did not say it
    describe('the question names who sees the message', () => {
        const rows: { args: string[]; id: string; not?: string; text: string; type: string }[] = [
            {
                args: [],
                id: 'no --show-to',
                text: 'No --show-to is given: in an app with audiences on, every subscriber of its products can see it, through a new audience '
                    + 'for everyone at the bottom of the audience list (a subscriber gets it when no audience above answers). In an app with '
                    + 'audiences off, every subscriber of its products can see it.',
                type: 'promo',
            },
            { args: [], id: 'no --show-to, a realtime text', not: 'audiences off', text: 'every subscriber of its products can see it', type: 'realtime' },
            { args: ['--show-to', 'everyone', '--list-version', '7'], id: 'everyone', text: 'Show to everyone: every subscriber', type: 'realtime' },
            {
                args: ['--show-to', 'some', '--template', 'free_trial', '--list-version', '7'],
                id: 'some',
                not: 'every subscriber',
                text: 'only the subscribers in template free_trial (in a free trial) can see it',
                type: 'promo',
            },
            { args: ['--show-to', 'nobody'], id: 'nobody', not: 'every subscriber', text: 'nobody sees it until an audience serves it', type: 'promo' },
            { args: [], id: 'a default message', not: '--show-to', text: 'It is a default message', type: 'default' },
        ];

        for (const { args, id, not, text, type } of rows) {
            it(id, async () => {
                const { exit, lines, message } = await create(fileOf(type), args);

                expect(exit, 'exit').to.equal(exitCode.confirmRequired);
                expect(lines, 'requests').to.deep.equal([]);
                expect(message).to.contain(text);

                if (not !== undefined) {
                    expect(message).not.to.contain(not);
                }
            });
        }
    });

    describe('refused with nothing sent', () => {
        const version = ['--list-version', '7'];

        const rows: { args: string[]; file?: Record<string, unknown>; id: string; text: string }[] = [
            { args: ['--show-to', 'everyone'], id: 'everyone with no list version', text: 'give --list-version' },
            { args: ['--show-to', 'some', ...version], id: 'some with nobody named', text: '--show-to some needs at least one --segment or --template' },
            { args: ['--show-to', 'everyone', '--segment', SEGMENT, ...version], id: 'everyone with a segment', text: 'go only with --show-to some' },
            { args: ['--segment', SEGMENT], id: 'a segment with no --show-to', text: '--show-to' },
            { args: ['--show-to', 'everyone', ...version], file: fileOf('default'), id: 'a default message for everyone', text: 'a default message has no audience' },
            { args: [], file: fileOf('promo', { show_to: { type: 'nobody' } }), id: 'show_to in the file', text: 'show_to is not allowed in the file: give --show-to' },
        ];

        for (const { args, file, id, text } of rows) {
            it(id, async () => {
                const { exit, lines, message } = await create(file ?? fileOf('promo'), [...args, '--yes']);

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(message.replaceAll(/\s+/g, ' ')).to.contain(text);
                expect(lines, 'requests').to.deep.equal([]);
            });
        }
    });

    it('a stale list version: nothing is sent again, and the user reads the list again', async () => {
        const conflict = refusal(409, 'audience_list_version_conflict', 'The audiences changed since they were read: reload them');
        const args = ['--show-to', 'everyone', '--list-version', '3', '--yes'];
        const { exit, lines, message } = await create(fileOf('promo'), args, { answers: [conflict] });

        expect(exit, 'exit').to.equal(exitCode.api);
        expect(lines).to.deep.equal(['POST /messages/']);
        expect(message).to.contain('adapty retention-messaging audiences list');
    });

    // external: a realtime text takes an image and icons as a default does, and keeps them after an edit of the title
    describe('a realtime text with an image and bullet points', () => {
        it('create sends the image and the icons', async () => {
            await files.write('icon.png', opaquePng(1024, 1024));

            const image = await files.write('header.png', opaquePng(3840, 200));
            const file = fileOf('realtime', { bullet_points: [{ image_path: 'icon.png', text: 'One' }] });
            const { exit, requests } = await create(file, ['--image', image, '--yes'], { answers: [created] });
            const form = requests[0]?.body as FormData;

            expect(exit, 'exit').to.equal(undefined);
            expect(formData(requests[0])).to.deep.equal(fileOf('realtime', { bullet_points: [{ image_index: 0, text: 'One' }] }));
            expect([form.getAll('image').length, form.getAll('bullet_images').length]).to.deep.equal([1, 1]);
        });

        it('update of the title sends the rest back', async () => {
            const read = { body: { data: defaultMessage({ type: 'realtime' }) } };
            const { exit, requests } = await runRetention(['messages', 'update', MESSAGE, '--title', 'New', '--yes'], { answers: [read] });

            expect(exit, 'exit').to.equal(undefined);
            expect(formData(requests[1])).to.deep.equal(defaultBody({ title: 'New' }));
        });
    });

    // external: a person reads which audiences and tests use a message before a change of it
    describe('list and get name the audiences and the A/B tests', () => {
        const use = {
            ab_tests: [{ ab_test_id: TEST, name: 'Offer test', status: 'live' }],
            audiences: [{ audience_id: AUDIENCE, title: 'Trials' }],
        };

        const list = { data: [{ message_id: MESSAGE, name: 'Winter', type: 'realtime', ...use }], meta: { exists: true, pagination: { count: 1, page: 1, pages: 1 } } };

        const rows = [
            { args: ['messages', 'list', '--mode', 'production', '--type', 'realtime'], body: list, filter: 'realtime' },
            { args: ['messages', 'get', MESSAGE], body: { data: defaultMessage(use) }, filter: null },
        ];

        for (const { args, body, filter } of rows) {
            it(args.slice(0, 2).join(' '), async () => {
                const { requests, stdout } = await runRetention(args, { answers: [{ body }] });

                expect(requests[0]?.query.get('filter[type]')).to.equal(filter);
                expect(stdout).to.contain(`Audiences:\n  - Audience ID: ${AUDIENCE}\n    Title: Trials`);
                expect(stdout).to.match(new RegExp(`Ab Test ID: ${TEST}\\n    Name: Offer test\\n    Status: live`));
            });
        }
    });

    it('activate says who will see a promo message or a realtime text that no audience serves', async () => {
        const { exit, message } = await runRetention(['messages', 'set-status', MESSAGE, '--action', 'activate']);

        expect(exit, 'exit').to.equal(exitCode.confirmRequired);

        expect(message).to.contain('the activation of an inactive promo message makes an audience for everyone at the bottom')
            .and.to.contain('a realtime text shows to nobody until an audience serves it');
    });

    // external: a status change whose answer is lost is sent once and names the read
    for (const [failure, exitOf] of [['network', exitCode.network], [{ body: {}, status: 503 }, exitCode.api]] as const) {
        it(`set-status, a lost answer: ${failure === 'network' ? 'network error' : '503'}`, async () => {
            const { exit, lines, message } = await runRetention(
                ['messages', 'set-status', MESSAGE, '--action', 'deactivate', '--yes'],
                { answers: [failure] },
            );

            expect(exit, 'exit').to.equal(exitOf);
            expect(lines.length, 'requests').to.equal(1);

            expect(message).to.contain('The result is unknown').and.to.contain('Do not repeat the action')
                .and.to.contain(`retention-messaging messages get ${MESSAGE} --app ${APP}`);
        });
    }

    it('products suggest takes the realtime type', async () => {
        const { exit, requests } = await runRetention(['products', 'suggest', '--mode', 'sandbox', '--type', 'realtime'], { answers: [{ body: { data: [] } }] });

        expect(exit, 'exit').to.equal(undefined);
        expect(requests[0]?.query.get('type')).to.equal('realtime');
    });
});
