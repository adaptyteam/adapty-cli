import { Args, Flags } from '@oclif/core';

import { favoriteTypes } from '../../sdk/adapty/index.js';
import { usageError } from '../errors.js';

import { uuidParser } from './uuid.js';

import type { FavoriteType } from '../../sdk/adapty/index.js';

const parseFavoriteType = (input: string): Promise<FavoriteType> => {
    const type = favoriteTypes.find(candidate => candidate === input);

    return type === undefined
        ? Promise.reject(usageError(`Expected TYPE to be one of: ${favoriteTypes.join(', ')}`))
        : Promise.resolve(type);
};

/** What `favorites add` and `favorites remove` take: the type, then the id. */
export const favoriteArgs = {
    type: Args.custom<FavoriteType>({
        description: `What the object is: ${favoriteTypes.join(', ')} (a regular or a crossplacement A/B test)`,
        parse: parseFavoriteType,
    })({ required: true }),
    object_id: Args.string({
        description: 'ID (UUID) of the flow, paywall, placement or A/B test, as its list command prints it',
        parse: uuidParser('Invalid object ID format. Run the list command of the object to find it, e.g. `adapty flows list --app <app>`.'),
        required: true,
    }),
};

export const favoritesFlag = {
    favorites: Flags.boolean({ description: 'Only your favorites, the items you starred in the dashboard or with `favorites add`' }),
};
