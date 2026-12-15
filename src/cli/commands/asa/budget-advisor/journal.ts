import { Flags } from '@oclif/core';

import {
    advisorActionTypes,
    followupIds,
    JOURNAL_PAGE_SIZE_DEFAULT,
    JOURNAL_PAGE_SIZE_MAX,
    validateJournal,
    withFollowups,
} from '../../../../sdk/asa/index.js';
import { ApiError } from '../../../../sdk/core/errors.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AsaCommand } from '../../../base/asa/index.js';
import { dateParser } from '../../../input/period.js';
import { uuidParser } from '../../../input/uuid.js';
import { renderJournal } from '../../../views/asa/budget-advisor/journal.js';

import type { AdvisorDetail, JournalInput, JournalPage, JournalRow } from '../../../../sdk/asa/index.js';

// Follow-up reads share the per-company read budget (120/min) with every other asa read
const FOLLOWUP_READS_IN_FLIGHT = 4;

type JournalResult = JournalPage & { data: JournalRow[] };

export default class AsaBudgetAdvisorJournal extends AsaCommand {
    static override description
        = 'Show the budget advisor journal, newest first: applies and dismissals with who did them, from where, the variant '
            + 'and the budgets before and after, and the end of the advisor rules; --followups adds what the campaigns did '
            + 'on day 3 and day 7';

    static override examples = [
        '<%= config.bin %> asa budget-advisor journal',
        '<%= config.bin %> asa budget-advisor journal --followups --date-from 2026-12-01',
        '<%= config.bin %> asa budget-advisor journal --action-type apply --campaign UUID',
    ];

    static override flags = {
        'action-type': Flags.option({
            description: 'Keep only this type of row; repeatable',
            multiple: true,
            options: advisorActionTypes,
        })(),
        'campaign': Flags.string({
            description: 'Keep only rows of this campaign, as the one that gives or the one that receives '
                + '(UUID, the internal_id from asa campaigns list)',
            parse: uuidParser('Invalid campaign ID format. Run `adapty asa campaigns list` to find it.'),
        }),
        'date-from': Flags.string({ description: 'First UTC day of the rows (YYYY-MM-DD)', parse: dateParser }),
        'date-to': Flags.string({ description: 'Last UTC day of the rows (YYYY-MM-DD)', parse: dateParser }),
        'followups': Flags.boolean({
            description: 'Add the day-3 and day-7 results of each raise or move on the page: one more read per recommendation',
        }),
        'page': Flags.integer({ default: 1, description: 'Page number', min: 1 }),
        'page-size': Flags.integer({
            default: JOURNAL_PAGE_SIZE_DEFAULT,
            description: `Rows per page (max ${JOURNAL_PAGE_SIZE_MAX})`,
            max: JOURNAL_PAGE_SIZE_MAX,
            min: 1,
        }),
    };

    async run(): Promise<JournalResult> {
        const { flags } = await this.parse(AsaBudgetAdvisorJournal);

        const input: JournalInput = {
            actionTypes: flags['action-type'],
            campaignId: flags.campaign,
            dateFrom: flags['date-from'],
            dateTo: flags['date-to'],
            page: flags.page,
            pageSize: flags['page-size'],
        };

        // Before the token: a wrong day or an inverted range is exit 2 whether or not the user is logged in
        assertValid(validateJournal(input));

        const page = await this.asa.budgetAdvisor.journal(input);

        const details = flags.followups
            ? await this.readDetails(followupIds(page.data))
            : new Map<string, AdvisorDetail>();

        const rows = page.data.map(row => withFollowups(row, details.get(row.recommendation_id)));
        const result: JournalResult = { ...page, data: rows };

        this.render(result, renderJournal(details, flags.page));

        return result;
    }

    /** One read per raise or move on the page: the follow-ups live on the recommendation, not on the journal row. */
    private async readDetails(ids: readonly string[]): Promise<Map<string, AdvisorDetail>> {
        const details = new Map<string, AdvisorDetail>();

        for (let start = 0; start < ids.length; start += FOLLOWUP_READS_IN_FLIGHT) {
            const batch = ids.slice(start, start + FOLLOWUP_READS_IN_FLIGHT);

            const read = await Promise.all(batch.map(async (id) => {
                try {
                    return await this.asa.budgetAdvisor.get(id);
                } catch (error) {
                    // A recommendation the caller may no longer read keeps its row without follow-ups
                    if (error instanceof ApiError && error.status === 404) {
                        return undefined;
                    }

                    throw error;
                }
            }));

            for (const detail of read) {
                if (detail !== undefined) {
                    details.set(detail.recommendation.recommendation_id, detail);
                }
            }
        }

        return details;
    }
}
