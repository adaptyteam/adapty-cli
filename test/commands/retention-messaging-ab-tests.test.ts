import { expect } from 'chai';

import { exitCode } from '../../src/cli/errors.js';
import { APP, jsonBody, MESSAGE, refusal, runRetention } from '../helpers/retention-messaging.js';

const TEST = '44444444-4444-4444-8444-444444444444';
const AUDIENCE = '11111111-1111-4111-8111-111111111111';
const FIRST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECOND = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const WITHOUT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PROMO = '77777777-7777-4777-8777-777777777777';

const testOf = (overrides: Record<string, unknown> = {}) => ({
    ab_test_id: TEST,
    audience_id: AUDIENCE,
    audience_name: 'Trials',
    leader_p2bb: null,
    leader_variant_id: null,
    name: 'Offer test',
    started_at: null,
    status: 'draft',
    stopped_at: null,
    variants: [
        { message_id: MESSAGE, variant_id: FIRST, weight: 40 },
        { message_id: PROMO, variant_id: SECOND, weight: 30 },
        { message_id: null, variant_id: WITHOUT, weight: 30 },
    ],
    winner_variant_id: null,
    ...overrides,
});

const answerOf = (overrides: Record<string, unknown> = {}) => ({ body: { data: testOf(overrides) } });

const live = answerOf({ started_at: '2026-12-01T10:00:00Z', status: 'live' });

const VARIANTS = `[{"message_id":"${MESSAGE}","weight":80},{"message_id":null,"weight":20}]`;
const CREATE = ['ab-tests', 'create', '--mode', 'production', '--audience', AUDIENCE];

