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
const VERSION = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):(\d{2}))$/;

const MICROS_PER_MS = 1000n;
const MS_PER_MINUTE = 60_000;

/** Milliseconds since the epoch of a UTC time; unlike `Date.UTC`, a year below 100 stays that year. */
const utc = (year: number, monthIndex: number, day: number, hour = 0, minute = 0, second = 0): number => {
    const date = new Date(0);

    date.setUTCFullYear(year, monthIndex, day);
    date.setUTCHours(hour, minute, second);

    return date.getTime();
};

/** Days in a month of the Gregorian calendar, as Python's datetime counts them. */
const daysIn = (year: number, month: number): number => new Date(utc(year, month, 0)).getUTCDate();

/**
 * The instant in microseconds since the epoch, kept whole: `Date.parse` alone drops everything past milliseconds, and
 * rolls a day that does not exist (November 31) into the next month, where the server refuses to parse it.
 */
const micros = (version: string): bigint | undefined => {
    const match = VERSION.exec(version);

    if (match === null) {
        return undefined;
    }

    const [, , , , , , , fraction = '', , sign = '+'] = match;
    const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match.slice(1, 7).map(Number);
    // A zone of Z leaves the hour and minute groups out: Number(undefined) is NaN, read as 0
    const [zoneHours = 0, zoneMinutes = 0] = match.slice(10, 12).map(part => Number(part) || 0);

    const exists = year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month) && hour <= 23
        && minute <= 59 && second <= 59 && zoneHours <= 23 && zoneMinutes <= 59;

    if (!exists) {
        return undefined;
    }

    const offset = (sign === '-' ? -1 : 1) * ((zoneHours * 60) + zoneMinutes);
    const ms = utc(year, month - 1, day, hour, minute, second) - (offset * MS_PER_MINUTE);

    return (BigInt(ms) * MICROS_PER_MS) + BigInt(fraction.padEnd(6, '0'));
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
