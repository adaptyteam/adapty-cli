import type { Issue } from '../../core/errors.js';
import type { QueryParams } from '../../core/http/index.js';

/** A profile by its id or by the customer user id of the app: exactly one of the two. */
export type ProfileAddress = {
    customerUserId?: string | undefined;
    /** The profile id. */
    profile?: string | undefined;
};

/**
 * Two routes read a profile: its id in the path, or the customer user id in the query of the route with no id.
 * With both or neither the client would pick a route without telling the caller, so it refuses.
 */
export const validateProfileAddress = (address: ProfileAddress): Issue[] => {
    const given = [address.profile, address.customerUserId].filter(value => value !== undefined).length;

    return given === 1
        ? []
        : [{
                fields: ['profile', 'customerUserId'],
                message: `${given === 0 ? 'name the profile' : 'pass only one of the two'}: {profile} or {customerUserId}`,
            }];
};

/** The path of a profile route and its query part: by id in the path, or by customer user id in the query. */
export type ProfileRoute = { path: string; query: QueryParams };

/**
 * Each profile route has a twin with no id: `profiles/{id}/<leaf>` is `profiles/<leaf>?customer_user_id=`. The profile
 * itself has no leaf, and `profiles/` is the list, so its twin is `profiles/by-customer-user-id/?customer_user_id=`.
 */
export const profileRoute = (appId: string, address: ProfileAddress, leaf?: string): ProfileRoute => {
    const base = `/apps/${appId}/profiles`;

    if (address.profile === undefined) {
        return { path: `${base}/${leaf ?? 'by-customer-user-id'}`, query: { customer_user_id: address.customerUserId } };
    }

    return { path: leaf === undefined ? `${base}/${address.profile}` : `${base}/${address.profile}/${leaf}`, query: {} };
};
