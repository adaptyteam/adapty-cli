import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { printResponse } from '../../../lib/output.js';

import type { AsaKeywordAutopilotSettingsDTO } from '../../../lib/asa-schemas.js';

const LIVE_WARNING
    = 'In Live the keyword autopilot writes to Apple Ads: it changes keyword bids at its runs and can pause keywords. It never resumes a keyword it paused.';

export default class AsaKeywordAutopilotUpdate extends Command {
    static override description
        = 'Turn the keyword autopilot on or off and choose its mode (dry_run decides and logs but writes nothing to Apple Ads; live changes bids and can pause keywords)';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa keyword-autopilot update --mode live',
        '<%= config.bin %> asa keyword-autopilot update --enable --mode dry_run',
        '<%= config.bin %> asa keyword-autopilot update --disable',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        disable: Flags.boolean({ description: 'Turn the keyword autopilot off; the mode is kept', exclusive: ['enable'] }),
        enable: Flags.boolean({ description: 'Turn the keyword autopilot on', exclusive: ['disable'] }),
        mode: Flags.string({
            description: 'dry_run (decisions are logged, nothing is written to Apple Ads) or live (changes bids and can pause keywords)',
            options: ['dry_run', 'live'],
        }),
    };

    async run(): Promise<AsaKeywordAutopilotSettingsDTO> {
        const { flags } = await this.parse(AsaKeywordAutopilotUpdate);

        if (!flags.enable && !flags.disable && flags.mode === undefined) {
            this.error('Nothing to change: pass --enable, --disable or --mode.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const status = await client.get<AsaKeywordAutopilotSettingsDTO>('/keyword-autopilot/status');

        const body = {
            dry_run: flags.mode === undefined ? status.dry_run : flags.mode === 'dry_run',
            enabled: flags.enable || (status.enabled && !flags.disable),
        };

        if (body.enabled === status.enabled && body.dry_run === status.dry_run) {
            this.log('Nothing to change: the keyword autopilot is already set this way.');

            return status;
        }

        if (body.enabled && !body.dry_run) {
            if (!status.live_available) {
                this.error('Live mode is not available for this company right now.', { exit: 1 });
            }

            process.stderr.write(`${LIVE_WARNING}\n`);
        }

        await confirmMutation(
            this,
            { body, method: 'PUT', path: '/keyword-autopilot/settings/', summary: this.summaryFor(body, status.enabled) },
            flags.yes,
        );

        const { replayed, result } = await asaWrite<AsaKeywordAutopilotSettingsDTO>(client, 'put', '/keyword-autopilot/settings', {
            body,
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));

        if (!replayed) {
            this.log('Keyword autopilot updated.');
        }

        printResponse(result, this.log.bind(this));

        return result;
    }

    private summaryFor(body: { dry_run: boolean; enabled: boolean }, wasEnabled: boolean): string {
        if (!body.enabled && !wasEnabled) {
            return `Set the stored mode to ${body.dry_run ? 'dry_run' : 'live'}: the keyword autopilot stays off and writes nothing to Apple Ads`;
        }

        if (!body.enabled) {
            return 'Turn the keyword autopilot off: bids stay as they are and keywords it paused stay paused';
        }

        return body.dry_run
            ? 'Run the keyword autopilot in dry run: it decides and logs and writes nothing to Apple Ads'
            : 'Run the keyword autopilot in Live: it writes keyword bid changes and pauses to Apple Ads';
    }
}
