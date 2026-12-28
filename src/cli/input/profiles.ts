import { Args, Flags } from '@oclif/core';

import { uuidParser } from './uuid.js';

import type { ProfileAddress, ProfileAttributeInput } from '../../sdk/adapty/index.js';

/**
 * The flags and arguments of the commands on a profile (`profiles` and the profile commands of
 * `virtual-currencies`), and where they meet sdk field names. A flag left out sends nothing: the server owns the
 * defaults, the limits and the mask.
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

export const attributeIdArg = {
    attribute_id: Args.string({
        description: 'Custom attribute ID (UUID), as `profiles get` shows it',
        parse: uuidParser('Invalid custom attribute ID format. Run `adapty profiles get --app <app>` for the profile to find it.'),
        required: true,
    }),
};

/** The whole attribute: the server takes both on a create and on an update. */
export const attributeFlags = {
    name: Flags.string({ description: 'The attribute name, in snake_case', required: true }),
    value: Flags.string({
        description: 'The attribute value. It is sent as given; the server stores a value that looks like a number as '
            + 'a number, as the dashboard does',
        required: true,
    }),
};

export const attributeInput = (flags: { name: string; value: string }): ProfileAttributeInput =>
    ({ name: flags.name, value: flags.value });

export const showPersonalDataFlag = {
    'show-personal-data': Flags.boolean({
        description: 'Show the personal data: email, phone number, names, birthday, advertising IDs and the '
            + 'integration IDs. The API masks them (null) when omitted',
    }),
};

/** `true` or nothing: a flag left out sends no parameter. */
export const showPersonalData = (flags: { 'show-personal-data'?: boolean | undefined }): true | undefined =>
    (flags['show-personal-data'] === true ? true : undefined);
