import { expect } from 'chai';

import { createAdapty } from '../../../src/sdk/adapty/index.js';
import { messageForm, planCreate } from '../../../src/sdk/adapty/retention-messaging/index.js';
import { createFakeClock, createScriptedFetch } from '../../../src/sdk/core/testing.js';

import type { ScriptedResponse } from '../../../src/sdk/core/testing.js';

const bytesOf = async (part: unknown): Promise<number[]> => [...new Uint8Array(await (part as Blob).arrayBuffer())];

describe('retention messaging form', () => {
    // external: each bullet point gets the icon part of its own file, also when the parts are in another order
    it('image_index of each bullet point names the part with its file, and data has no image_path', async () => {
        const one = { bytes: Uint8Array.from([1, 1, 1]), name: 'one.png' };
        const two = { bytes: Uint8Array.from([2, 2, 2]), name: 'two.png' };

        const plan = planCreate(
            { bullet_points: [{ image_path: 'one.png', text: 'One' }, { image_path: 'two.png', text: 'Two' }], name: 'Winter' },
            { icons: [one, two] },
        );

        // The parts in the reverse order of the bullet points
        const form = messageForm({ ...plan, icons: [...plan.icons].reverse() });
        const data = JSON.parse(form.get('data') as string) as { bullet_points: { image_index: number; text: string }[] };
        const parts = form.getAll('bullet_images');

        expect(data.bullet_points.map(bullet => Object.keys(bullet).sort()), 'keys').to.deep.equal([['image_index', 'text'], ['image_index', 'text']]);
        expect(await bytesOf(parts[data.bullet_points[0]?.image_index ?? -1]), 'One').to.deep.equal([1, 1, 1]);
        expect(await bytesOf(parts[data.bullet_points[1]?.image_index ?? -1]), 'Two').to.deep.equal([2, 2, 2]);
    });
});

describe('retention messaging report', () => {
    const done: ScriptedResponse = { body: { data: [], meta: { app_id: 'app', calculated_at: '2026-12-16T12:00:00Z', group_by: [] } } };

    const refusal = (status: number, code: string, retryAfter?: string): ScriptedResponse => ({
        body: { error_code: code, errors: {}, status_code: status },
        status,
        ...(retryAfter === undefined ? {} : { headers: { 'retry-after': retryAfter } }),
    });

    const busy = refusal(429, 'retention_report_busy', '2');

    const rows = [
        { id: 'busy, then the report', steps: [busy, done], waits: [2000] },
        { id: 'busy 3 times', steps: [busy, busy, busy, done], waits: [2000, 2000] },
        { id: 'over the request limit, then the report', steps: [refusal(429, 'throttled', '7'), done], waits: [7000] },
        { id: 'stopped after 7 seconds', steps: [refusal(504, 'retention_report_timeout'), done], waits: [] },
    ];

    // external: the server counts a repeat before its wait is over, and refuses it again
    for (const { id, steps, waits } of rows) {
        it(`waits as long as the server says: ${id}`, async () => {
            const clock = createFakeClock();
            const adapty = createAdapty({ baseUrl: 'https://api.example.com/v1', clock, fetch: createScriptedFetch(steps).fetch, token: 't' });

            await Promise.allSettled([
                adapty.retentionMessaging.report('app', { dateFrom: '2026-11-01', dateTo: '2026-11-30', mode: 'production' }),
            ]);

            expect(clock.sleeps).to.deep.equal(waits);
        });
    }
});
