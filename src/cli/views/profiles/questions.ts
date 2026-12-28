import type { ProfileAddress, SetProfileAccessLevelInput } from '../../../sdk/adapty/index.js';

/**
 * The questions of the profile writes. The commands read nothing before they ask, so a question names the profile and
 * the object by the ids that the caller gave.
 */

/** The profile of a write, as the caller named it. */
export const profileText = (address: ProfileAddress): string => (address.profile === undefined
    ? `the profile with the customer user ID ${String(address.customerUserId)}`
    : `the profile ${address.profile}`);

/** It does not say which way the access goes: only the server knows the current end. */
export const accessLevelQuestion = (address: ProfileAddress, input: SetProfileAccessLevelInput): string => {
    const end = input.expirationDate === undefined
        ? 'lifetime access, with no last day'
        : `the last day of access is ${input.expirationDate} (UTC)`;

    return `Set access level ${input.accessLevelId} of ${profileText(address)}: ${end}. It replaces the current end of this `
        + 'access. A date earlier than the current end shortens the access, and a past date takes it away at once.';
};

export const attributeDeleteQuestion = (address: ProfileAddress, attributeId: string): string =>
    `Delete custom attribute ${attributeId} of ${profileText(address)}. Its value is not kept.`;

export const profileDeleteQuestion = (address: ProfileAddress): string =>
    `Delete ${profileText(address)} and erase its data. This cannot be undone.`;
