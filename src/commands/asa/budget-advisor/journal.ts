import { Command, Flags } from '@oclif/core';

import { createAsaClient, fetchBudgetAdvisorRecommendation } from '../../../lib/asa-client.js';
import {
    BUDGET_ADVISOR_ACTION_TYPES,
    describeAdvisorFollowup,
    describeAdvisorLeg,
    isRealDay,
} from '../../../lib/asa-flags.js';
import { ApiError } from '../../../lib/errors.js';
import { isValidUuid } from '../../../lib/flags.js';

import type { ApiClient } from '../../../lib/api-client.js';
import type {
    AsaBudgetAdvisorActionDTO,
    AsaBudgetAdvisorJournalRowDTO,
    AsaBudgetAdvisorRecommendationDetailDTO,
} from '../../../lib/asa-schemas.js';
import type { PaginatedResponse } from '../../../lib/flags.js';

type Detail = AsaBudgetAdvisorRecommendationDetailDTO;

// Follow-up reads share the per-company read budget (120/min) with every other asa read
const FOLLOWUP_READS_IN_FLIGHT = 4;

/** A row with the follow-ups of its recommendation when they were read (null until written), else as it came. */
function withFollowups(row: AsaBudgetAdvisorActionDTO, detail: Detail | undefined): AsaBudgetAdvisorJournalRowDTO {
    if (detail === undefined) {
        return row;
    }

    return { ...row, followup_3d: detail.followup_3d ?? null, followup_7d: detail.followup_7d ?? null };
}

const ACTION_NOTES: Record<string, string> = {
    human_takeover: 'a person changed the budget; the advisor rules on the campaign were switched off',
    rules_closed: 'the advisor rules of the apply ended',
};

// eslint-disable-next-line @typescript-eslint/require-await -- oclif parse functions are async
async function parseDay(input: string): Promise<string> {
    if (!isRealDay(input)) {
        throw new Error('Dates must be real days written as YYYY-MM-DD.');
    }

    return input;
}

