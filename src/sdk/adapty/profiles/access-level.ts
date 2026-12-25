import type { ProfileAccessLevels } from './model.js';

/**
 * One access level of a profile and the day its access ends. The server owns every date rule: it extends, shortens or
 * ends the access at once for a past day, and no day means lifetime access.
 */
export type SetProfileAccessLevelInput = {
    accessLevelId: string;
    /** The last day of access in UTC, `YYYY-MM-DD`; left out: lifetime access. */
    expirationDate?: string | undefined;
};

/** The access levels of the profile after the write. */
export type ProfileAccessLevelsAnswer = { data: ProfileAccessLevels };

export const accessLevelBody = (input: SetProfileAccessLevelInput): Record<string, unknown> => ({
    paid_access_level_id: input.accessLevelId,
    ...(input.expirationDate === undefined ? {} : { expiration_date: input.expirationDate }),
});
