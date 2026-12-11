import { describeLeg, followupLines } from './format.js';

import type { AdvisorAction, AdvisorDetail, JournalPage, JournalRow } from '../../../../sdk/asa/index.js';

const ACTION_NOTES: Record<string, string> = {
    human_takeover: 'a person changed the budget; the advisor rules on the campaign were switched off',
    rules_closed: 'the advisor rules of the apply ended',
};

const rowLines = (row: AdvisorAction, detail: AdvisorDetail | undefined): string[] => {
    const variant = row.variant === null ? '' : `, variant ${row.variant}`;
    const note = ACTION_NOTES[row.action_type];

    return [
        `${row.created_at ?? 'n/a'}  ${row.action_type}  ${row.status}  via ${row.via}`,
        `  Recommendation: ${row.recommendation_id} (${row.kind}${variant})`,
        ...(note === undefined ? [] : [`  ${note}`]),
        ...row.legs.map(leg => `  ${describeLeg(detail?.recommendation, leg)}`),
        ...(row.rules.length > 0 ? [`  Rules: ${row.rules.map(rule => `${rule.role} until ${rule.ends_on}`).join(', ')}`] : []),
        ...(row.reason === null ? [] : [`  Reason: ${row.reason}${row.comment === null ? '' : `: ${row.comment}`}`]),
        ...(row.error_code === null ? [] : [`  Error: ${row.error_code}`]),
    ];
};

/**
 * The view of `journal`: the rows, newest first, each recommendation's follow-ups once under its newest row on the
 * page, and where the page stands. `details` holds the recommendations read for their follow-ups.
 */
export const renderJournal = (details: ReadonlyMap<string, AdvisorDetail>, pageNumber: number) =>
    (page: JournalPage & { data: JournalRow[] }): string => {
        if (page.data.length === 0) {
            return pageNumber > 1 ? 'No more rows.' : 'No journal rows match.';
        }

        const shown = new Set<string>();

        const blocks = page.data.map((row) => {
            const detail = details.get(row.recommendation_id);
            const lines = rowLines(row, detail);

            if (detail !== undefined && !shown.has(row.recommendation_id)) {
                shown.add(row.recommendation_id);

                const card = detail.recommendation.card;

                lines.push(...[...followupLines('Day 3', detail.followup_3d, card), ...followupLines('Day 7', detail.followup_7d, card)]
                    .map(line => `  ${line}`));
            }

            return lines.join('\n');
        });

        const { pagination } = page.meta;

        return [blocks.join('\n---\n'), '', `Page ${pagination.page} of ${pagination.pages} (${pagination.count} total)`].join('\n');
    };
