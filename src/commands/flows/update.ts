import { Args, Command, Flags } from '@oclif/core';

import { appIdFlag } from '../../cli/input/app.js';
import { labelWriteFlag } from '../../cli/input/label.js';
import { createAuthenticatedClient } from '../../lib/client-from-config.js';
import { isValidUuid } from '../../lib/flags.js';
import { printResponse } from '../../lib/output.js';

import type { FlowDTO, FlowWriteRequestDTO } from '../../lib/api-schemas.js';

export default class FlowsUpdate extends Command {
    static override args = {
        flow_id: Args.string({ description: 'Flow ID (UUID)', required: true }),
    };

    static override summary = 'Rename a flow, or set or remove its label';
    static override description = [
        'Give --name, --label, or both. A flag that is not given keeps its value.',
        '--label null removes the label. With only --label, only the label changes.',
    ].join('\n');

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> flows update --app UUID 550e8400-e29b-41d4-a716-446655440000 --name "Onboarding v2"',
        '<%= config.bin %> flows update --app UUID 550e8400-e29b-41d4-a716-446655440000 --label spring.promo',
        '<%= config.bin %> flows update --app UUID 550e8400-e29b-41d4-a716-446655440000 --label null',
    ];

    static override flags = {
        ...appIdFlag,
        ...labelWriteFlag,
        name: Flags.string({ description: 'New flow name' }),
    };

    async run(): Promise<FlowDTO> {
        const { args, flags } = await this.parse(FlowsUpdate);

        if (!isValidUuid(args.flow_id)) {
            this.error('Invalid flow ID format.', { exit: 2 });
        }

        if (flags.name === undefined && flags.label === undefined) {
            this.error('Nothing to update. Give --name, --label, or both.', { exit: 2 });
        }

        const client = await createAuthenticatedClient(this.config);
        const path = `/apps/${flags.app}/flows/${args.flow_id}/`;
        let result: FlowDTO;

        if (flags.name === undefined) {
            result = await client.put<FlowDTO>(`${path}label/`, { label: flags.label });
        } else {
            const body: FlowWriteRequestDTO = flags.label === undefined
                ? { name: flags.name }
                : { label: flags.label, name: flags.name };

            result = await client.put<FlowDTO>(path, body);
        }

        this.log('Flow updated!');
        printResponse(result, this.log.bind(this));

        return result;
    }
}
