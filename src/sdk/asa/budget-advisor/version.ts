import type { Issue } from '../../core/errors.js';

/**
 * The version of a card is its `refreshed_at`. A write names the version the person confirmed, and the server refuses
 * it (409) when the advice was issued again since. `null` is a card without a version.
 */
export type CardVersion = null | string;

/** A pinned version must be a timestamp as the service prints it, or null. */
export const validateVersion = (version: CardVersion | undefined, path: string): Issue[] =>
    (version === undefined || version === null || !Number.isNaN(Date.parse(version))
        ? []
        : [{ message: 'must be the refreshed_at of the recommendation, as `get` prints it, or none', path }]);

/**
 * Whether the pinned version is the card's. Compared as instants, so a copy written differently still matches; the
 * write sends the pinned text, and the server, which keeps microseconds, has the last word.
 */
export const sameVersion = (pinned: CardVersion, current: CardVersion): boolean => {
    if (pinned === null || current === null) {
        return pinned === current;
    }

    return pinned === current || Date.parse(pinned) === Date.parse(current);
};
