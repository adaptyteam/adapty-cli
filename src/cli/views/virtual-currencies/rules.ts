import type { VirtualCurrencyMapping } from '../../../sdk/adapty/index.js';

/**
 * The grant rules of a mapping as sentences, one for each rule: "Scheduled credit: 20 coins every week", "500 coins
 * at each payment". The same words read a rule from the server and a rule of a file before its write, so a rule is
 * read as unknown: a key that is missing or of another type is shown, never guessed.
 */

type Fields = Record<string, unknown>;

const fieldsOf = (value: unknown): Fields =>
    (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Fields : {});

/** A value as a person reads it: a word or a number as it is, none as "no", anything else as its JSON. */
const word = (value: unknown): string => {
    if (value === null || value === undefined) {
        return 'no';
    }

    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value);
};

const plural = (count: string, unit: string): string => `${count} ${unit}${count === '1' ? '' : 's'}`;

const DURATION_UNITS: readonly [RegExp, string][] = [[/(\d+)Y/, 'year'], [/(\d+)M/, 'month'], [/(\d+)W/, 'week'], [/(\d+)D/, 'day']];

/** `P12M` as "12 months", `P1Y6M` as "1 year 6 months"; a value with a time part or of another form as it is. */
const durationText = (value: unknown): string => {
    if (typeof value !== 'string' || !/^P(\d+[YMWD])+$/.test(value)) {
        return word(value);
    }

    return DURATION_UNITS.flatMap(([pattern, unit]) => {
        const count = pattern.exec(value)?.[1];

        return count === undefined ? [] : [plural(count, unit)];
    }).join(' ');
};

/** The end of a sentence for `expires`: empty for never; `interval` is the unit of an `intervals` count. */
const expiryText = (expires: unknown, interval: unknown): string => {
    if (expires === null || expires === undefined) {
        return '';
    }

    const { type, value } = fieldsOf(expires);

    switch (type) {
        case 'date': {
            return `, expire at ${word(value)}`;
        }

        case 'duration': {
            return `, expire after ${durationText(value)}`;
        }

        case 'intervals': {
            return `, expire after ${plural(word(value), typeof interval === 'string' ? interval : 'interval')}`;
        }

        case 'period_end': {
            return ', expire at the end of the paid period';
        }

        default: {
            return `, expires ${word(expires)}`;
        }
    }
};

/** One rule as one sentence, in the words of its trigger; a trigger that this CLI does not know is named as it is. */
export const ruleSentence = (rule: unknown): string => {
    const { amount, credit_schedule: schedule, expires, stopped, trigger } = fieldsOf(rule);

    switch (trigger) {
        case 'free_period_start': {
            return `${word(amount)} coins at the start of each free period${expiryText(expires, undefined)}`;
        }

        case 'purchase': {
            return `${word(amount)} coins for each purchase${expiryText(expires, undefined)}`;
        }

        case 'purchase_or_renewal': {
            return `${word(amount)} coins at each payment${expiryText(expires, undefined)}`;
        }

        case 'schedule': {
            const { amount: each, expires: until, interval } = fieldsOf(schedule);

            return `Scheduled credit: ${word(each)} coins every ${word(interval)}${expiryText(until, interval)}`
                + (stopped === true ? ' (stopped)' : '');
        }

        default: {
            return `${word(trigger)}: ${word(amount)} coins${expiryText(expires, undefined)}`;
        }
    }
};

/** The sentences of the old fields, for a server that sends no `rules`. */
const oldFieldSentences = (mapping: VirtualCurrencyMapping): string[] => {
    if (mapping.product_type === 'one-time') {
        return mapping.credit_per_purchase === null ? [] : [`${mapping.credit_per_purchase} coins for each purchase`];
    }

    return [
        ...(mapping.credit_per_cycle === null
            ? []
            : [`${mapping.credit_per_cycle} coins at each payment${mapping.expiring === true ? expiryText({ type: 'period_end' }, undefined) : ''}`]),
        ...(mapping.credit_on_trial_start === null ? [] : [`${mapping.credit_on_trial_start} coins at a trial start`]),
    ];
};

/**
 * What one mapping gives, one sentence for each rule. `rules` is the whole truth when the server sends it, and the
 * old fields are then only its projection (null when the rules cannot be said in them), so they are not read.
 */
export const mappingSentences = (mapping: VirtualCurrencyMapping): string[] => {
    const sentences = Array.isArray(mapping.rules)
        ? mapping.rules.map(rule => ruleSentence(rule))
        : oldFieldSentences(mapping);

    return sentences.length === 0 ? ['no coins'] : sentences;
};

/** The rules of a mapping item of a file, when it has them: an item with `rules` is a write of the rule shape. */
export const itemRuleSentences = (item: Fields): string[] | undefined => {
    if (!('rules' in item)) {
        return undefined;
    }

    return Array.isArray(item.rules) ? item.rules.map(rule => ruleSentence(rule)) : [`rules ${word(item.rules)}`];
};
