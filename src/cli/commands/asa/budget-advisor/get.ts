import { AsaCommand, recommendationIdArg } from '../../../base/asa/index.js';
import { renderDetail } from '../../../views/asa/budget-advisor/recommendation.js';

import type { AdvisorDetail } from '../../../../sdk/asa/index.js';

export default class AsaBudgetAdvisorGet extends AsaCommand {
    static override args = { ...recommendationIdArg };

    static override description
        = 'Show one budget advisor recommendation: what it changes, why, what each variant is expected to bring, what else '
            + 'manages the budget, its last apply or dismissal and the results on day 3 and day 7, and for live advice the '
            + 'apply and dismiss commands with the version of the card (refreshed_at); writes nothing';

    static override examples = ['<%= config.bin %> asa budget-advisor get UUID'];

    async run(): Promise<AdvisorDetail> {
        const { args } = await this.parse(AsaBudgetAdvisorGet);
        const detail = await this.asa.budgetAdvisor.get(args.recommendation_id);

        this.render(detail, renderDetail);

        return detail;
    }
}
