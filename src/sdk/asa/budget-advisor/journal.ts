import { isIsoDate, validateDayRange } from '../../core/dates.js';

import type { AdvisorAction, AdvisorDetail, AdvisorFollowup } from './model.js';
import type { Issue } from '../../core/errors.js';

export const advisorActionTypes = ['apply', 'dismiss', 'human_takeover', 'rules_closed'] as const;
export const JOURNAL_PAGE_SIZE_DEFAULT = 50;
export const JOURNAL_PAGE_SIZE_MAX = 200;

export type AdvisorActionType = (typeof advisorActionTypes)[number];

export type JournalInput = {
    actionTypes?: readonly AdvisorActionType[] | undefined;
    /** A campaign as the one that gives or the one that receives. */
    campaignId?: string | undefined;
    /** UTC days of the rows, inclusive. */
    dateFrom?: string | undefined;
    dateTo?: string | undefined;
    page: number;
    pageSize: number;
};

export type JournalPage = {
    data: AdvisorAction[];
    meta: { pagination: { count: number; page: number; pages: number } };
};

/** A journal row with the follow-ups of its recommendation, `null` until written, when the caller read them. */
export type JournalRow = AdvisorAction & {
    followup_3d?: AdvisorFollowup | null;
    followup_7d?: AdvisorFollowup | null;
};

export const validateJournal = (input: JournalInput): Issue[] => {
    const issues: Issue[] = [];
    const { dateFrom, dateTo } = input;

    if (dateFrom !== undefined && dateTo !== undefined) {
        issues.push(...validateDayRange(dateFrom, dateTo, { from: 'dateFrom', to: 'dateTo' }));
    } else {
        for (const [path, day] of [['dateFrom', dateFrom], ['dateTo', dateTo]] as const) {
            if (day !== undefined && !isIsoDate(day)) {
                issues.push({ message: 'must be a date in YYYY-MM-DD form', path });
            }
        }
    }

    if (!Number.isInteger(input.page) || input.page < 1) {
        issues.push({ message: 'must be 1 or more', path: 'page' });
    }

    if (!Number.isInteger(input.pageSize) || input.pageSize < 1 || input.pageSize > JOURNAL_PAGE_SIZE_MAX) {
        issues.push({ message: `must be 1 to ${JOURNAL_PAGE_SIZE_MAX}`, path: 'pageSize' });
    }

    return issues;
};

export const journalBody = (input: JournalInput): Record<string, unknown> => ({
    ...(input.actionTypes === undefined ? {} : { action_types: input.actionTypes }),
    ...(input.campaignId === undefined ? {} : { campaign_internal_id: input.campaignId }),
    ...(input.dateFrom === undefined ? {} : { date_from: input.dateFrom }),
    ...(input.dateTo === undefined ? {} : { date_to: input.dateTo }),
    pagination: { number: input.page, size: input.pageSize },
});

/** The recommendations whose follow-ups a page can show: raises and moves, each once. */
export const followupIds = (rows: readonly AdvisorAction[]): string[] =>
    [...new Set(rows.filter(row => row.kind === 'add' || row.kind === 'move').map(row => row.recommendation_id))];

/** The follow-ups live on the recommendation, not on the row: a row whose recommendation was read gets them. */
export const withFollowups = (row: AdvisorAction, detail: AdvisorDetail | undefined): JournalRow => {
    if (detail === undefined) {
        return row;
    }

    return { ...row, followup_3d: detail.followup_3d ?? null, followup_7d: detail.followup_7d ?? null };
};
