import { expect } from 'chai';

import { draftWriteRequest, layoutName } from '../../../src/sdk/adapty/flow-draft.js';
import { createAdapty } from '../../../src/sdk/adapty/index.js';
import { ValidationError } from '../../../src/sdk/core/errors.js';
import { createFakeClock, createScriptedFetch } from '../../../src/sdk/core/testing.js';
import { rejection } from '../../helpers/rejection.js';

const BASE = 'https://api.example.com/v1';

describe('flow draft rules', () => {
    const names = [
        { expected: 'Tablet', input: { device: 'tablet', platform: 'universal' } },
        { expected: 'iOS Tablet Large', input: { device: 'tablet', platform: 'ios', size: 'large' } },
        { expected: 'Phone Small', input: { device: 'phone', platform: 'universal', size: 'small' } },
        { expected: 'Android Phone', input: { device: 'phone', platform: 'android' } },
        { expected: 'Custom 600', input: { device: 'custom', minWidth: 600, platform: 'universal' } },
    ] as const;

    // The names of the Flow Builder add menu (categoryLayoutName of the builder layout rules).
    for (const row of names) {
        it(`layoutName: ${row.expected}`, () => {
            expect(layoutName(row.input)).to.equal(row.expected);
        });
    }

    it('draftWriteRequest: the expected_updated_at of a write body wins over a stale updated_at', () => {
        expect(draftWriteRequest({ expected_updated_at: 9, layouts: [], updated_at: 1 })).to.deep.equal({
            deleted_layout_ids: [],
            expected_updated_at: 9,
            layouts: [],
        });
    });

    it('draftWriteRequest: a file with no integer token is refused, nothing is built', () => {
        expect(() => draftWriteRequest({ layouts: [], updated_at: '1794219300000' })).to.throw(ValidationError);
    });
});

describe('adapty.flows.draft', () => {
    const setup = (script: Parameters<typeof createScriptedFetch>[0]) => {
        const scripted = createScriptedFetch(script);
        const adapty = createAdapty({ baseUrl: BASE, clock: createFakeClock(), fetch: scripted.fetch, token: 't' });

        return { calls: scripted.calls, flows: adapty.flows };
    };

    it('a write answer that is not the saved draft is malformed_response: the write may be done', async () => {
        const { flows } = setup([{ body: { ok: true } }]);

        const error = await rejection(flows.draft.update('a', 'f', { layouts: [] }));

        expect(error).to.have.property('code', 'malformed_response');
    });

    it('the check posts the body to draft/validate/ and gives the answer as it is', async () => {
        const answer = { issues: [], valid: true, warnings: [] };
        const { calls, flows } = setup([{ body: answer }]);

        expect(await flows.draft.validate('a', 'f', { layouts: [] })).to.deep.equal(answer);
        expect(calls[0]).to.include({ body: '{"layouts":[]}', method: 'POST', url: `${BASE}/apps/a/flows/f/draft/validate/` });
    });
});
