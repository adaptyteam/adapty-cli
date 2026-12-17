import { expect } from 'chai';

import { createAdapty } from '../../../src/sdk/adapty/index.js';
import { createFakeClock, createScriptedFetch } from '../../../src/sdk/core/testing.js';
import { rejection } from '../../helpers/rejection.js';

const setup = (script: Parameters<typeof createScriptedFetch>[0]) => {
    const { calls, fetch } = createScriptedFetch(script);
    const clock = createFakeClock();
    const { flows } = createAdapty({ baseUrl: 'https://api.example.com/v1', clock, fetch, token: 't' });

    return { calls, clock, renders: flows.renders };
};

const pending = { status: 'pending', warnings: [] };
const platforms = { android: pending, ios: pending };

describe('flows.renders', () => {
    it('refuses a proxy page or an incomplete status instead of ending the wait', async () => {
        for (const body of ['<html>', {}, { id: 'id', status: 'completed' }]) {
            const { renders } = setup([{ body }]);

            expect(await rejection(renders.get('app', 'flow', 'id', {}))).to.have.property('code', 'malformed_response');
        }
    });

    it('never replays a lost or refused order', async () => {
        for (const failure of [new Error('lost'), { status: 429 }, { status: 503 }, { raw: '<html>' }]) {
            const { calls, renders } = setup([failure]);

            await rejection(renders.create('app', 'flow', {}, 's1'));
            expect(calls.map(call => call.method)).to.deep.equal(['POST']);
        }
    });

    it('stops at the budget, then resumes the same signed ID and keeps partial results', async () => {
        const id = '.data:signed-id:_a';

        const final = {
            id,
            platforms: { android: { status: 'technical', warnings: [] }, ios: { status: 'captured', warnings: [] } },
            status: 'completed',
        };

        const { calls, clock, renders } = setup([
            { body: { id, platforms, status: 'queued' } }, { body: { id, platforms, status: 'running' } }, { body: final },
        ]);

        expect(await renders.get('app', 'flow', id, { timeoutMs: 1000 })).to.deep.equal({ id, platforms, status: 'queued' });
        expect(await renders.get('app', 'flow', id, {})).to.deep.equal(final);
        expect(clock.sleeps).to.deep.equal([3000]);
        expect(new Set(calls.map(call => call.url)).size).to.equal(1);
        expect(calls.map(call => call.method)).to.deep.equal(['GET', 'GET', 'GET']);
    });

    it('stops on failure and cancellation', async () => {
        for (const status of ['failed', 'cancelled']) {
            const { clock, renders } = setup([{ body: { id: 'id', platforms, status } }]);

            expect((await renders.get('app', 'flow', 'id', {})).status).to.equal(status);
            expect(clock.sleeps).to.deep.equal([]);
        }
    });

    it('does not let the ID change the authenticated path', async () => {
        const { calls, renders } = setup([]);

        for (const id of ['../config', '..', 'capacity', '?', '%2f']) {
            await rejection(renders.get('app', 'flow', id));
            await rejection(renders.image('app', 'flow', id, 'ios'));
        }

        expect(calls).to.have.length(0);
    });

    it('reads bytes without decoding and refuses a login page or empty image', async () => {
        const raw = new Uint8Array([0, 255, 128]);
        const headers = { 'content-type': 'image/webp' };
        const { renders } = setup([{ headers, raw }, { raw: '<html>' }, { headers, raw: '' }]);

        expect(await renders.image('app', 'flow', 'id', 'ios')).to.deep.equal({ bytes: raw, mediaType: 'image/webp' });

        for (let i = 0; i < 2; i++) {
            const error = await rejection(renders.image('app', 'flow', 'id', 'ios'));

            expect(error).to.have.property('code', 'malformed_response');
        }
    });
});
