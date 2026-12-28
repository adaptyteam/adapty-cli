import type { Http } from '../core/http/index.js';

/** `ab_test` is a regular or a crossplacement A/B test. */
export const favoriteTypes = ['flow', 'paywall', 'placement', 'ab_test'] as const;
export type FavoriteType = (typeof favoriteTypes)[number];

/** The ids that the owner of the token marked in one app, the newest mark first. */
export type Favorites = {
    ab_test_ids: string[];
    flow_ids: string[];
    paywall_ids: string[];
    placement_ids: string[];
};

/** The server filters on `true` alone, so an unset filter is left out. */
export const favoriteQuery = (favoritesOnly: boolean | undefined): { 'filter[is_favorite]'?: string } =>
    (favoritesOnly === true ? { 'filter[is_favorite]': 'true' } : {});

/**
 * The favorites of the token owner in an app: the ones the dashboard shows to that user, and nobody else sees them.
 * Both writes answer 204 and may be sent again: a mark that exists stays, and one that is gone stays gone.
 */
export const favorites = (http: Http) => {
    const base = (appId: string): string => `/apps/${appId}/favorites`;

    return {
        add: (appId: string, type: FavoriteType, objectId: string) =>
            http.put<unknown>(`${base(appId)}/${type}/${objectId}`, undefined, { idempotent: true }),
        list: (appId: string) => http.get<Favorites>(base(appId)),
        remove: (appId: string, type: FavoriteType, objectId: string) =>
            http.delete<unknown>(`${base(appId)}/${type}/${objectId}`, { idempotent: true }),
    };
};

export type FavoritesApi = ReturnType<typeof favorites>;
