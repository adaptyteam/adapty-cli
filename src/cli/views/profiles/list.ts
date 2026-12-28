import { renderFooter } from '../list.js';
import { leftTable } from '../table.js';

import type { ProfileList, ProfileListItem } from '../../../sdk/adapty/index.js';

/**
 * A page of profiles as a table: the fields a person picks a profile by. `--json` has every field of the server;
 * `profiles get` shows one profile whole.
 */

const row = (profile: ProfileListItem): string[] => [
    profile.profile_id,
    profile.customer_user_id ?? '',
    profile.email ?? '',
    profile.ip_country ?? '',
    profile.subscription.state,
    profile.created_at ?? '',
];

/** `empty` is the line of a page with no profile: the words of the list or of the search. */
export const renderProfileList = (page: ProfileList, empty: string): string => {
    const footer = renderFooter(page.meta.pagination);

    if (page.data.length === 0) {
        return `${empty}\n${footer}`;
    }

    const header = ['Profile ID', 'Customer user ID', 'Email', 'IP country', 'Subscription', 'Created'];

    return `${leftTable([header, ...page.data.map(profile => row(profile))])}\n\n${footer}`;
};
