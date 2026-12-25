import type { ProfileCustomAttribute } from './model.js';

/**
 * The whole attribute, for the create and for the update. The server owns the name and value rules, and stores a
 * string that looks like a number as a number.
 */
export type ProfileAttributeInput = {
    name: string;
    value: number | string;
};

export type ProfileAttributeAnswer = { data: ProfileCustomAttribute };
