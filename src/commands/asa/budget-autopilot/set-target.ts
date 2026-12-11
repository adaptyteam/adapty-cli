import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags, positiveDecimalFlag } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { printResponse } from '../../../lib/output.js';

import type { AsaBudgetAutopilotClientTargetDTO } from '../../../lib/asa-schemas.js';

const COUNTRY_REGEX = /^[a-z]{2}$/i;
const CURRENCIES = ['AUD', 'CAD', 'EUR', 'GBP', 'INR', 'JPY', 'MXN', 'NZD', 'RMB', 'RUB', 'USD'];

export default class AsaBudgetAutopilotSetTarget extends Command {
    static override description
        = 'Set your own target cost per paying user for one app and country, in the currency of your Apple Ads account; keyword autopilot bids move toward it from each keyword\'s next check, budgets from the next weekly review';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-autopilot set-target --adam-id 1668337467 --country US --target-cpp 18.50 --currency USD',
        '<%= config.bin %> asa budget-autopilot set-target --adam-id 1668337467 --country DE --target-cpp 16 --currency EUR --yes',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        'adam-id': Flags.integer({ description: 'Apple App Store ID (adam_id) of the app, from `asa apps list`', min: 1, required: true }),
        'country': Flags.string({
            description: 'Two-letter country code, e.g. US',
            parse: input => Promise.resolve(input).then((value) => {
                if (!COUNTRY_REGEX.test(value)) {
                    throw new Error('Country must be a two-letter code, e.g. US.');
                }

                return value.toUpperCase();
            }),
            required: true,
        }),
        'currency': Flags.string({
            description: 'Currency of the amount: the currency of your Apple Ads account, as `asa budget-autopilot candidates` shows it on the row; the backend refuses any other currency',
            options: CURRENCIES,
            required: true,
        }),
        'target-cpp': positiveDecimalFlag(
            'Target cost per paying user, in the currency of your Apple Ads account (nothing is converted)',
            { required: true },
        ),
    };

    async run(): Promise<AsaBudgetAutopilotClientTargetDTO> {
        const { flags } = await this.parse(AsaBudgetAutopilotSetTarget);
        const client = await createAsaClient(this);
        const { currency } = flags;

        const body = { currency, target_cpp: flags['target-cpp'] };
        const route = `/budget-autopilot/targets/${flags['adam-id']}/${flags.country}`;

        await confirmMutation(
            this,
            {
                body,
                method: 'PUT',
                path: `${route}/`,
                summary: `Set your own target of ${body.target_cpp} ${currency} per paying user for app ${flags['adam-id']} in ${flags.country}: keyword autopilot bids of this app and country move toward it from each keyword's next check, budgets from the next weekly review`,
            },
            flags.yes,
        );

        const { replayed, result } = await asaWrite<AsaBudgetAutopilotClientTargetDTO>(client, 'put', route, {
            body,
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));

        if (!replayed) {
            this.log(`Target set to ${result.target_cpp} ${result.currency}. Keyword bids follow it from their next check, budgets from the next weekly review.`);
        }

        printResponse(result, this.log.bind(this));

        return result;
    }
}
