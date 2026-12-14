import { expect } from 'chai';

import { createAsa, DEFAULT_ASA_API_URL } from '../../../src/sdk/asa/index.js';
import { ApiError, ValidationError } from '../../../src/sdk/core/errors.js';
import { createFakeClock, createScriptedFetch } from '../../../src/sdk/core/testing.js';
import { ADD, APPLIED, detail } from '../../helpers/budget-advisor.js';
import { rejection } from '../../helpers/rejection.js';

type Script = Parameters<typeof createScriptedFetch>[0];

const ID = '660e8400-e29b-41d4-a716-446655440001';
const BODY = { expected_unfinished_action_id: null, refreshed_at: '2026-12-09T09:31:12.345678Z', variant_id: 'step_20' };
const DETAIL = detail(ADD);
const PARTIAL = { ...APPLIED, outcome: 'partial' };
const DISMISSED = { ...ADD, status: 'dismissed' };

const setup = (script: Script) => {
    const scripted = createScriptedFetch(script);
    const clock = createFakeClock();
    const asa = createAsa({ clock, fetch: scripted.fetch, token: 't', userAgent: 'adapty-cli/test' });

    return { asa, calls: scripted.calls, clock };
};

describe('createAsa: budget advisor', () => {
    it('posts the reads to the service with a trailing slash and the bearer token', async () => {
        const { asa, calls } = setup([{ body: { data: [] } }, { body: DETAIL }]);

        await asa.budgetAdvisor.list({ kinds: ['add'] });
        await asa.budgetAdvisor.get(ID);

        expect(calls.map(call => [call.method, call.url])).to.deep.equal([
            ['POST', `${DEFAULT_ASA_API_URL}/budget-advisor/recommendations/`],
            ['POST', `${DEFAULT_ASA_API_URL}/budget-advisor/recommendations/${ID}/`],
        ]);

        expect(calls[0]?.body).to.equal('{"kinds":["add"]}');
        expect(calls[1]?.body).to.equal(undefined);
        expect(calls[0]?.headers.get('authorization')).to.equal('Bearer t');
        expect(calls[0]?.headers.get('user-agent')).to.equal('adapty-cli/test');
    });

    it('sends a write with its idempotency key and reports a replay', async () => {
        const { asa, calls } = setup([{ body: APPLIED }, { body: APPLIED, headers: { 'Idempotency-Replayed': 'true' } }]);

        const first = await asa.budgetAdvisor.apply(ID, BODY, 'k-1');
        const again = await asa.budgetAdvisor.apply(ID, BODY, 'k-1');

        expect(calls[0]?.url).to.equal(`${DEFAULT_ASA_API_URL}/budget-advisor/recommendations/${ID}/apply/`);
        expect(calls[0]?.headers.get('idempotency-key')).to.equal('k-1');
        expect(JSON.parse(calls[0]?.body ?? '')).to.deep.equal(BODY);
        expect(first).to.deep.equal({ answer: APPLIED, replayed: false });
        expect(again.replayed).to.equal(true);
    });

    it('returns the answer of a half-done move (207) as an answer, not an error', async () => {
        const { asa } = setup([{ body: PARTIAL, status: 207 }]);

        const { answer } = await asa.budgetAdvisor.apply(ID, BODY, 'k-1');

        expect(answer).to.deep.equal(PARTIAL);
    });

    it('sends a write once more with the same key after a network failure', async () => {
        const { asa, calls } = setup([new TypeError('fetch failed'), { body: DISMISSED }]);

        await asa.budgetAdvisor.dismiss(ID, { expected_unfinished_action_id: null, reason: 'other', refreshed_at: null }, 'k-2');

        expect(calls).to.have.length(2);
        expect(calls.map(call => call.headers.get('idempotency-key'))).to.deep.equal(['k-2', 'k-2']);
    });

    it('sits out a short Retry-After once, and never a cooldown or a refusal of the state', async () => {
        const busy = { body: { detail: 'Slow down', error_code: 'cli_rate_limited' }, headers: { 'Retry-After': '2' }, status: 429 };
        const cooldown = { body: { detail: 'Wait 3 hours', error_code: 'cli_cooldown_active' }, headers: { 'Retry-After': '30' }, status: 429 };
        const notOpen = { body: { errors: [{ error_code: 'budget_advisor_recommendation_not_open_error', message: 'Not open' }] }, status: 409 };

        const { asa, calls, clock } = setup([busy, { body: APPLIED }, cooldown, notOpen]);

        await asa.budgetAdvisor.apply(ID, BODY, 'k-1');

        expect(calls).to.have.length(2);
        expect(clock.sleeps).to.deep.equal([2000]);

        const cooled = await rejection(asa.budgetAdvisor.apply(ID, BODY, 'k-3'));
        const refused = await rejection(asa.budgetAdvisor.apply(ID, BODY, 'k-4'));

        expect(cooled).to.be.instanceOf(ApiError).and.include({ code: 'cli_cooldown_active', status: 429 });
        expect(refused).to.be.instanceOf(ApiError).and.include({ code: 'budget_advisor_recommendation_not_open_error', status: 409 });
        expect(calls).to.have.length(4);
    });

    it('never sends a write again after a 503, whatever wait it names; a read is sent again', async () => {
        const unavailable = {
            body: { errors: [{ error_code: 'budget_advisor_apple_unavailable_error', message: 'Apple did not answer' }] },
            headers: { 'Retry-After': '1' },
            status: 503,
        };

        const { asa, calls, clock } = setup([unavailable, unavailable, unavailable, { body: DETAIL }]);

        const applied = await rejection(asa.budgetAdvisor.apply(ID, BODY, 'k-5'));
        const dismissed = await rejection(asa.budgetAdvisor.dismiss(ID, { expected_unfinished_action_id: null, reason: 'other', refreshed_at: null }, 'k-6'));
        const card = await asa.budgetAdvisor.get(ID);

        expect(applied).to.be.instanceOf(ApiError).and.include({ code: 'budget_advisor_apple_unavailable_error', status: 503 });
        expect(dismissed).to.be.instanceOf(ApiError).and.include({ status: 503 });
        expect(card).to.deep.equal(DETAIL);
        expect(calls.map(call => call.url.split('/').at(-2))).to.deep.equal(['apply', 'dismiss', ID, ID]);
        expect(clock.sleeps).to.deep.equal([1000]);
    });

    it('refuses a success it cannot read, and says for a write that its outcome is unknown', async () => {
        const { asa } = setup([
            { raw: '{"recommendation":', status: 200 },
            { body: { data: 'nope' } },
            { body: { outcome: 'applied' } },
        ]);

        const dismissed = await rejection(asa.budgetAdvisor.dismiss(ID, { expected_unfinished_action_id: null, reason: 'other', refreshed_at: null }, 'k-5'));
        const listed = await rejection(asa.budgetAdvisor.list());
        const applied = await rejection(asa.budgetAdvisor.apply(ID, BODY, 'k-6'));

        expect(dismissed).to.be.instanceOf(ApiError).and.include({ code: 'malformed_response' });
        expect((dismissed as ApiError).message).to.contain('Whether the change was made is unknown');
        expect(listed).to.be.instanceOf(ApiError).and.include({ code: 'malformed_response' });
        expect((listed as ApiError).message).to.contain('Nothing was read.');
        expect(applied).to.be.instanceOf(ApiError).and.include({ code: 'malformed_response' });
    });

    it('checks the journal input before any request', async () => {
        const { asa, calls } = setup([]);

        const error = await rejection(asa.budgetAdvisor.journal({ dateFrom: '2026-12-09', dateTo: '2026-12-01', page: 1, pageSize: 50 }));

        expect(error).to.be.instanceOf(ValidationError);
        expect(calls).to.have.length(0);
    });
});
