import { Args, Flags } from '@oclif/core';

import { canonicalUuidParser } from '../../input/uuid.js';

import type { CardVersion } from '../../../sdk/asa/index.js';

/** Every asa write takes it; a repeat with the same key and body gets the stored answer and writes nothing. */
export const idempotencyKeyFlag = {
    'idempotency-key': Flags.string({
        description: 'Idempotency key for this write; re-running with the same key replays the stored result instead of applying twice',
    }),
};

export const recommendationIdArg = {
    recommendation_id: Args.string({
        description: 'Recommendation ID (UUID from asa budget-advisor list)',
        parse: canonicalUuidParser('Invalid recommendation ID format. Run `adapty asa budget-advisor list` to find it.'),
        required: true,
    }),
};

/** How a card without a version is written on the command line. */
const NO_VERSION = 'none';

export const refreshedAtFlag = {
    'refreshed-at': Flags.string({
        description: 'The version of the recommendation you confirm: its refreshed_at, as get and the preview print it '
            + `(${NO_VERSION} when it has none). Required with --yes; a recommendation issued again since stops the `
            + 'command before anything is sent',
    }),
};

/** The flag as the sdk takes it: undefined when not given, null for a card without a version. */
export const cardVersion = (flag: string | undefined): CardVersion | undefined => (flag === NO_VERSION ? null : flag);

/** The flag as a person types it back. */
export const versionArg = (version: CardVersion): string => version ?? NO_VERSION;
