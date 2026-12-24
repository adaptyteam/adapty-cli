import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { APP, jsonBody, MESSAGE, refusal, runRetention } from '../helpers/retention-messaging.js';

const AUDIENCE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SEGMENT = '33333333-3333-4333-8333-333333333333';
const TEST = '44444444-4444-4444-8444-444444444444';
const VARIANT = '55555555-5555-4555-8555-555555555555';

const LIST = {
    audiences: [
        {
            ab_test: { ab_test_id: TEST, leader_p2bb: 87.5, leader_variant_id: VARIANT, name: 'Offer test', status: 'live', variants_count: 2 },
            audience_id: AUDIENCE,
            paused: false,
            segment_ids: [SEGMENT],
            serves: { message_id: MESSAGE, type: 'message' },
            title: 'Trials',
            warnings: ['last_known_fields'],
        },
        {
            ab_test: null,
            audience_id: OTHER,
            paused: true,
            segment_ids: [],
            serves: { message_id: MESSAGE, type: 'message' },
            title: 'All',
            warnings: ['never_reached', 'a_new_warning'],
        },
    ],
    enabled: true,
    messages: [{ live: true, message_id: MESSAGE, name: 'Winter', products: ['annual'], state: 'live', type: 'promo' }],
    products: [{ default_message_id: null, store_id: 'annual', title: 'Annual' }],
    version: 8,
};

const answer = { body: { data: LIST } };

const scope = ['--mode', 'production', '--list-version', '7'];

const CREATE = ['audiences', 'create', ...scope, '--title', 'Trials', '--message', MESSAGE];
const UPDATE = ['audiences', 'update', AUDIENCE, ...scope];
const DELETE = ['audiences', 'delete', AUDIENCE, ...scope];
const ORDER = ['audiences', 'order', ...scope, '--audience', OTHER, '--audience', AUDIENCE];

const written = { mode: 'production', version: 7 };
const created = { ...written, paused: false, serves: { message_id: MESSAGE, type: 'message' }, title: 'Trials' };

const WRITES = [
    { args: [...CREATE, '--everyone'], id: 'create' },
    { args: [...UPDATE, '--pause'], id: 'update' },
    { args: DELETE, id: 'delete' },
    { args: ORDER, id: 'order' },
];

