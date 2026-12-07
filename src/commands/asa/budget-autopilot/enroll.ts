import { Command } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { printResponse } from '../../../lib/output.js';

import type { AsaBudgetAutopilotStatusDTO } from '../../../lib/asa-schemas.js';

export default class AsaBudgetAutopilotEnroll extends Command {
    static override description
        = 'Connect the company to the budget autopilot in dry run: it plans changes and writes nothing to Apple Ads until you switch it to live with `update --mode live`';

    static override enableJsonFlag = true;
    static override examples = ['<%= config.bin %> asa budget-autopilot enroll'];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
    };

    async run(): Promise<AsaBudgetAutopilotStatusDTO> {
        const { flags } = await this.parse(AsaBudgetAutopilotEnroll);

        const client = await createAsaClient(this);
        const status = await client.get<AsaBudgetAutopilotStatusDTO>('/budget-autopilot/status');

        if (status.enrolled) {
            this.log('The company is already connected to the budget autopilot.');
            printResponse(status, this.log.bind(this));

            return status;
        }

        await confirmMutation(
            this,
            {
                method: 'POST',
                path: '/budget-autopilot/enrollment/',
                summary: 'Connect the company to the budget autopilot in dry run: it plans changes and writes nothing to Apple Ads',
            },
            flags.yes,
        );

        const { replayed, result } = await asaWrite<AsaBudgetAutopilotStatusDTO>(client, 'post', '/budget-autopilot/enrollment', {
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));

        if (!replayed) {
            this.log('Budget autopilot connected in dry run. Campaigns are picked at the next weekly run.');
        }

        printResponse(result, this.log.bind(this));

        return result;
    }
}
