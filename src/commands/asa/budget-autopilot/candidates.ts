import { Command, Flags } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';

import type {
    AsaBudgetAutopilotCandidateCampaignDTO,
    AsaBudgetAutopilotCandidateRowDTO,
    AsaBudgetAutopilotCandidatesDTO,
} from '../../../lib/asa-schemas.js';

const BACKEND_DEFAULT_CURRENCY = 'USD';
const COUNTRY_REGEX = /^[a-z]{2}$/i;

export default class AsaBudgetAutopilotCandidates extends Command {
    static override description
        = 'Show the estimated target cost per paying user for each app and country next to your own target, and the campaigns the budget autopilot could manage; amounts are in the currency of the row; works before the company is connected and writes nothing';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-autopilot candidates',
        '<%= config.bin %> asa budget-autopilot candidates --json',
        '<%= config.bin %> asa budget-autopilot candidates --adam-id 1668337467 --country US --no-campaigns',
    ];

    static override flags = {
        'adam-id': Flags.integer({ description: 'Keep only this Apple App Store ID (adam_id), from `asa apps list`', min: 1 }),
        'campaigns': Flags.boolean({ allowNo: true, description: 'Use --no-campaigns to leave out the campaigns list and get the app and country rows only' }),
        'country': Flags.string({
            description: 'Two-letter country code, e.g. US',
            parse: input => Promise.resolve(input).then((value) => {
                if (!COUNTRY_REGEX.test(value)) {
                    throw new Error('Country must be a two-letter code, e.g. US.');
                }

                return value.toUpperCase();
            }),
        }),
    };

    async run(): Promise<AsaBudgetAutopilotCandidatesDTO> {
        const { flags } = await this.parse(AsaBudgetAutopilotCandidates);

        // An allowNo boolean without a default stays undefined when unset, though oclif types it boolean
        const campaigns = flags.campaigns as boolean | undefined;
        const client = await createAsaClient(this);

        const result = await client.get<AsaBudgetAutopilotCandidatesDTO>('/budget-autopilot/candidates', {
            adam_id: flags['adam-id'] === undefined ? undefined : String(flags['adam-id']),
            country_or_region: flags.country,
            include_campaigns: campaigns === false ? 'false' : undefined,
        });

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
        const currency = campaign.currency ?? BACKEND_DEFAULT_CURRENCY;
        const money = `spend ${this.amount(campaign.spend, currency)}, paying users ${campaign.payers ?? 'n/a'}, cost per paying user ${this.amount(campaign.cpp, currency)}`;

        const reasons = campaign.mixed_roles_reasons ?? [];

        const mixed = campaign.mixed_roles === true
            ? `; mixed roles${reasons.length > 0 ? ` (${reasons.join(', ')})` : ''}: keywords with different jobs share this campaign`
            : '';

        return `  ${name} [${campaign.adam_id} ${campaign.country_or_region ?? '-'}]: ${verdict}${excluded}; ${money}${mixed}`;
    }

    private amount(value: null | string, currency: string): string {
        return value === null ? 'n/a' : `${value} ${currency}`.trimEnd();
    }

    private rowLine(row: AsaBudgetAutopilotCandidateRowDTO): string {
        const currency = row.currency ?? BACKEND_DEFAULT_CURRENCY;

        const estimated = row.target_cpp === null
            ? `no estimated target (${row.target_cpp_reason ?? 'no reason'})`
            : `estimated target ${this.amount(row.target_cpp, currency)}`;

        const own = row.client_target_cpp === null
            ? 'your target not set'
            : `your target ${this.amount(row.client_target_cpp, currency)}`;

        const target = `${estimated}; ${own}`;
        const observed = this.amount(row.cpp, currency);

        return `${row.adam_id} ${row.country_or_region}: ${target}; cost per paying user ${observed}; spend ${this.amount(row.spend, currency)}; paying users ${row.payers}; eligible campaigns ${row.eligible_campaign_count}; eligible keywords ${row.eligible_keyword_count}`;
    }
}
