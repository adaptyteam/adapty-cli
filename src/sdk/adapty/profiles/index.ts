/** The door of the profiles resource: re-exports only, no code of its own. */
export { profileRoute, validateProfileAddress } from './address.js';
export { profiles } from './resource.js';

export type { ProfileAddress, ProfileRoute } from './address.js';
export type { GetProfileOptions } from './get.js';
export type { ListProfilesOptions, SearchProfilesOptions } from './list.js';
export type {
    ProfileAccessLevel,
    ProfileAccessLevels,
    ProfileAnswer,
    ProfileAttribution,
    ProfileCustomAttribute,
    ProfileDetail,
    ProfileDevice,
    ProfileEvent,
    ProfileList,
    ProfileListItem,
    ProfileSubscription,
    ProfileSubscriptionCommitment,
} from './model.js';
export type { ProfilesApi } from './resource.js';
