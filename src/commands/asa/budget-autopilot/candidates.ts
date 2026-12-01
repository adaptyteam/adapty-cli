import { Command } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';

import type {
    AsaBudgetAutopilotCandidateCampaignDTO,
    AsaBudgetAutopilotCandidateRowDTO,
    AsaBudgetAutopilotCandidatesDTO,
} from '../../../lib/asa-schemas.js';

export default class AsaBudgetAutopilotCandidates extends Command {
    static override description
        = 'Show the recommended target cost per paying user for each app and country, and the campaigns the budget autopilot could manage; works before the company is connected and writes nothing';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-autopilot candidates',
        '<%= config.bin %> asa budget-autopilot candidates --json',
    ];

    async run(): Promise<AsaBudgetAutopilotCandidatesDTO> {
        await this.parse(AsaBudgetAutopilotCandidates);

        const client = await createAsaClient(this);

        const result = await client.get<AsaBudgetAutopilotCandidatesDTO>('/budget-autopilot/candidates');

        if (result.rows.length === 0 && result.campaigns.length === 0) {
            this.log('No apps or campaigns to show yet.');

            return result;
        }

        this.log(`Data complete through ${result.data_complete_through}.`);

        for (const row of result.rows) {
            this.log(this.rowLine(row));
        }

        if (result.campaigns.length > 0) {
            this.log('');
            this.log('Campaigns:');

            for (const campaign of result.campaigns) {
                this.log(this.campaignLine(campaign));
            }
        }

        return result;
    }

    private campaignLine(campaign: AsaBudgetAutopilotCandidateCampaignDTO): string {
        const name = campaign.campaign_name ?? campaign.campaign_id;
        const verdict = campaign.eligible ? 'eligible' : `not eligible (${campaign.skip_kind ?? 'no reason'})`;
        const excluded = campaign.excluded === null ? '' : `, excluded (${String(campaign.excluded.reason)})`;
        const currency = campaign.currency ?? '';
        const money = `spend ${campaign.spend ?? 'n/a'} ${currency}, paying users ${campaign.payers ?? 'n/a'}, cost per paying user ${campaign.cpp ?? 'n/a'} ${currency}`;

        return `  ${name} [${campaign.adam_id} ${campaign.country_or_region ?? '-'}]: ${verdict}${excluded}; ${money}`.replaceAll(/ +(?=[,;]|$)/g, '');
    }

    private rowLine(row: AsaBudgetAutopilotCandidateRowDTO): string {
        const target = row.target_cpp === null
            ? `no target (${row.target_cpp_reason ?? 'no reason'})`
            : `target ${row.target_cpp} USD`;

        const currency = row.currency ?? '';
        const observed = `${row.cpp ?? 'n/a'} ${currency}`.trimEnd();

        return `${row.adam_id} ${row.country_or_region}: ${target}; cost per paying user ${observed}; spend ${row.spend} ${currency}; paying users ${row.payers}; eligible campaigns ${row.eligible_campaign_count}; eligible keywords ${row.eligible_keyword_count}`;
    }
}
