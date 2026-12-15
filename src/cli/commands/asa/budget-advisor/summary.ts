import { AsaCommand } from '../../../base/asa/index.js';
import { renderSummary, unavailableHistoryWarning } from '../../../views/asa/budget-advisor/summary.js';

import type { AdvisorSummary } from '../../../../sdk/asa/index.js';

export default class AsaBudgetAdvisorSummary extends AsaCommand {
    static override description
        = 'Show the latest daily summary of the budget advisor for the company: the period, the monthly revenue it expects '
            + 'from its advice, the live recommendations by kind and status, each app, and the client targets; writes nothing';

    static override examples = [
        '<%= config.bin %> asa budget-advisor summary',
        '<%= config.bin %> asa budget-advisor summary --json',
    ];

    async run(): Promise<AdvisorSummary> {
        await this.parse(AsaBudgetAdvisorSummary);

        const summary = await this.asa.budgetAdvisor.summary();

        this.render(summary, renderSummary);

        const warning = unavailableHistoryWarning(summary);

        if (warning !== undefined) {
            this.warn(warning);
        }

        return summary;
    }
}
