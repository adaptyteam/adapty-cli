import { getQuery } from './get.js';
import { listQuery, searchQuery } from './list.js';

import type { GetProfileOptions } from './get.js';
import type { ListProfilesOptions, SearchProfilesOptions } from './list.js';
import type { ProfileAnswer, ProfileList } from './model.js';
import type { Http } from '../../core/http/index.js';

/** The profiles of the end users of an app: reads only. */
export const profiles = (http: Http) => {
    const base = (appId: string) => `/apps/${appId}/profiles`;

    return {
        /** One profile with its access levels, attributes and newest events. */
        get: (appId: string, profileId: string, options: GetProfileOptions = {}) =>
            http.get<ProfileAnswer>(`${base(appId)}/${profileId}`, { query: getQuery(options) }),

        /** The same profile by the customer user id that the app set. */
        getByCustomerUserId: (appId: string, customerUserId: string, options: GetProfileOptions = {}) =>
            http.get<ProfileAnswer>(`${base(appId)}/by-customer-user-id`, {
                query: { customer_user_id: customerUserId, ...getQuery(options) },
            }),

        /** One page of the newest profiles of the app. */
        list: (appId: string, options: ListProfilesOptions = {}) =>
            http.get<ProfileList>(base(appId), { query: listQuery(options) }),

        /** The profile whose id, customer user id, email or store transaction id is exactly `query`, or none. */
        search: (appId: string, query: string, options: SearchProfilesOptions = {}) =>
            http.get<ProfileList>(base(appId), { query: searchQuery(query, options) }),
    };
};

export type ProfilesApi = ReturnType<typeof profiles>;
