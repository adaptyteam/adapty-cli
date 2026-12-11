import type { Issue } from '../../core/errors.js';

/**
 * The version of a card is its `refreshed_at`. A write names the version the person confirmed, and the server refuses
 * it (409) when the advice was issued again since. `null` is a card without a version.
 */
export type CardVersion = null | string;

/**
 * As the service prints it: an ISO 8601 instant with a zone, at most microseconds. The zone is required because the
 * server compares the instant with an aware one; Python keeps six fractional digits.
 */
const VERSION = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

const MICROS_PER_MS = 1000n;

/** The instant in microseconds since the epoch, kept whole: `Date.parse` alone drops everything past milliseconds. */
const micros = (version: string): bigint | undefined => {
    const match = VERSION.exec(version);

    if (match === null) {
        return undefined;
    }

    const [, seconds = '', fraction = '', zone = ''] = match;
    const ms = Date.parse(`${seconds}${zone}`);

    return Number.isNaN(ms) ? undefined : (BigInt(ms) * MICROS_PER_MS) + BigInt(fraction.padEnd(6, '0'));
};

/** A pinned version must be a timestamp as the service prints it, or null. */
export const validateVersion = (version: CardVersion | undefined, path: string): Issue[] => {
    if (version === undefined || version === null || micros(version) !== undefined) {
        return [];
    }

    return [{
        message: 'must be the refreshed_at of the recommendation as `get` prints it (e.g. 2026-12-09T09:31:12.345678Z), or none',
        path,
    }];
};

/**
 * Whether the pinned version is the card's: the same instant to the microsecond, as the server compares them, so a
 * copy written in another zone still matches and a re-issue a microsecond later does not.
 */
export const sameVersion = (pinned: CardVersion, current: CardVersion): boolean => {
    if (pinned === null || current === null) {
        return pinned === current;
    }

    if (pinned === current) {
        return true;
    }

    const one = micros(pinned);

    return one !== undefined && one === micros(current);
};
