import { abTestListQuery } from '../ab-test-list.js';

import type { CrossAbTestDetail, CrossAbTestSummary } from './model.js';
import type { Http } from '../../core/http/index.js';
import type { ListAbTestsParams } from '../ab-test-list.js';
import type { Paginated } from '../pagination.js';

/** Read-only: the dashboard makes, starts and stops these tests. The list takes the filters of the regular tests. */
export const crossAbTests = (http: Http) => {
    const base = (appId: string): string => `/apps/${appId}/cross-ab-tests`;

    return {
        get: (appId: string, abTestId: string) => http.get<CrossAbTestDetail>(`${base(appId)}/${abTestId}`),
        list: (appId: string, params?: ListAbTestsParams) =>
            http.get<Paginated<CrossAbTestSummary>>(base(appId), { query: abTestListQuery(params) }),
    };
};

export type CrossAbTestsApi = ReturnType<typeof crossAbTests>;
