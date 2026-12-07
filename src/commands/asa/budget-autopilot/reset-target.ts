import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';

export default class AsaBudgetAutopilotResetTarget extends Command {
    static override description
        = 'Return one app and country to the estimated target: your own target is dropped from the next weekly review';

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
                summary: `Return app ${flags['adam-id']} in ${flags.country} to the estimated target: your own target is dropped from the next weekly review, and budgets already changed are not reverted`,
            },
            flags.yes,
        );

        const client = await createAsaClient(this);

        const { replayed } = await asaWrite<undefined>(client, 'post', route, {
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));
        this.log('Target reset. The estimated target applies from the next weekly review.');

        return { adam_id: flags['adam-id'], country_or_region: flags.country, reset: true };
    }
}
