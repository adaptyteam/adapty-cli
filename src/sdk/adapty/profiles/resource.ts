import { accessLevelBody } from './access-level.js';
import { getQuery } from './get.js';
import { listQuery, searchQuery } from './list.js';

import type { ProfileAccessLevelsAnswer, SetProfileAccessLevelInput } from './access-level.js';
import type { ProfileAttributeAnswer, ProfileAttributeInput } from './attribute.js';
import type { GetProfileOptions } from './get.js';
import type { ListProfilesOptions, SearchProfilesOptions } from './list.js';
import type { ProfileAnswer, ProfileList } from './model.js';
import type { Http } from '../../core/http/index.js';
import type { Deletion } from '../deletion.js';

/**
 * The profiles of the end users of an app. Each method that takes one profile has a twin that names it by the customer
 * user id. No write is retried: the caller reads the profile after a lost answer.
 */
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

        /** Gives, extends, shortens or ends the access of the profile to one access level. */
        setAccessLevel: (appId: string, profileId: string, input: SetProfileAccessLevelInput) =>
            http.post<ProfileAccessLevelsAnswer>(`${base(appId)}/${profileId}/access-levels`, accessLevelBody(input)),

        setAccessLevelByCustomerUserId: (appId: string, customerUserId: string, input: SetProfileAccessLevelInput) =>
            http.post<ProfileAccessLevelsAnswer>(`${base(appId)}/access-levels`, accessLevelBody(input), {
                query: { customer_user_id: customerUserId },
            }),

        /** A name that the profile has already gets the new value. */
        createAttribute: (appId: string, profileId: string, input: ProfileAttributeInput) =>
            http.post<ProfileAttributeAnswer>(`${base(appId)}/${profileId}/attributes`, input),

        createAttributeByCustomerUserId: (appId: string, customerUserId: string, input: ProfileAttributeInput) =>
            http.post<ProfileAttributeAnswer>(`${base(appId)}/attributes`, input, {
                query: { customer_user_id: customerUserId },
            }),

        /** Replaces the name and the value; a new name gives the attribute a new id. */
        updateAttribute: (appId: string, profileId: string, attributeId: string, input: ProfileAttributeInput) =>
            http.put<ProfileAttributeAnswer>(`${base(appId)}/${profileId}/attributes/${attributeId}`, input),

        updateAttributeByCustomerUserId: (
            appId: string,
            customerUserId: string,
            attributeId: string,
            input: ProfileAttributeInput,
        ) => http.put<ProfileAttributeAnswer>(`${base(appId)}/attributes/${attributeId}`, input, {
            query: { customer_user_id: customerUserId },
        }),

        /** An attribute id that the profile does not have is a success too. */
        deleteAttribute: (appId: string, profileId: string, attributeId: string) =>
            http.delete<Deletion>(`${base(appId)}/${profileId}/attributes/${attributeId}`),

        deleteAttributeByCustomerUserId: (appId: string, customerUserId: string, attributeId: string) =>
            http.delete<Deletion>(`${base(appId)}/attributes/${attributeId}`, {
                query: { customer_user_id: customerUserId },
            }),

        /** Erases the profile and its data; it cannot be undone. */
        delete: (appId: string, profileId: string) => http.delete<Deletion>(`${base(appId)}/${profileId}`),

        deleteByCustomerUserId: (appId: string, customerUserId: string) =>
            http.delete<Deletion>(`${base(appId)}/by-customer-user-id`, { query: { customer_user_id: customerUserId } }),
    };
};

export type ProfilesApi = ReturnType<typeof profiles>;