describe('retention-messaging ab-tests', () => {
    // external: the reads and the writes of a Draft go out at once, with only what the user named
    describe('the commands that do not ask', () => {
        const sentVariants = [{ message_id: MESSAGE, weight: 80 }, { message_id: null, weight: 20 }];

        const rows: { args: string[]; body?: unknown; line: string; query?: Record<string, string> }[] = [
            { args: ['ab-tests', 'list', '--mode', 'sandbox'], line: 'GET /ab-tests/', query: { mode: 'sandbox' } },
            { args: ['ab-tests', 'list', '--mode', 'production', '--status', 'live'], line: 'GET /ab-tests/', query: { mode: 'production', status: 'live' } },
            { args: ['ab-tests', 'get', TEST], line: `GET /ab-tests/${TEST}/` },
            {
                args: [...CREATE, '--name', 'Offer test', '--variants', VARIANTS],
                body: { audience_id: AUDIENCE, mode: 'production', name: 'Offer test', variants: sentVariants },
                line: 'POST /ab-tests/',
            },
            {
                args: [...CREATE, '--variants', `[{"message_id":"${MESSAGE}"},{"message_id":"${PROMO}"}]`],
                body: { audience_id: AUDIENCE, mode: 'production', variants: [{ message_id: MESSAGE }, { message_id: PROMO }] },
                line: 'POST /ab-tests/',
            },
            { args: ['ab-tests', 'update', TEST, '--name', 'New'], body: { name: 'New' }, line: `PUT /ab-tests/${TEST}/` },
            { args: ['ab-tests', 'update', TEST, '--variants', VARIANTS], body: { variants: sentVariants }, line: `PUT /ab-tests/${TEST}/` },
            { args: ['ab-tests', 'delete', TEST], line: `DELETE /ab-tests/${TEST}/` },
        ];

        for (const row of rows) {
            it(row.args.slice(0, 2).concat(Object.keys(row.query ?? row.body ?? {})).join(' '), async () => {
                const list = row.line === 'GET /ab-tests/' ? { body: { data: [], enabled: true } } : answerOf();
                const answer = row.line.startsWith('DELETE') ? { status: 204 } : list;
                const { exit, lines, requests } = await runRetention(row.args, { answers: [answer] });

                expect(exit, 'exit').to.equal(undefined);
                expect(lines).to.deep.equal([row.line]);
                expect(jsonBody(requests[0]), 'body').to.deep.equal(row.body);
                expect(Object.fromEntries(requests[0]?.query ?? []), 'query').to.deep.equal(row.query ?? {});
            });
        }
    });

    // external: a variant without a message is only ever an explicit null, and a stop names its outcome
    describe('refused with nothing sent', () => {
        const rows: { args: string[]; id: string; text: string }[] = [
            { args: [...CREATE, '--variants', `[{"message_id":"${MESSAGE}"},{"weight":50}]`], id: 'no message_id', text: 'Variant 2 has no "message_id"' },
            { args: [...CREATE, '--variants', '[{"message_id":""}]'], id: 'an empty message_id', text: 'must be a message ID (UUID) or null' },
            { args: [...CREATE, '--variants', '[{"messageId":null}]'], id: 'a mistyped key', text: 'unknown key: messageId' },
            { args: [...CREATE, '--variants', '[null]'], id: 'a bare null', text: 'Variant 1 has no "message_id"' },
            { args: [...CREATE, '--variants', '[{"message_id":null,"weight":"50"}]'], id: 'a weight as text', text: '"weight" must be an integer' },
            { args: [...CREATE, '--variants', '{}'], id: 'no array', text: 'must be a JSON array' },
            { args: [...CREATE, '--variants', '[{'], id: 'no JSON', text: 'not valid JSON' },
            { args: ['ab-tests', 'update', TEST], id: 'update with no change', text: 'name at least one change: --name or --variants' },
            { args: ['ab-tests', 'stop', TEST, '--yes'], id: 'stop with no outcome', text: '--no-winner' },
            { args: ['ab-tests', 'stop', TEST, '--winner', SECOND, '--no-winner', '--yes'], id: 'stop with both outcomes', text: '--no-winner' },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, message } = await runRetention(row.args);

                expect(exit, 'exit').to.equal(exitCode.usage);
                expect(message.replaceAll(/\s+/g, ' ')).to.contain(row.text);
                expect(lines, 'requests').to.deep.equal([]);
            });
        }
    });

    // external: with nobody to answer nothing is written, and the question says what subscribers will see
    describe('start and stop ask first', () => {
        const rows: { answer: typeof live; args: string[]; id: string; not?: string; texts: string[] }[] = [
            {
                answer: answerOf(),
                args: ['ab-tests', 'start', TEST],
                id: 'start',
                texts: [
                    `Start A/B test "Offer test" (${TEST}) on audience "Trials".`,
                    `40% message ${MESSAGE}`,
                    '30% "Without this audience": they go on to the next audience that answers, or the default message',
                    'The weights lock.',
                    'While the audience is paused it answers nobody, also in the test',
                ],
            },
            {
                answer: live,
                args: ['ab-tests', 'stop', TEST, '--winner', SECOND],
                id: 'stop with a message winner',
                not: 'NO winner',
                texts: [`The winner is variant ${SECOND}: message ${PROMO} becomes the only message of audience "Trials" at once, with no Apple review.`],
            },
            {
                answer: live,
                args: ['ab-tests', 'stop', TEST, '--winner', WITHOUT],
                id: 'stop with "Without this audience" as the winner',
                not: 'only message',
                texts: [`The winner is variant ${WITHOUT}, "Without this audience": audience "Trials" is paused at once`],
            },
            {
                answer: live,
                args: ['ab-tests', 'stop', TEST, '--no-winner'],
                id: 'stop with no winner',
                not: 'The winner is',
                texts: [`There is NO winner: audience "Trials" keeps the first variant, message ${MESSAGE}`],
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, message } = await runRetention(row.args, { answers: [row.answer] });
                const isStop = row.args[1] === 'stop';

                expect(exit, 'exit').to.equal(exitCode.confirmRequired);
                expect(lines, 'requests').to.deep.equal([`GET /ab-tests/${TEST}/`]);
                expect(message).to.contain('Show this text to the user');
                expect(message.includes('This cannot be undone.'), 'cannot be undone').to.equal(isStop);

                for (const text of row.texts) {
                    expect(message).to.contain(text);
                }

                if (row.not !== undefined) {
                    expect(message).not.to.contain(row.not);
                }
            });
        }
    });

    // external: a yes sends one write, and the line after it says the outcome that the server saved
    describe('start and stop with a yes', () => {
        const completed = (winner: null | string) => answerOf({ status: 'completed', stopped_at: '2026-12-20T10:00:00Z', winner_variant_id: winner });

        const rows: { answers: (typeof live)[]; args: string[]; body: unknown; id: string; text: string }[] = [
            { answers: [answerOf(), live], args: ['start', TEST], body: undefined, id: 'start', text: 'A/B test started!' },
            {
                answers: [live, completed(SECOND)],
                args: ['stop', TEST, '--winner', SECOND],
                body: { winner_variant_id: SECOND },
                id: 'stop with a winner',
                text: `Stopped A/B test "Offer test". The winner is variant ${SECOND}`,
            },
            {
                answers: [live, completed(null)],
                args: ['stop', TEST, '--no-winner'],
                body: {},
                id: 'stop with no winner',
                text: 'Stopped A/B test "Offer test". There is NO winner',
            },
        ];

        for (const row of rows) {
            it(row.id, async () => {
                const { exit, lines, requests, stdout } = await runRetention(['ab-tests', ...row.args, '--yes'], { answers: row.answers });

                expect(exit, 'exit').to.equal(undefined);
                expect(lines).to.deep.equal([`GET /ab-tests/${TEST}/`, `POST /ab-tests/${TEST}/${row.args[0]}/`]);
                expect(jsonBody(requests[1]), 'body').to.deep.equal(row.body);
                expect(stdout).to.contain(row.text);
            });
        }
    });

    // external: a stop that the read shows to be impossible is refused before the question, with the code of the server
    describe('a stop that cannot be', () => {
        const rows = [
            { answer: live, code: 'retention_ab_test_winner_invalid', id: 'a message ID as the winner', text: `not its message ID): ${FIRST}, ${SECOND}, ${WITHOUT}`, winner: PROMO },
            { answer: answerOf(), code: 'retention_ab_test_not_live', id: 'a Draft', text: 'this one is draft', winner: SECOND },
        ];

        for (const { answer, code, id, text, winner } of rows) {
            it(id, async () => {
                const args = ['ab-tests', 'stop', TEST, '--winner', winner, '--yes', '--json'];
                const { exit, lines, stdout } = await runRetention(args, { answers: [answer] });
                const { error } = JSON.parse(stdout) as { error: { code: string; message: string } };

                expect(exit, 'exit').to.equal(exitCode.api);
                expect(lines).to.deep.equal([`GET /ab-tests/${TEST}/`]);
                expect(error.code).to.equal(code);
                expect(error.message).to.contain(text);
            });
        }
    });

    it('a refusal of the server reaches the user with its text', async () => {
        const text = 'Used in A/B test «Offer test». Stop the test to change it.';
        const { exit, message } = await runRetention(['ab-tests', 'delete', TEST], { answers: [refusal(409, 'retention_ab_test_locked', text)] });

        expect([exit, message]).to.deep.equal([exitCode.api, text]);
    });

    // external: a write whose answer is lost is sent once and names the read that shows the outcome
    describe('a lost answer', () => {
        const get = `ab-tests get ${TEST} --app ${APP}\``;

        const rows = [
            { args: [...CREATE, '--variants', VARIANTS], read: `ab-tests list --app ${APP} --mode production --status draft\``, reads: [] },
            { args: ['ab-tests', 'update', TEST, '--name', 'New'], read: get, reads: [] },
            { args: ['ab-tests', 'delete', TEST], read: get, reads: [] },
            { args: ['ab-tests', 'start', TEST, '--yes'], read: get, reads: [answerOf()] },
            { args: ['ab-tests', 'stop', TEST, '--no-winner', '--yes'], read: get, reads: [live] },
        ];

        for (const { args, read, reads } of rows) {
            for (const [failure, exitOf] of [['network', exitCode.network], [{ body: {}, status: 503 }, exitCode.api]] as const) {
                it(`${args[1]}, ${failure === 'network' ? 'network error' : '503'}`, async () => {
                    const { exit, lines, message } = await runRetention(args, { answers: [...reads, failure] });

                    expect(exit, 'exit').to.equal(exitOf);
                    expect(lines.filter(line => !line.startsWith('GET')).length, 'writes').to.equal(1);
                    expect(message).to.contain('The result is unknown').and.to.contain('Do not repeat').and.to.contain(read);
                });
            }
        }
    });

    describe('what the user reads', () => {
        it('get: the variants with the leader, and the variant without a message by its name', async () => {
            const leading = answerOf({ leader_p2bb: 87.5, leader_variant_id: SECOND, started_at: '2026-12-01T10:00:00Z', status: 'live' });
            const { stdout } = await runRetention(['ab-tests', 'get', TEST], { answers: [leading] });

            expect(stdout.trim()).to.equal([
                `ID: ${TEST}`,
                'Name: Offer test',
                'Status: live',
                `Audience: Trials (${AUDIENCE})`,
                'Started At: 2026-12-01T10:00:00Z',
                'Variants:',
                `  - ${FIRST}: message ${MESSAGE}, weight 40%`,
                `  - ${SECOND}: message ${PROMO}, weight 30%, leader (P2BB 87.5%)`,
                `  - ${WITHOUT}: "Without this audience", weight 30%`,
            ].join('\n'));
        });

        it('list: A/B tests off, a completed test with no winner and a deleted audience', async () => {
            const body = { data: [testOf({ audience_id: null, status: 'completed' })], enabled: false };
            const { stdout } = await runRetention(['ab-tests', 'list', '--mode', 'production'], { answers: [{ body }] });

            expect(stdout).to.contain('A/B tests are off for this app')
                .and.to.contain('Audience: Trials (deleted)')
                .and.to.contain('Winner: none, the audience kept the first variant');
        });

        const row = {
            p2bb: 91.2,
            retained_users: 4,
            retention_rate: 40,
            save_rate: 33.3,
            saved_revenue: 12.5,
            saved_users: 3,
            shown: 12,
            subscriptions: 10,
            variant_id: SECOND,
            weight: 50,
        };

        const results = { data: { capped_at: '2027-12-01T10:00:00Z', leader_variant_id: SECOND, rows: [row, { ...row, p2bb: 8.8, variant_id: WITHOUT }] } };

        it('results: one line for each variant, what it shows, and the leader', async () => {
            const args = ['ab-tests', 'results', TEST, '--store-product-id', 'annual'];
            const { requests, stdout } = await runRetention(args, { answers: [{ body: results }, live] });
            const lines = stdout.split('\n').map(line => line.trim().replaceAll(/\s{2,}/g, ' | '));

            expect(requests[0]?.query.get('product_id')).to.equal('annual');

            expect(lines).to.include.members([
                'Variant | Weight | Subscriptions | Shown | Retained users | Saved users | Retention rate | Save rate | Saved revenue | P2BB',
                `${SECOND} | 50% | 10 | 12 | 4 | 3 | 40% | 33.3% | $12.50 | 91.2%`,
                `${WITHOUT} | "Without this audience"`,
                `Leader: ${SECOND}`,
                'The results stop at 2027-12-01T10:00:00Z: the test is older than the period that they count.',
            ]);
        });

        it('results --json: the answer as it is, with one request', async () => {
            const { lines, stdout } = await runRetention(['ab-tests', 'results', TEST, '--json'], { answers: [{ body: results }] });

            expect(lines).to.deep.equal([`GET /ab-tests/${TEST}/results/`]);
            expect(JSON.parse(stdout)).to.deep.equal(results);
        });
    });
});
