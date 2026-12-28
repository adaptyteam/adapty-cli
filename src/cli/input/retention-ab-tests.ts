import { Args, Flags } from '@oclif/core';

import { usageError } from '../errors.js';

import { isUuid, uuidParser } from './uuid.js';

import type { AbTestVariantInput } from '../../sdk/adapty/retention-messaging/index.js';

export const retentionAbTestIdArg = {
    ab_test_id: Args.string({
        description: 'Retention A/B test ID (UUID)',
        parse: uuidParser('Invalid A/B test ID format. Run `adapty retention-messaging ab-tests list --app <app> --mode <mode>` to find it.'),
        required: true,
    }),
};

const VARIANTS_USAGE = 'Variants are a JSON array, the message that the audience serves now first: '
    + '[{"message_id": "<id>", "weight": 50}, {"message_id": null, "weight": 50}]. "message_id": null is the variant '
    + '"Without this audience". Give "weight" in every variant or in none.';

const VARIANT_KEYS = ['message_id', 'weight'];

const parseVariant = (item: unknown, index: number): AbTestVariantInput => {
    const variant = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const { message_id: messageId, weight } = variant;
    const where = `Variant ${String(index + 1)}`;
    const unknown = Object.keys(variant).filter(key => !VARIANT_KEYS.includes(key));

    if (unknown.length > 0) {
        throw usageError(`${where} has an unknown key: ${unknown.join(', ')}. ${VARIANTS_USAGE}`);
    }

    // A forgotten message must never become the variant without one
    if (messageId === undefined) {
        throw usageError(`${where} has no "message_id": give a message ID, or null for "Without this audience". ${VARIANTS_USAGE}`);
    }

    if (messageId !== null && (typeof messageId !== 'string' || !isUuid(messageId))) {
        throw usageError(`${where}: "message_id" must be a message ID (UUID) or null. ${VARIANTS_USAGE}`);
    }

    if (weight !== undefined && (typeof weight !== 'number' || !Number.isInteger(weight))) {
        throw usageError(`${where}: "weight" must be an integer, a whole percent. ${VARIANTS_USAGE}`);
    }

    return weight === undefined ? { message_id: messageId } : { message_id: messageId, weight };
};

const parseVariants = (raw: string): AbTestVariantInput[] => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch {
        throw usageError(`The variants are not valid JSON. ${VARIANTS_USAGE}`);
    }

    if (!Array.isArray(parsed)) {
        throw usageError(`The variants must be a JSON array. ${VARIANTS_USAGE}`);
    }

    return parsed.map((item, index) => parseVariant(item, index));
};

export const variantsFlag = Flags.custom<AbTestVariantInput[]>({
    description: 'Variants as JSON, the message of the audience first: [{"message_id": "<id>", "weight": 50}, {"message_id": null, '
        + '"weight": 50}]; "message_id": null is the variant "Without this audience"; no weights at all is an even split',
    parse: input => Promise.resolve(parseVariants(input)),
});

/** Exactly one: a stop with no winner is only ever an explicit --no-winner. */
export const winnerFlags = {
    'no-winner': Flags.boolean({
        description: 'Stop with no winner: the audience keeps the first variant',
        exactlyOne: ['winner', 'no-winner'],
    }),
    'winner': Flags.string({
        description: 'The variant ID of the winner (not the message ID), from `ab-tests get`',
        exactlyOne: ['winner', 'no-winner'],
        parse: uuidParser('Invalid variant ID format. Run `adapty retention-messaging ab-tests get <ab_test_id> --app <app>` to find it.'),
    }),
};
