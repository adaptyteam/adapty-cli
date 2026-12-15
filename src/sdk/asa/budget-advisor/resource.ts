import { assertValid } from '../../core/validation.js';
import { idempotentPost } from '../writes.js';

import { expectAnswer } from './answers.js';
import { journalBody, validateJournal } from './journal.js';
import { listBody } from './list.js';

import type { ApplyBody } from './apply.js';
import type { DismissBody } from './dismiss.js';
import type { JournalInput, JournalPage } from './journal.js';
import type { ListInput } from './list.js';
import type {
    AdvisorApplyPreview,
    AdvisorApplyResult,
    AdvisorDetail,
    AdvisorRecommendation,
    AdvisorRecommendations,
    AdvisorSummary,
} from './model.js';
import type { Http, ShouldRetry } from '../../core/http/index.js';
import type { WriteResult } from '../writes.js';

const READ = { idempotent: true } as const;

const recommendationPath = (id: string): string => `/budget-advisor/recommendations/${id}`;

/**
 * Every path of the budget advisor. The reads are POSTs (the service takes their filters as a body) that change
 * nothing, so they are retried like a GET; the apply preview is one of them. Apply and dismiss write under the caller's
 * idempotency key; their body comes from `planApply` and `planDismiss`, which read the card first. `writeRetry` is when
 * a write is sent again.
 */
export const budgetAdvisor = (http: Http, writeRetry?: ShouldRetry) => {
    const write = async <T>(kind: 'apply' | 'dismiss', path: string, body: unknown, key: string): Promise<WriteResult<T>> => {
        const { answer, replayed } = await idempotentPost<unknown>(http, path, body, key, writeRetry);

        return { answer: await expectAnswer<T>(kind, Promise.resolve(answer)), replayed };
    };

    return {
        get: (id: string) => expectAnswer<AdvisorDetail>('detail', http.post(recommendationPath(id), undefined, READ)),
        summary: () => expectAnswer<AdvisorSummary>('summary', http.post('/budget-advisor/summary', undefined, READ)),

        list: (input: ListInput = {}) =>
            expectAnswer<AdvisorRecommendations>('list', http.post('/budget-advisor/recommendations', listBody(input), READ)),

        journal: async (input: JournalInput): Promise<JournalPage> => {
            assertValid(validateJournal(input));

            return expectAnswer<JournalPage>('journal', http.post('/budget-advisor/journal', journalBody(input), READ));
        },

        /**
         * What `apply` with this body would set now, by the server's own checks, plan and rules: the budgets and rules
         * a person confirms. A body the apply would refuse is refused here with the same error; nothing is written.
         */
        preview: (id: string, body: ApplyBody) =>
            expectAnswer<AdvisorApplyPreview>('preview', http.post(`${recommendationPath(id)}/apply/preview`, body, READ)),

        /** 200 applied, 207 partial (a move half done); Apple's refusal of the first write is a 400 ApiError. */
        apply: (id: string, body: ApplyBody, key: string) =>
            write<AdvisorApplyResult>('apply', `${recommendationPath(id)}/apply`, body, key),

        /** The answer is the recommendation as the dismissal left it. */
        dismiss: (id: string, body: DismissBody, key: string) =>
            write<AdvisorRecommendation>('dismiss', `${recommendationPath(id)}/dismiss`, body, key),
    };
};

export type BudgetAdvisorApi = ReturnType<typeof budgetAdvisor>;
