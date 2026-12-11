import { expect } from 'chai';

import { asaErrorParser } from '../../../src/sdk/asa/index.js';

describe('asaErrorParser', () => {
    it('takes the code of the first item and joins every item with its field and position', () => {
        const parsed = asaErrorParser(422, {
            errors: [
                { error_code: 'cli_validation_error', field_name: 'daily_budget', input_ref: 0, message: 'too low' },
                { field_name: null, validation_error_code: 'other', validation_error_message: 'bad pair' },
            ],
        });

        expect(parsed).to.deep.equal({ code: 'cli_validation_error', message: 'daily_budget: too low (item 1); bad pair' });
    });

    it('reads an Apple refusal by its Apple code when the item has no message', () => {
        expect(asaErrorParser(400, { errors: [{ apple_error_code: 'INVALID_DAILY_BUDGET' }] })).to.deep.equal({
            code: 'INVALID_DAILY_BUDGET',
            message: 'INVALID_DAILY_BUDGET',
        });
    });

    it('reads a top-level error_code or error with its detail', () => {
        expect(asaErrorParser(429, { detail: 'Wait 3 hours', error_code: 'cli_cooldown_active' })).to.deep.equal({
            code: 'cli_cooldown_active',
            message: 'Wait 3 hours',
        });

        expect(asaErrorParser(409, { error: 'cli_idempotency_in_progress', message: 'Still running' })).to.deep.equal({
            code: 'cli_idempotency_in_progress',
            message: 'Still running',
        });
    });

    it('reads FastAPI answers: a detail string, and a list of field errors', () => {
        expect(asaErrorParser(404, { detail: 'Not Found' })).to.deep.equal({ message: 'Not Found' });

        expect(asaErrorParser(422, {
            detail: [
                { loc: ['body', 'refreshed_at'], msg: 'Input should be a valid datetime' },
                { loc: ['body'], msg: 'Exactly one of variant_id and daily_budget' },
            ],
        })).to.deep.equal({
            message: 'refreshed_at: Input should be a valid datetime; body: Exactly one of variant_id and daily_budget',
        });
    });

    it('says nothing about a body that is not an object', () => {
        expect(asaErrorParser(502, 'Bad gateway')).to.deep.equal({});
    });
});
