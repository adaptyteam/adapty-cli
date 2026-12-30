import { Command, Flags } from '@oclif/core';

import { appIdFlag } from '../../cli/input/app.js';
import { labelWriteFlag } from '../../cli/input/label.js';
import { createAuthenticatedClient } from '../../lib/client-from-config.js';
import { printResponse } from '../../lib/output.js';

import type { FlowDTO, FlowWriteRequestDTO } from '../../lib/api-schemas.js';

export default class FlowsCreate extends Command {
    static override description = 'Create a flow (row only — write its config with `flows config update`)';
    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> flows create --app UUID --name "Onboarding"',
        '<%= config.bin %> flows create --app UUID --name "Onboarding DE" --label spring.promo',
    ];

    static override flags = {
        ...appIdFlag,
        ...labelWriteFlag,
        name: Flags.string({ description: 'Flow name', required: true }),
    };

    async run(): Promise<FlowDTO> {
        const { flags } = await this.parse(FlowsCreate);
        const client = await createAuthenticatedClient(this.config);

        const body: FlowWriteRequestDTO = flags.label === undefined
            ? { name: flags.name }
            : { label: flags.label, name: flags.name };

        const result = await client.post<FlowDTO>(`/apps/${flags.app}/flows`, body);

        this.log('Flow created!');
        printResponse(result, this.log.bind(this));

        return result;
    }
}