describe('retention-messaging audiences', () => {
    // external: each write sends the version that the user gave and only the fields that the user named
    describe('what each write sends', () => {
        const rows: { args: string[]; body: unknown; id: string; line: string }[] = [
            { args: [...CREATE, '--everyone'], body: { ...created, segment_ids: [] }, id: 'create for everyone', line: 'POST /audiences/' },
            {
                args: [...CREATE, '--segment', SEGMENT, '--template', 'free_trial', '--template', 'new_users:7', '--paused'],
                body: {
                    ...created,
                    paused: true,
                    segment_ids: [SEGMENT],
                    templates: [{ template: 'free_trial' }, { days: 7, template: 'new_users' }],
                },
                id: 'create for some, paused',
                line: 'POST /audiences/',
            },
            { args: [...UPDATE, '--title', 'New'], body: { ...written, title: 'New' }, id: 'update of the title only', line: `PATCH /audiences/${AUDIENCE}/` },
            { args: [...UPDATE, '--everyone'], body: { ...written, segment_ids: [] }, id: 'update to everyone', line: `PATCH /audiences/${AUDIENCE}/` },
            {
                args: [...UPDATE, '--template', 'paying'],
                body: { ...written, segment_ids: [], templates: [{ template: 'paying' }] },
                id: 'update to a template',
                line: `PATCH /audiences/${AUDIENCE}/`,
            },
            { args: [...UPDATE, '--pause'], body: { ...written, paused: true }, id: 'pause', line: `PATCH /audiences/${AUDIENCE}/` },
            { args: [...UPDATE, '--resume'], body: { ...written, paused: false }, id: 'resume', line: `PATCH /audiences/${AUDIENCE}/` },
            {
                args: [...UPDATE, '--message', OTHER],
                body: { ...written, serves: { message_id: OTHER, type: 'message' } },
                id: 'another message',
                line: `PATCH /audiences/${AUDIENCE}/`,
            },
            { args: ORDER, body: { ...written, audience_ids: [OTHER, AUDIENCE] }, id: 'order', line: 'PUT /audiences/order/' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, requests } = await runRetention([...row.args, '--yes'], { answers: [answer] });

                expect(exit, 'exit').to.equal(undefined);
                expect(lines).to.deep.equal([row.line]);
                expect(jsonBody(requests[0])).to.deep.equal(row.body);
            });
        }

        it('delete: the mode and the version are in the query', async () => {
            const { lines, requests } = await runRetention([...DELETE, '--yes'], { answers: [answer] });

            expect(lines).to.deep.equal([`DELETE /audiences/${AUDIENCE}/`]);
            expect(Object.fromEntries(requests[0]?.query ?? [])).to.deep.equal({ mode: 'production', version: '7' });
        });
    });

    // external: an unclear input is refused before any request, and "everyone" is never a default
    describe('refused with nothing sent', () => {
        const noVersion = ['--mode', 'production'];

        const rows: { args: string[]; id: string; text: string }[] = [
            { args: CREATE, id: 'create with no Who', text: 'Say who the audience is for: --everyone, or at least one --segment or --template.' },
            { args: [...CREATE, '--everyone', '--segment', SEGMENT], id: 'everyone and a segment', text: '--segment' },
            { args: UPDATE, id: 'update with no change', text: 'nothing to change' },
            { args: [...UPDATE, '--pause', '--resume'], id: 'pause and resume', text: '--resume' },
            ...['trial', 'free_trial:3', 'new_users', 'new_users:', 'new_users:-1', 'new_users:7:8'].map(template => ({
                args: [...UPDATE, '--template', template],
                id: `template ${template}`,
                text: 'new_users:DAYS',
            })),
            { args: ['audiences', 'update', AUDIENCE, ...noVersion, '--pause'], id: 'update with no list version', text: 'list-version' },
            { args: ['audiences', 'delete', AUDIENCE, ...noVersion], id: 'delete with no list version', text: 'list-version' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, message } = await runRetention([...row.args, '--yes']);

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(message).to.contain(row.text);
                expect(lines, 'requests').to.deep.equal([]);
            });
        }
    });

    // external: with nobody to answer, nothing is sent, and the question says who sees what after the change
    describe('each write asks first', () => {
        const rows: { args: string[]; id: string; not?: string; texts: string[] }[] = [
            {
                args: [...CREATE, '--everyone'],
                id: 'create for everyone',
                texts: [`Create audience "Trials" in production: every subscriber can see message ${MESSAGE}.`, 'to the bottom of the audience list', 'version 7'],
            },
            {
                args: [...CREATE, '--segment', SEGMENT, '--template', 'new_users:7', '--paused'],
                id: 'create for some, paused',
                not: 'every subscriber',
                texts: [
                    `any one of: segment ${SEGMENT}, template new_users (new in the last 7 days)`,
                    'to the top of the audience list: once you resume it, these subscribers get it',
                    'becomes a segment',
                    'starts paused',
                ],
            },
            {
                args: [...UPDATE, '--everyone', '--title', 'New'],
                id: 'update to everyone',
                texts: [`Change audience ${AUDIENCE} in production.`, 'New title: "New".', 'in place of all that it has now: every subscriber.'],
            },
            {
                args: [...UPDATE, '--message', MESSAGE],
                id: 'another message',
                texts: [`in place of the one that it serves now: ${MESSAGE}.`, 'A Draft A/B test of the audience keeps the old message as its first variant'],
            },
            { args: [...UPDATE, '--pause'], id: 'pause', not: 'New Who', texts: ['Pause: it answers nobody'] },
            { args: [...UPDATE, '--resume'], id: 'resume', not: 'Pause:', texts: ['Resume: it answers its subscribers again.'] },
            { args: DELETE, id: 'delete', texts: [`Delete audience ${AUDIENCE} in production.`, 'Draft A/B test', 'cannot be undone'] },
            { args: ORDER, id: 'order', texts: [`1. ${OTHER}\n2. ${AUDIENCE}`] },
            {
                args: ['audiences', 'delete', AUDIENCE, '--mode', 'sandbox', '--list-version', '0'],
                id: 'delete in sandbox',
                texts: [`Delete audience ${AUDIENCE} in sandbox.`],
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, message } = await runRetention(row.args);

                expect(exit, 'exit').to.equal(exitCode.confirmRequired);
                expect(lines, 'requests').to.deep.equal([]);
                expect(message).to.contain('Show this text to the user').and.to.contain('Re-run with --yes');

                for (const text of row.texts) {
                    expect(message).to.contain(text);
                }

                if (row.not !== undefined) {
                    expect(message).not.to.contain(row.not);
                }
            });
        }

        it('a person at a terminal: "n" sends nothing, "y" sends it', async () => {
            const no = await runRetention(DELETE, { answers: [answer], typed: 'n' });
            const yes = await runRetention(DELETE, { answers: [answer], typed: 'y' });

            expect([no.exit, no.lines]).to.deep.equal([1, []]);
            expect([yes.exit, yes.lines]).to.deep.equal([undefined, [`DELETE /audiences/${AUDIENCE}/`]]);
        });
    });

    // external: an old version writes nothing, and the CLI never reads the list by itself to try again
    describe('a stale list version', () => {
        const conflict = refusal(409, 'audience_list_version_conflict', 'The audiences changed since they were read: reload them');
        const advice = 'Read it again with `adapty retention-messaging audiences list --app <app> --mode <mode>`';

        for (const { args, id } of WRITES) {
            it(id, async () => {
                const { exit, lines, message } = await runRetention([...args, '--yes'], { answers: [conflict] });

                expect(exit, 'exit').to.equal(exitCode.api);
                expect(lines.length, 'requests').to.equal(1);
                expect(message).to.contain('reload them').and.to.contain(advice);
            });
        }

        it('--json has the code and the hint', async () => {
            const { exit, stdout } = await runRetention([...DELETE, '--yes', '--json'], { answers: [conflict] });
            const { error } = JSON.parse(stdout) as { error: { error_code: string; hint: string } };

            expect(exit, 'exit').to.equal(exitCode.api);
            expect(error.error_code).to.equal('audience_list_version_conflict');
            expect(error.hint).to.contain(advice);
        });
    });

    // external: a write whose answer is lost is sent once and names the read
    describe('a lost answer', () => {
        for (const { args, id } of WRITES) {
            for (const [failure, exitOf] of [['network', exitCode.network], [{ body: {}, status: 503 }, exitCode.api]] as const) {
                it(`${id}, ${failure === 'network' ? 'network error' : '503'}`, async () => {
                    const { exit, lines, message } = await runRetention([...args, '--yes'], { answers: [failure] });

                    expect(exit, 'exit').to.equal(exitOf);
                    expect(lines.length, 'requests').to.equal(1);

                    expect(message).to.contain('The result is unknown').and.to.contain('Do not repeat the write')
                        .and.to.contain(`audiences list --app ${APP} --mode production\``);
                });
            }
        }
    });

    describe('what the user reads', () => {
        it('list: the order, the version, and each audience with its Who, message, pause, warnings and test', async () => {
            const { lines, requests, stdout } = await runRetention(['audiences', 'list', '--mode', 'production'], { answers: [answer] });

            expect(lines).to.deep.equal(['GET /audiences/']);
            expect(requests[0]?.query.get('mode')).to.equal('production');

            expect(stdout.trim()).to.equal([
                'List version: 8 (give it as --list-version in the next write)',
                'Audiences, top first:',
                `1. Trials (${AUDIENCE})`,
                `   Who: any one of the segments ${SEGMENT}`,
                `   Message: Winter (${MESSAGE}), promo, live`,
                '   Paused: no',
                '   Warning: last_known_fields (its segments use fields with the last value that the app sent, which can be old)',
                `   A/B test: Offer test (${TEST}), live, 2 variants, leader ${VARIANT} (P2BB 87.5%)`,
                `2. All (${OTHER})`,
                '   Who: everyone',
                `   Message: Winter (${MESSAGE}), promo, live`,
                '   Paused: yes',
                '   Warning: never_reached (the audiences for everyone above it take all its products)',
                '   Warning: a_new_warning',
                'Default message of each product, when no audience answers:',
                '  - Annual (annual): none',
            ].join('\n'));
        });

        it('list: an app with audiences off', async () => {
            const off = { data: { audiences: [], enabled: false, messages: [], products: [], version: 0 } };
            const { stdout } = await runRetention(['audiences', 'list', '--mode', 'sandbox'], { answers: [{ body: off }] });

            expect(stdout).to.contain('Audiences are off for this app').and.not.to.contain('List version');
        });

        it('a write names what it did and the new list version', async () => {
            const body = { audience_id: AUDIENCE, data: LIST };
            const { stdout } = await runRetention([...CREATE, '--everyone', '--yes'], { answers: [{ body, status: 201 }] });

            expect(stdout).to.contain(`Audience created: ${AUDIENCE}\nList version: 8`);
        });

        it('--json passes the answer through', async () => {
            const body = { audience_id: AUDIENCE, data: { ...LIST, a_new_field: 1 } };
            const { stdout } = await runRetention([...CREATE, '--everyone', '--yes', '--json'], { answers: [{ body, status: 201 }] });

            expect(JSON.parse(stdout)).to.deep.equal(body);
        });
    });
});
