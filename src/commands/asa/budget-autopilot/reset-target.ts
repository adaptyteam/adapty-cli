import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';

export default class AsaBudgetAutopilotResetTarget extends Command {
    static override description
        = 'Drop your own target for one app and country: keyword autopilot bids return to the target each keyword was enrolled with from its next check, budgets to the estimated target from the next weekly review';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-autopilot reset-target --adam-id 1668337467 --country US',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        'adam-id': Flags.integer({ description: 'Apple App Store ID (adam_id) of the app, from `asa apps list`', min: 1, required: true }),
        'country': Flags.string({
            description: 'Two-letter country code, e.g. US',
            parse: input => Promise.resolve(input).then((value) => {
                if (!/^[a-z]{2}$/i.test(value)) {
                    throw new Error('Country must be a two-letter code, e.g. US.');
                }

                return value.toUpperCase();
            }),
            required: true,
        }),
    };

    async run(): Promise<{ adam_id: number; country_or_region: string; reset: true }> {
        const { flags } = await this.parse(AsaBudgetAutopilotResetTarget);
        const route = `/budget-autopilot/targets/${flags['adam-id']}/${flags.country}/reset`;

        await confirmMutation(
            this,
            {
                method: 'POST',
                path: `${route}/`,
                summary: `Drop your own target for app ${flags['adam-id']} in ${flags.country}: keyword autopilot bids return to each keyword's enrolled target from its next check, budgets to the estimated target from the next weekly review, and budgets already changed are not reverted`,
            },
            flags.yes,
        );

        const client = await createAsaClient(this);

        const { replayed } = await asaWrite<undefined>(client, 'post', route, {
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));
        this.log('Target reset. Keyword bids return to their enrolled targets from their next check, budgets to the estimated target from the next weekly review.');

        return { adam_id: flags['adam-id'], country_or_region: flags.country, reset: true };
    }
}
