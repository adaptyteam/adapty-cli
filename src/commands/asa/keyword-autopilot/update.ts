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
        = 'Turn the keyword autopilot on or off, or set the mode of one app or of every app (dry_run decides and logs but writes nothing to Apple Ads; live changes bids and can pause keywords; off leaves the app alone)';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa keyword-autopilot update --mode live --adam-id 1234567890',
        '<%= config.bin %> asa keyword-autopilot update --mode dry_run --all-apps',
        '<%= config.bin %> asa keyword-autopilot update --mode off --adam-id 1234567890',
        '<%= config.bin %> asa keyword-autopilot update --enable',
        '<%= config.bin %> asa keyword-autopilot update --disable',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        'adam-id': Flags.integer({
            dependsOn: ['mode'],
            description: 'Set the mode of this one app: its Apple App Store ID (adam_id), from `asa apps list`',
            exclusive: ['all-apps'],
            min: 1,
        }),
        'all-apps': Flags.boolean({ dependsOn: ['mode'], description: 'Set the mode of every app the keyword autopilot drives', exclusive: ['adam-id'] }),
        'disable': Flags.boolean({ description: 'Turn the keyword autopilot off; the modes of the apps are kept', exclusive: ['enable', 'mode'] }),
        'enable': Flags.boolean({ description: 'Turn the keyword autopilot on; the modes of the apps are kept', exclusive: ['disable', 'mode'] }),
        'mode': Flags.string({
            description: 'dry_run (decisions are logged, nothing is written to Apple Ads), live (changes bids and can pause keywords) or off (the autopilot leaves the app alone, targets and settings kept; dry_run or live turns it back on); set per app, with --adam-id or --all-apps',
            exclusive: ['enable', 'disable'],
            options: ['dry_run', 'live', 'off'],
        }),
    };

    async run(): Promise<AsaKeywordAutopilotSettingsDTO> {
        const { flags } = await this.parse(AsaKeywordAutopilotUpdate);

        if (!flags.enable && !flags.disable && flags.mode === undefined) {
            this.error('Nothing to change: pass --enable, --disable or --mode.', { exit: 2 });
        }

        if (flags.mode !== undefined && flags['adam-id'] === undefined && !flags['all-apps']) {
            this.error('The mode is set per app: pass --adam-id for one app or --all-apps for every app.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const status = await client.get<AsaKeywordAutopilotSettingsDTO>('/keyword-autopilot/status');

        let body: { dry_run: boolean; enabled?: boolean };
        let path: string;
        let summary: string;

        if (flags.mode === undefined) {
            body = { dry_run: status.dry_run, enabled: !flags.disable };

            if (body.enabled === status.enabled) {
                return this.nothingToChange(status);
            }

            path = '/keyword-autopilot/settings';
            summary = this.companySummaryFor(body.enabled === true, body.dry_run);
        } else {
            const adamId = flags['adam-id'];

            // Status modes are effective: an app reads dry_run while the autopilot is off, even with Live stored.
            const modes = adamId === undefined
                ? status.apps.map(app => app.mode)
                : [status.apps.find(app => app.adam_id === adamId)?.mode ?? 'dry_run'];

            if (flags.mode !== 'dry_run' && modes.every(mode => mode === flags.mode)) {
                return this.nothingToChange(status);
            }

            if (flags.mode === 'off') {
                // Off keeps the Live choice the status shows, so a later turn-on can restore it.
                body = { dry_run: !modes.every(mode => mode === 'live'), enabled: false };
            } else {
                body = { dry_run: flags.mode === 'dry_run' };

                if (modes.includes('off')) {
                    body.enabled = true;
                }
            }

            path = adamId === undefined ? '/keyword-autopilot/apps/settings' : `/keyword-autopilot/apps/${adamId}/settings`;
            summary = this.appSummaryFor(adamId, body, status.enabled);
        }

        if (!body.dry_run && body.enabled !== false) {
            if (!status.live_available) {
                this.error('Live mode is not available for this company right now.', { exit: 1 });
            }

            process.stderr.write(`${LIVE_WARNING}\n`);
        }

        await confirmMutation(this, { body, method: 'PUT', path: `${path}/`, summary }, flags.yes);

        const { replayed, result } = await asaWrite<AsaKeywordAutopilotSettingsDTO>(client, 'put', path, {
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

    private appSummaryFor(
        adamId: number | undefined,
        body: { dry_run: boolean; enabled?: boolean },
        enabled: boolean,
    ): string {
        const apps = adamId === undefined ? 'every app' : `app ${adamId}`;

        if (body.enabled === false) {
            return `Put ${apps} in Off: the keyword autopilot leaves it alone and changes no bids there; targets and settings are kept`;
        }

        const backOn = body.enabled ? '; an app in Off is turned back on' : '';

        if (body.dry_run) {
            return `Put ${apps} in dry run: the keyword autopilot decides and logs and writes nothing to Apple Ads for it${backOn}`;
        }

        const when = enabled ? '' : ' once the keyword autopilot is turned on';

        return `Put ${apps} in Live: the keyword autopilot writes its keyword bid changes and pauses to Apple Ads${when}${backOn}`;
    }

    private companySummaryFor(enabled: boolean, dryRun: boolean): string {
        if (!enabled) {
            return 'Turn the keyword autopilot off: bids stay as they are and keywords it paused stay paused';
        }

        return dryRun
            ? 'Turn the keyword autopilot on: every app is in dry run, nothing is written to Apple Ads'
            : 'Turn the keyword autopilot on: it writes keyword bid changes and pauses to Apple Ads for the apps in Live';
    }

    private nothingToChange(status: AsaKeywordAutopilotSettingsDTO): AsaKeywordAutopilotSettingsDTO {
        this.log('Nothing to change: the keyword autopilot is already set this way.');

        return status;
    }
}