export default class AsaBudgetAdvisorJournal extends Command {
    static override description
        = 'Show the budget advisor journal, newest first: applies and dismissals with who did them, from where, the variant and the budgets before and after, and the end of the advisor rules; --followups adds what the campaigns did on day 3 and day 7';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-advisor journal',
        '<%= config.bin %> asa budget-advisor journal --followups --date-from 2026-12-01',
        '<%= config.bin %> asa budget-advisor journal --action-type apply --campaign UUID',
    ];

    static override flags = {
        'action-type': Flags.string({ description: 'Keep only this type of row; repeatable', multiple: true, options: BUDGET_ADVISOR_ACTION_TYPES }),
        'campaign': Flags.string({ description: 'Keep only rows of this campaign, as the one that gives or the one that receives (UUID, the internal_id from asa campaigns list)' }),
        'date-from': Flags.string({ description: 'First UTC day of the rows (YYYY-MM-DD)', parse: parseDay }),
        'date-to': Flags.string({ description: 'Last UTC day of the rows (YYYY-MM-DD)', parse: parseDay }),
        'followups': Flags.boolean({
            description: 'Add the day-3 and day-7 results of each raise or move on the page: one more read per recommendation',
        }),
        'page': Flags.integer({ default: 1, description: 'Page number', min: 1 }),
        'page-size': Flags.integer({ default: 50, description: 'Rows per page (max 200)', max: 200, min: 1 }),
    };

    async run(): Promise<PaginatedResponse<AsaBudgetAdvisorJournalRowDTO>> {
        const { flags } = await this.parse(AsaBudgetAdvisorJournal);

        if (flags.campaign !== undefined && !isValidUuid(flags.campaign)) {
            this.error('Invalid campaign ID format. Run `adapty asa campaigns list` to find it.', { exit: 2 });
        }

        if (flags['date-from'] !== undefined && flags['date-to'] !== undefined && flags['date-from'] > flags['date-to']) {
            this.error('--date-from must not be after --date-to.', { exit: 2 });
        }

        const body = {
            action_types: flags['action-type'],
            campaign_internal_id: flags.campaign,
            date_from: flags['date-from'],
            date_to: flags['date-to'],
            pagination: { number: flags.page, size: flags['page-size'] },
        };

        const client = await createAsaClient(this);

        const page = await client.post<PaginatedResponse<AsaBudgetAdvisorActionDTO>>(
            '/budget-advisor/journal',
            Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)),
        );

        const details = flags.followups ? await this.readFollowups(client, page.data) : new Map<string, Detail>();
        const rows = page.data.map(row => withFollowups(row, details.get(row.recommendation_id)));

        const result = { ...page, data: rows };
        const log = this.log.bind(this);

        if (rows.length === 0) {
            log(flags.page > 1 ? 'No more rows.' : 'No journal rows match.');

            return result;
        }

        const shown = new Set<string>();

        for (const [i, row] of rows.entries()) {
            if (i > 0) {
                log('---');
            }

            const detail = details.get(row.recommendation_id);

            for (const line of this.describe(row, detail)) {
                log(line);
            }

            // The follow-ups belong to the recommendation: print them once, under its newest row on the page
            if (detail !== undefined && !shown.has(row.recommendation_id)) {
                shown.add(row.recommendation_id);

                for (const line of [
                    ...describeAdvisorFollowup('Day 3', detail.followup_3d, detail.recommendation.card),
                    ...describeAdvisorFollowup('Day 7', detail.followup_7d, detail.recommendation.card),
                ]) {
                    log(`  ${line}`);
                }
            }
        }

        const { pagination } = page.meta;
        log('');
        log(`Page ${pagination.page} of ${pagination.pages} (${pagination.count} total)`);

        return result;
    }

    private describe(row: AsaBudgetAdvisorActionDTO, detail: Detail | undefined): string[] {
        const lines = [`${row.created_at ?? 'n/a'}  ${row.action_type}  ${row.status}  via ${row.via}`];
        const variant = row.variant === null ? '' : `, variant ${row.variant}`;

        lines.push(`  Recommendation: ${row.recommendation_id} (${row.kind}${variant})`);

        const note = ACTION_NOTES[row.action_type];

        if (note !== undefined) {
            lines.push(`  ${note}`);
        }

        for (const leg of row.legs) {
            lines.push(`  ${describeAdvisorLeg(detail?.recommendation, leg)}`);
        }

        if (row.rules.length > 0) {
            lines.push(`  Rules: ${row.rules.map(rule => `${rule.role} until ${rule.ends_on}`).join(', ')}`);
        }

        if (row.reason !== null) {
            lines.push(`  Reason: ${row.reason}${row.comment === null ? '' : `: ${row.comment}`}`);
        }

        if (row.error_code !== null) {
            lines.push(`  Error: ${row.error_code}`);
        }

        return lines;
    }

    /** One read per raise or move on the page: the follow-ups live on the recommendation, not on the journal row. */
    private async readFollowups(
        client: ApiClient,
        rows: AsaBudgetAdvisorActionDTO[],
    ): Promise<Map<string, Detail>> {
        const ids = [...new Set(rows.filter(row => row.kind === 'add' || row.kind === 'move').map(row => row.recommendation_id))];
        const details = new Map<string, Detail>();

        for (let start = 0; start < ids.length; start += FOLLOWUP_READS_IN_FLIGHT) {
            const batch = ids.slice(start, start + FOLLOWUP_READS_IN_FLIGHT);

            const read = await Promise.all(batch.map(async (id) => {
                try {
                    return await fetchBudgetAdvisorRecommendation(client, id);
                } catch (error) {
                    // A recommendation the caller may no longer read keeps its row without follow-ups
                    if (error instanceof ApiError && error.statusCode === 404) {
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
