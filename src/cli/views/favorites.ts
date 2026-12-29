import type { Favorites, FavoriteType } from '../../sdk/adapty/index.js';

/** What a write reports: the server answers with no body. */
export type FavoriteMark = {
    is_favorite: boolean;
    object_id: string;
    type: FavoriteType;
};

const NAMES: Record<FavoriteType, string> = {
    ab_test: 'A/B test',
    flow: 'flow',
    paywall: 'paywall',
    placement: 'placement',
};

/** One group per type that has a favorite. */
export const renderFavorites = (favorites: Favorites): string => {
    const groups = [
        { ids: favorites.flow_ids, title: 'Flows' },
        { ids: favorites.paywall_ids, title: 'Paywalls' },
        { ids: favorites.placement_ids, title: 'Placements' },
        { ids: favorites.ab_test_ids, title: 'A/B tests' },
    ].filter(({ ids }) => ids.length > 0);

    return groups.length === 0
        ? 'No favorites in this app.'
        : groups.map(({ ids, title }) => [`${title}:`, ...ids.map(id => `  - ${id}`)].join('\n')).join('\n');
};

export const renderFavoriteMark = (mark: FavoriteMark): string => (mark.is_favorite
    ? `Added to your favorites: ${NAMES[mark.type]} ${mark.object_id}`
    : `Removed from your favorites: ${NAMES[mark.type]} ${mark.object_id}`);
