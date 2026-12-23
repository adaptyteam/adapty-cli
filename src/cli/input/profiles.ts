import { Flags } from '@oclif/core';

import { uuidParser } from './uuid.js';

import type { ProfileAddress } from '../../sdk/adapty/index.js';

/**
 * The flags of the commands that read a profile (`profiles` and the profile reads of `virtual-currencies`), and where
 * they meet sdk field names. A flag left out sends nothing: the server owns the defaults, the limits and the mask.
 */

/** A profile by exactly one of the two: the sdk refuses both and neither before any request. */
export const profileAddressFlags = {
    'profile': Flags.string({
        description: 'Profile ID (UUID); or give --customer-user-id',
        parse: uuidParser('Invalid profile ID format.'),
    }),
    'customer-user-id': Flags.string({ description: 'The customer user ID of the profile in your app; or give --profile' }),
};

export const profileAddress = (flags: { 'customer-user-id'?: string | undefined; 'profile'?: string | undefined }): ProfileAddress =>
    ({ customerUserId: flags['customer-user-id'], profile: flags.profile });

export const showPersonalDataFlag = {
    'show-personal-data': Flags.boolean({
        description: 'Show the personal data: email, phone number, names, birthday, advertising IDs, the store account '
            + 'token and the integration IDs. The API masks them (null) when omitted',
    }),
};

/** `true` or nothing: a flag left out sends no parameter. */
export const showPersonalData = (flags: { 'show-personal-data'?: boolean | undefined }): true | undefined =>
    (flags['show-personal-data'] === true ? true : undefined);
