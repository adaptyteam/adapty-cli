import { assertValid } from '../core/validation.js';

import { timezoneHeaders, toMetricsRequest, validateMetricsInput } from './metrics.js';

import type { Deletion } from './deletion.js';
import type { FilterValues, MetricsInput, MetricsTree, PaywallMetricsTree, PlacementMetricsRows } from './metrics.js';
import type { Http } from '../core/http/index.js';

/**
 * The placements of an app. Only the metrics of flow and paywall placements, the delete and the visibility write
 * are here: the other placement operations still live in the old stack and move here when the topic is ported.
 *
 * Metrics are reads, though `get` is a POST: the body only describes the question. Like the other
 * analytics queries (`attribution report`) it is never retried: it is heavy, and a 429 (the routes
 * are rate limited per app) leaves the server's `Retry-After` on the error for the caller. What a
 * `get` takes lives in `metrics.ts`.
 *
 * The routes take the placement `type` as a query value and refuse one that does not match the
 * stored type; which types exist is the server's knowledge.
 */
/** A placement as the visibility write answers: the object of `placements get`. */
export type Placement = {
    audiences?: unknown[];
    developer_id: string;
    id: string;
    is_active: boolean;
    /** Hidden: left out of the dashboard list by default, no new A/B test; the SDK still returns it. */
    is_hidden: boolean;
    title: string;
    type?: null | string;
};

export const placements = (http: Http) => ({
    delete: (appId: string, placementId: string) => http.delete<Deletion>(`/apps/${appId}/placements/${placementId}`),

    metrics: {
        get: async (
            appId: string,
            placementId: string,
            type: string,
            input: MetricsInput,
        ): Promise<MetricsTree | PaywallMetricsTree> => {
            assertValid(validateMetricsInput(input));

            return http.post<MetricsTree | PaywallMetricsTree>(`/apps/${appId}/placements/${placementId}/metrics`, toMetricsRequest(input), {
                headers: timezoneHeaders(input.timezone),
                idempotent: false,
                query: { type },
            });
        },

        list: (appId: string, type: string, placementIds: readonly string[]) =>
            http.get<PlacementMetricsRows>(`/apps/${appId}/placements/metrics`, {
                query: { 'filter[placement_id]': placementIds.join(','), type },
            }),

        values: (appId: string, placementId: string, type: string) =>
            http.get<FilterValues>(`/apps/${appId}/placements/${placementId}/metrics/values`, { query: { type } }),
    },

    /**
     * Hides a placement or shows it again. Only the flag is written: the audiences and the A/B tests stay, and the
     * SDK keeps returning a hidden placement. The same value again changes nothing, so the PUT is safe to repeat.
     */
    setVisibility: (appId: string, placementId: string, isHidden: boolean) =>
        http.put<Placement>(`/apps/${appId}/placements/${placementId}/visibility`, { is_hidden: isHidden }),
});

export type PlacementsApi = ReturnType<typeof placements>;
