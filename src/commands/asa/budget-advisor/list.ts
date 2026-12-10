import { Command, Flags } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';
import {
    BUDGET_ADVISOR_CONFIDENCES,
    BUDGET_ADVISOR_KINDS,
    BUDGET_ADVISOR_LIVE_STATUSES,
    describeAdvisorRecommendation,
} from '../../../lib/asa-flags.js';
import { isValidUuid } from '../../../lib/flags.js';

import type { AsaBudgetAdvisorRecommendationsDTO } from '../../../lib/asa-schemas.js';

export default class AsaBudgetAdvisorList extends Command {
    static override description
        = 'List the live budget advisor recommendations of the company in the order of its screen: raises (add), moves from a weak campaign to a strong one (move), campaigns to check (check), campaigns too young to judge (early); writes nothing';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-advisor list',
        '<%= config.bin %> asa budget-advisor list --kind add --kind move --confidence high',
        '<%= config.bin %> asa budget-advisor list --adam-id 1668337467 --campaign-group UUID',
    ];

    static override flags = {
        'adam-id': Flags.integer({ description: 'Keep only the recommendations of this app (Apple App Store ID, adam_id, from asa apps list)', min: 1 }),
        'campaign-group': Flags.string({ description: 'Keep only the recommendations of this organization (UUID, the internal_id from asa orgs list)' }),
        'confidence': Flags.string({
            description: 'Keep only raises of this confidence; repeatable (only add has one)',
            multiple: true,
            options: BUDGET_ADVISOR_CONFIDENCES,
        }),
        'kind': Flags.string({ description: 'Keep only this kind; repeatable', multiple: true, options: BUDGET_ADVISOR_KINDS }),
        'status': Flags.string({
            description: 'Keep only this status; repeatable; default all three (closed advice is in the journal)',
            multiple: true,
            options: BUDGET_ADVISOR_LIVE_STATUSES,
        }),
    };

    async run(): Promise<AsaBudgetAdvisorRecommendationsDTO> {
        const { flags } = await this.parse(AsaBudgetAdvisorList);

        if (flags['campaign-group'] !== undefined && !isValidUuid(flags['campaign-group'])) {
            this.error('Invalid campaign group ID format. Run `adapty asa orgs list` to find it.', { exit: 2 });
        }

        const body: Record<string, unknown> = {
            adam_id: flags['adam-id'],
            campaign_group_id: flags['campaign-group'],
            confidences: flags.confidence,
            kinds: flags.kind,
            statuses: flags.status,
        };

        const client = await createAsaClient(this);

        const result = await client.post<AsaBudgetAdvisorRecommendationsDTO>(
            '/budget-advisor/recommendations',
            Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)),
        );

        const log = this.log.bind(this);

        if (result.data.length === 0) {
            const filtered = Object.values(body).some(value => value !== undefined);
            log(filtered ? 'No live recommendations match these filters.' : 'No live recommendations. See the state: adapty asa budget-advisor summary');

            return result;
        }

        for (const [i, recommendation] of result.data.entries()) {
            if (i > 0) {
                log('---');
            }

            for (const line of describeAdvisorRecommendation(recommendation)) {
                log(line);
            }
        }

        log('');
        log(`Shown: ${result.data.length}. Reasons and follow-ups: adapty asa budget-advisor get <recommendation-id>`);

        return result;
    }
}
