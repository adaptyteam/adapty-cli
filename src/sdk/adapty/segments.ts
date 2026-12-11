import { pageQuery } from './pagination.js';

import type { Deletion } from './deletion.js';
import type { PageParams, Paginated } from './pagination.js';
import type { Http } from '../core/http/index.js';

/**
 * How many placements and A/B tests use a segment: the placements and A/B tests that are not deleted (archived), with
 * an audience that targets it. A crossplacement A/B test counts once. Retention audiences are not counted.
 */
export type SegmentUsedIn = {
    ab_tests: number;
    placements: number;
};

/** A segment as the list answers it. A server from before the usage counts sends no `used_in`. */
export type SegmentSummary = {
    description: null | string;
    id: string;
    title: string;
    used_in?: SegmentUsedIn;
};

/**
 * The segments of an app. The list and the delete are here: the other segment operations still live in the old stack
 * and move here when the topic is ported.
 */
export const segments = (http: Http) => ({
    /** The segment and its audiences are deleted, and its filters are deleted for good: there is no restore. */
    delete: (appId: string, segmentId: string) => http.delete<Deletion>(`/apps/${appId}/segments/${segmentId}`),

    list: (appId: string, params?: PageParams) =>
        http.get<Paginated<SegmentSummary>>(`/apps/${appId}/segments`, { query: pageQuery(params) }),
});

export type SegmentsApi = ReturnType<typeof segments>;
