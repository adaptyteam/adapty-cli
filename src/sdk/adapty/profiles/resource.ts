import { assertValid } from '../../core/validation.js';

import { profileRoute, validateProfileAddress } from './address.js';
import { getQuery } from './get.js';
import { listQuery, searchQuery } from './list.js';

import type { ProfileAddress } from './address.js';
import type { GetProfileOptions } from './get.js';
import type { ListProfilesOptions, SearchProfilesOptions } from './list.js';
import type { ProfileAnswer, ProfileList } from './model.js';
import type { Http } from '../../core/http/index.js';

/** The profiles of the end users of an app: reads only. */
export const profiles = (http: Http) => {
    const base = (appId: string) => `/apps/${appId}/profiles`;

    return {
        /** One profile with its access levels, attributes and newest events. */
        get: async (
            appId: string,
            address: ProfileAddress,
            options: GetProfileOptions = {},
        ): Promise<ProfileAnswer> => {
            assertValid(validateProfileAddress(address));

            const route = profileRoute(appId, address);

            return http.get<ProfileAnswer>(route.path, { query: { ...route.query, ...getQuery(options) } });
        },

        /** One page of the newest profiles of the app. */
        list: (appId: string, options: ListProfilesOptions = {}) =>
            http.get<ProfileList>(base(appId), { query: listQuery(options) }),

        /** The profile whose id, customer user id, email or store transaction id is exactly `query`, or none. */
        search: (appId: string, query: string, options: SearchProfilesOptions = {}) =>
            http.get<ProfileList>(base(appId), { query: searchQuery(query, options) }),
    };
};

export type ProfilesApi = ReturnType<typeof profiles>;
