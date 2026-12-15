import { Command } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';
import { printResponse } from '../../../lib/output.js';

import type { AsaKeywordAutopilotSettingsDTO } from '../../../lib/asa-schemas.js';

export default class AsaKeywordAutopilotStatus extends Command {
    static override description
        = 'Show whether the keyword autopilot is on and the effective mode of each app (dry_run writes nothing to Apple Ads, live changes bids and can pause keywords, off leaves the app alone)';

    static override enableJsonFlag = true;
    static override examples = ['<%= config.bin %> asa keyword-autopilot status'];

    async run(): Promise<AsaKeywordAutopilotSettingsDTO> {
        await this.parse(AsaKeywordAutopilotStatus);

        const client = await createAsaClient(this);
        const result = await client.get<AsaKeywordAutopilotSettingsDTO>('/keyword-autopilot/status');

        printResponse(result, this.log.bind(this));

        return result;
    }
}
