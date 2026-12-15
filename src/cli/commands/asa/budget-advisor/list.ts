import { Flags } from '@oclif/core';

import { advisorConfidences, advisorKinds, advisorLiveStatuses } from '../../../../sdk/asa/index.js';
import { AsaCommand } from '../../../base/asa/index.js';
import { uuidParser } from '../../../input/uuid.js';
import { renderRecommendations } from '../../../views/asa/budget-advisor/recommendation.js';

import type { AdvisorRecommendations, ListInput } from '../../../../sdk/asa/index.js';

export default class AsaBudgetAdvisorList extends AsaCommand {
    static override description
        = 'List the live budget advisor recommendations of the company in the order of its screen: raises (add), moves '
            + 'from a weak campaign to a strong one (move), campaigns to check (check), campaigns too young to judge '
            + '(early); writes nothing';

    static override examples = [
        '<%= config.bin %> asa budget-advisor list',
        '<%= config.bin %> asa budget-advisor list --kind add --kind move --confidence high',
        '<%= config.bin %> asa budget-advisor list --adam-id 1668337467 --campaign-group UUID',
    ];

    static override flags = {
        'adam-id': Flags.integer({
            description: 'Keep only the recommendations of this app (Apple App Store ID, adam_id, from asa apps list)',
            min: 1,
        }),
        'campaign-group': Flags.string({
            description: 'Keep only the recommendations of this organization (UUID, the internal_id from asa orgs list)',
            parse: uuidParser('Invalid campaign group ID format. Run `adapty asa orgs list` to find it.'),
        }),
        'confidence': Flags.option({
            description: 'Keep only raises of this confidence; repeatable (only add has one)',
            multiple: true,
            options: advisorConfidences,
        })(),
        'kind': Flags.option({ description: 'Keep only this kind; repeatable', multiple: true, options: advisorKinds })(),
        'status': Flags.option({
            description: 'Keep only this status; repeatable; default all three (closed advice is in the journal)',
            multiple: true,
            options: advisorLiveStatuses,
        })(),
    };

    async run(): Promise<AdvisorRecommendations> {
        const { flags } = await this.parse(AsaBudgetAdvisorList);

        const input: ListInput = {
            adamId: flags['adam-id'],
            campaignGroupId: flags['campaign-group'],
            confidences: flags.confidence,
            kinds: flags.kind,
            statuses: flags.status,
        };

        const result = await this.asa.budgetAdvisor.list(input);

        this.render(result, renderRecommendations(Object.values(input).some(value => value !== undefined)));

        return result;
    }
}
