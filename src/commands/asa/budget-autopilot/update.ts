import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { printResponse } from '../../../lib/output.js';

import type { ApiClient } from '../../../lib/api-client.js';
import type { AsaBudgetAutopilotFrontsDTO, AsaBudgetAutopilotStatusDTO } from '../../../lib/asa-schemas.js';

const PREVIEW_MAX_LINES = 20;

const LIVE_WARNING
    = 'In Live the budget autopilot writes to Apple Ads: its weekly run changes campaign daily budgets, and its spend guard can pause campaigns. It never resumes a campaign it paused and never changes bids.';

export default class AsaBudgetAutopilotUpdate extends Command {
    static override description
        = 'Turn the budget autopilot on or off, or set the mode of one app or of every app (dry_run plans and writes nothing to Apple Ads, the dashboard calls it Preview; live writes budget changes and pauses; off leaves the app alone)';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-autopilot update --mode live --adam-id 1234567890',
        '<%= config.bin %> asa budget-autopilot update --mode dry_run --all-apps',
        '<%= config.bin %> asa budget-autopilot update --mode off --adam-id 1234567890',
        '<%= config.bin %> asa budget-autopilot update --enable',
        '<%= config.bin %> asa budget-autopilot update --disable',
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
        'all-apps': Flags.boolean({ dependsOn: ['mode'], description: 'Set the mode of every app the budget autopilot drives', exclusive: ['adam-id'] }),
        'disable': Flags.boolean({ description: 'Turn the budget autopilot off; the modes of the apps are kept', exclusive: ['enable', 'mode'] }),
        'enable': Flags.boolean({ description: 'Turn the budget autopilot on; the modes of the apps are kept', exclusive: ['disable', 'mode'] }),
        'mode': Flags.string({
            description: 'dry_run (plan only, nothing is written to Apple Ads), live (writes budget changes and pauses) or off (the autopilot leaves the app alone: its campaigns are not moved nor used as donors or receivers, targets and settings kept; dry_run or live turns it back on); set per app, with --adam-id or --all-apps',
            exclusive: ['enable', 'disable'],
            options: ['dry_run', 'live', 'off'],
        }),
    };

    async run(): Promise<AsaBudgetAutopilotStatusDTO> {
        const { flags } = await this.parse(AsaBudgetAutopilotUpdate);

        if (!flags.enable && !flags.disable && flags.mode === undefined) {
            this.error('Nothing to change: pass --enable, --disable or --mode.', { exit: 2 });
        }

        if (flags.mode !== undefined && flags['adam-id'] === undefined && !flags['all-apps']) {
            this.error('The mode is set per app: pass --adam-id for one app or --all-apps for every app.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const status = await client.get<AsaBudgetAutopilotStatusDTO>('/budget-autopilot/status');

        if (!status.enrolled) {
            this.error('The company is not connected to the budget autopilot, so there is nothing to update. Run `adapty asa budget-autopilot enroll` first.', { exit: 1 });
        }

        const adamId = flags['adam-id'];
        let body: { dry_run: boolean; enabled?: boolean };
        let path: string;
        let summary: string;
        let previewHeading: string;
        let companyEnabled: boolean;

        if (flags.mode === undefined) {
            body = { dry_run: status.dry_run, enabled: !flags.disable };

            if (body.enabled === status.enabled) {
                return this.nothingToChange(status);
            }

            path = '/budget-autopilot/settings';
            summary = this.companySummaryFor(body.enabled === true, body.dry_run);
            // While the autopilot is off, the status shows no app in Live, so the stored Live apps are unknown here.
            previewHeading = 'Campaigns that go live if their app is in Live:';
            companyEnabled = body.enabled === true;
        } else {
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

            path = adamId === undefined ? '/budget-autopilot/apps/settings' : `/budget-autopilot/apps/${adamId}/settings`;
            summary = this.appSummaryFor(adamId, body, status.enabled);
            previewHeading = 'Campaigns that go live:';
            companyEnabled = status.enabled;
        }

        if (!body.dry_run && body.enabled !== false) {
            if (!status.live_available) {
                this.error('Live mode is not available for this company right now.', { exit: 1 });
            }

            if (companyEnabled) {
                await this.previewLive(client, previewHeading, adamId);
            }
        }

        await confirmMutation(this, { body, method: 'PUT', path: `${path}/`, summary }, flags.yes);

        const { replayed, result } = await asaWrite<AsaBudgetAutopilotStatusDTO>(client, 'put', path, {
            body,
            idempotencyKey: flags['idempotency-key'],
        });

        noteReplay(replayed, this.log.bind(this));

        if (!replayed) {
            this.log('Budget autopilot updated.');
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
            return `Put ${apps} in Off: the budget autopilot leaves it alone, its campaigns are not moved nor used as donors or receivers; targets and settings are kept`;
        }

        const backOn = body.enabled ? '; an app in Off is turned back on' : '';

        if (body.dry_run) {
            return `Put ${apps} in dry run: the budget autopilot plans changes and writes nothing to Apple Ads for it${backOn}`;
        }

        const when = enabled ? '' : ' once the budget autopilot is turned on';

        return `Put ${apps} in Live: the budget autopilot writes its budget changes and campaign pauses to Apple Ads${when}${backOn}`;
    }

    private companySummaryFor(enabled: boolean, dryRun: boolean): string {
        if (!enabled) {
            return 'Turn the budget autopilot off: budgets stay as they are and campaigns it paused stay paused';
        }

        return dryRun
            ? 'Turn the budget autopilot on: every app is in dry run, it plans changes and writes nothing to Apple Ads'
            : 'Turn the budget autopilot on: it writes budget changes and campaign pauses to Apple Ads for the apps in Live';
    }

    private nothingToChange(status: AsaBudgetAutopilotStatusDTO): AsaBudgetAutopilotStatusDTO {
        this.log('Nothing to change: the budget autopilot is already set this way.');

        return status;
    }

    private async previewLive(client: ApiClient, heading: string, adamId: number | undefined): Promise<void> {
        const { items } = await client.get<AsaBudgetAutopilotFrontsDTO>('/budget-autopilot/fronts');

        const managed = items.filter(item =>
            item.excluded === null && (adamId === undefined || item.adam_id === adamId));

        const lines: string[] = [];

        if (managed.length === 0) {
            lines.push('No campaigns are managed yet: the first weekly run decides which ones are.');
        } else {
            lines.push(heading);

            for (const item of managed.slice(0, PREVIEW_MAX_LINES)) {
                const budget = item.monthly_budget === null ? '' : `, ${item.monthly_budget}${item.currency === null ? '' : ` ${item.currency}`} a month`;
                lines.push(`  ${item.campaign_name ?? item.campaign_id}, ${item.country_or_region ?? 'no country'}${budget}`);
            }

            if (managed.length > PREVIEW_MAX_LINES) {
                lines.push(`  and ${managed.length - PREVIEW_MAX_LINES} more`);
            }
        }

        lines.push(LIVE_WARNING);
        process.stderr.write(`${lines.join('\n')}\n`);
    }
}
