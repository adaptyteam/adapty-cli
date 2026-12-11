import { assertValid } from '../../core/validation.js';
import { idempotentPost } from '../writes.js';

import { journalBody, validateJournal } from './journal.js';
import { listBody } from './list.js';

import type { ApplyBody } from './apply.js';
import type { DismissBody } from './dismiss.js';
import type { JournalInput, JournalPage } from './journal.js';
import type { ListInput } from './list.js';
import type { AdvisorApplyResult, AdvisorDetail, AdvisorRecommendation, AdvisorRecommendations, AdvisorSummary } from './model.js';
import type { Http } from '../../core/http/index.js';
import type { WriteResult } from '../writes.js';

const READ = { idempotent: true } as const;

const recommendationPath = (id: string): string => `/budget-advisor/recommendations/${id}`;

/**
 * Every path of the budget advisor. The reads are POSTs (the service takes their filters as a body) that change
 * nothing, so they are retried like a GET. Apply and dismiss write under the caller's idempotency key; their body
 * comes from `planApply` and `planDismiss`, which read the card first.
 */
export const budgetAdvisor = (http: Http) => ({
    get: (id: string) => http.post<AdvisorDetail>(recommendationPath(id), undefined, READ),
    list: (input: ListInput = {}) => http.post<AdvisorRecommendations>('/budget-advisor/recommendations', listBody(input), READ),
    summary: () => http.post<AdvisorSummary>('/budget-advisor/summary', undefined, READ),

    journal: async (input: JournalInput): Promise<JournalPage> => {
        assertValid(validateJournal(input));

        return http.post<JournalPage>('/budget-advisor/journal', journalBody(input), READ);
    },

    /** 200 applied, 207 partial (a move half done); Apple's refusal of the first write is a 400 ApiError. */
    apply: (id: string, body: ApplyBody, key: string): Promise<WriteResult<AdvisorApplyResult>> =>
        idempotentPost<AdvisorApplyResult>(http, `${recommendationPath(id)}/apply`, body, key),

    dismiss: (id: string, body: DismissBody, key: string): Promise<WriteResult<AdvisorRecommendation>> =>
        idempotentPost<AdvisorRecommendation>(http, `${recommendationPath(id)}/dismiss`, body, key),
});

export type BudgetAdvisorApi = ReturnType<typeof budgetAdvisor>;
