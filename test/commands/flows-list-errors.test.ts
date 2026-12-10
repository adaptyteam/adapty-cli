// Admission: external behavior. `adapty flows list` must give the list, or an error that says what
// failed and what to do. A transient failure of the read is retried like every migrated read.
import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import sinon from 'sinon';

import { exitCode } from '../../src/cli/errors.js';
import { EMPTY_LIST_RESPONSE, restoreFetch, TEST_APP_ID } from '../helpers/mock-fetch.js';

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, status });

const html = (status: number): Response =>
    new Response('<html><body>Bad Gateway</body></html>', { headers: { 'Content-Type': 'text/html' }, status });

const TOKEN = 'test-token-3f9c1a';

type Case = {
    calls: number;
    exit?: number;
    messageHas?: string[];
    name: string;
    steps: [() => Response, ...(() => Response)[]];
};

const CASES: Case[] = [
    {
        calls: 2,
        name: 'a 503 then the list: the read is retried and the list shows',
        steps: [() => json({ error_code: 'service_unavailable' }, 503), () => json(EMPTY_LIST_RESPONSE)],
    },
    {
        calls: 2,
        name: 'a 429 then the list: the read is retried and the list shows',
        steps: [() => json({ detail: 'Request was throttled.' }, 429), () => json(EMPTY_LIST_RESPONSE)],
    },
    {
        calls: 3,
        exit: exitCode.api,
        messageHas: [
            `GET /apps/${TEST_APP_ID}/flows failed with HTTP 502`,
            'This is a temporary failure of the Adapty server. Try again in a few minutes.',
        ],
        name: 'a 502 page that is not JSON on each try: three tries, exit 4, the message names the failed request and the next step',
        steps: [() => html(502)],
    },
    {
        calls: 3,
        exit: exitCode.api,
        messageHas: ['The Adapty server limits the request rate. Wait a minute, then run the command again.'],
        name: 'a 429 on each try: three tries, exit 4, the message says to wait and run the command again',
        steps: [() => json({ detail: 'Request was throttled.' }, 429)],
    },
];

describe('flows list errors', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = TOKEN;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    for (const c of CASES) {
        it(c.name, async () => {
            let call = 0;

            // eslint-disable-next-line @typescript-eslint/require-await -- a stubbed fetch
            fetchStub = sinon.stub(globalThis, 'fetch').callsFake(async () => {
                const step = c.steps[Math.min(call, c.steps.length - 1)] ?? c.steps[0];
                call++;

                return step();
            });

            const { error, stderr, stdout } = await runCommand(`flows list --app ${TEST_APP_ID}`);

            expect(call).to.equal(c.calls);
            expect(`${stdout}${stderr}${error?.message ?? ''}`).to.not.contain(TOKEN);

            if (c.exit === undefined) {
                expect(error).to.equal(undefined);

                return;
            }

            expect(error?.oclif?.exit).to.equal(c.exit);

            for (const text of c.messageHas ?? []) {
                expect(error?.message).to.contain(text);
            }
        });
    }

    // A proxy page, a cut answer or an empty one with status 200 is not the list: say so, never a raw TypeError.
    const NOT_A_PAGE: [string, () => Response][] = [
        ['an HTML page', () => new Response('<html>captive portal</html>', { headers: { 'Content-Type': 'text/html' }, status: 200 })],
        ['a cut JSON body', () => new Response('{"data": [{"id": "a", "title": "Fl', { headers: { 'Content-Type': 'application/json' }, status: 200 })],
        ['an empty body', () => new Response('', { status: 200 })],
    ];

    for (const [name, answer] of NOT_A_PAGE) {
        it(`a 200 answer that is ${name}: exit 4, malformed_response, the message says what failed and to run the command again`, async () => {
            // eslint-disable-next-line @typescript-eslint/require-await -- a stubbed fetch
            fetchStub = sinon.stub(globalThis, 'fetch').callsFake(async () => answer());

            const human = await runCommand(`flows list --app ${TEST_APP_ID}`);

            expect(human.error?.oclif?.exit).to.equal(exitCode.api);
            expect(human.error?.message).to.contain('The flow list answer is not a page of flows');
            expect(human.error?.message).to.contain('run the command again');

            process.exitCode = undefined;
            const json = await runCommand(`flows list --app ${TEST_APP_ID} --json`);
            const exit = process.exitCode;
            process.exitCode = 0;

            const { error } = JSON.parse(json.stdout) as { error: { error_code: string; message: string } };

            expect(exit).to.equal(exitCode.api);
            expect(error.error_code).to.equal('malformed_response');
            expect(error.message).to.contain('run the command again');
        });
    }

    it('no connection on each try: exit 5 and the message says to check the connection and try again', async () => {
        fetchStub = sinon.stub(globalThis, 'fetch').rejects(new TypeError('fetch failed'));

        const { error, stderr } = await runCommand(`flows list --app ${TEST_APP_ID}`);

        expect(fetchStub.callCount).to.equal(3);
        expect(`${stderr}${error?.message ?? ''}`).to.not.contain(TOKEN);
        expect(error?.oclif?.exit).to.equal(exitCode.network);
        expect(error?.message).to.contain('Check the connection and try again');
    });
});
