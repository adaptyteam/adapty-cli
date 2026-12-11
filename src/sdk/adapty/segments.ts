import type { Deletion } from './deletion.js';
import type { Http } from '../core/http/index.js';

/**
 * The segments of an app. Only the delete is here: the other segment operations still live in the old stack and
 * move here when the topic is ported.
 */
export const segments = (http: Http) => ({
    /** The segment and its audiences are deleted, and its filters are deleted for good: there is no restore. */
    delete: (appId: string, segmentId: string) => http.delete<Deletion>(`/apps/${appId}/segments/${segmentId}`),
});

export type SegmentsApi = ReturnType<typeof segments>;
