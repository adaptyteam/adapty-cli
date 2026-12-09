import { Args, Command } from '@oclif/core';

import { appIdFlag } from '../../../cli/input/app.js';
import { writeWarning } from '../../../cli/output/warning.js';
import { heavyFlowWarning } from '../../../cli/views/flow-size.js';
import { createAuthenticatedClient } from '../../../lib/client-from-config.js';
import { isValidUuid } from '../../../lib/flags.js';
import { printResponse } from '../../../lib/output.js';

import type { FlowConfigDTO } from '../../../lib/api-schemas.js';

export default class FlowsConfigGet extends Command {
    static override args = {
        flow_id: Args.string({ description: 'Flow ID (UUID)', required: true }),
    };

    static override description
        = 'Read the flow builder config (404 until the config has been written at least once). '
            + 'On a failed publish, `publication_status`, `transform_error` and `publication_error` show why. '
            + 'The version read has `config_size`, its download size measured at the publish, while it is the live '
            + 'version: a warning on stderr says when it is heavy. After an edit the version read is the new draft, '
            + 'so for the live version read `adapty flows versions list`.';

    static override enableJsonFlag = true;
    static override examples = ['<%= config.bin %> flows config get --app UUID 550e8400-e29b-41d4-a716-446655440000'];
    static override flags = {
        ...appIdFlag,
    };

    async run(): Promise<FlowConfigDTO> {
        const { args, flags } = await this.parse(FlowsConfigGet);

        if (!isValidUuid(args.flow_id)) {
            this.error('Invalid flow ID format.', { exit: 2 });
        }

        const client = await createAuthenticatedClient(this.config);
        const result = await client.get<FlowConfigDTO>(`/apps/${flags.app}/flows/${args.flow_id}/config`);

        printResponse(result, this.log.bind(this));

        // Only while the version read is the one users download: a draft measured by a failed publish is
        // downloaded by nobody. --json has `config_size` instead of the line.
        const warning = result.status === 'published' && !this.jsonEnabled()
            ? heavyFlowWarning(result.config_size)
            : undefined;

        if (warning !== undefined) {
            writeWarning(warning);
        }

        return result;
    }
}
