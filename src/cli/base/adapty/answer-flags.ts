import { Flags } from '@oclif/core';

import { toFactFilters } from '../../../sdk/adapty/index.js';
import { ApiError } from '../../../sdk/core/errors.js';
import { CliError, toCliError, usageError } from '../../errors.js';
import { splitFilter } from '../../input/filter.js';

import type { AnswerFilter } from '../../../sdk/adapty/index.js';

/**
 * The flags of the quiz answers of a flow (`flows answers get`, `flows funnel get`) and what a refusal of them
 * says. A question is named by its `fact_key` from `flows answers catalog`: the CLI never builds or checks one,
 * the server does.
 */

const ANSWER_FORMAT = '<fact_key>=<value>[,<value>]';

/** `<fact_key>=<value>[,<value>]`: the key before the first `=`, the values as written (`\,` for a comma). */
export const parseAnswer = (input: string): Promise<AnswerFilter> => {
    const filter = splitFilter(input);

    // The server takes values of 1 to 128 characters: an empty one is never an answer
    if (filter === undefined || filter.values.includes('')) {
        return Promise.reject(usageError(`Expected ${ANSWER_FORMAT} with no empty value, got "${input}".`));
    }

    return Promise.resolve({ factKey: filter.dimension, values: filter.values });
};

export const answerFlag = {
    answer: Flags.custom<AnswerFilter>({
        description: `Keep the users whose latest answer to a question is one of these values: ${ANSWER_FORMAT}, the key `
            + 'as `flows answers catalog` gives it (never built by hand: a key of this flow that names no question is '
            + 'accepted and matches nobody); option ids, true or false for a toggle, a number as text (34, 12.5). '
            + 'Repeatable: every question must match (AND), any value of one question (OR)',
        multiple: true,
        parse: parseAnswer,
    })(),
};

/** A key with nothing in it is never a question: refused before the request, as an empty `--answer` value is. */
export const parseSplitByAnswer = (input: string): Promise<string> => (input.trim() === ''
    ? Promise.reject(usageError('Expected the fact_key of a question after --split-by-answer, got an empty value.'))
    : Promise.resolve(input));

export const splitByAnswerFlag = {
    'split-by-answer': Flags.string({
        description: 'Show the funnel once more for each answer to this question: the fact_key of a choice or toggle '
            + 'question, as `flows answers catalog` gives it (a key of this flow that names no question puts every user '
            + 'in "No answer"). The table grows by two columns per answer: for a question with many answers read --json, '
            + 'or `flows answers get --csv` for what each answer bought',
        parse: parseSplitByAnswer,
    }),
};

const CATALOG_HINT = 'Take the question keys from `adapty flows answers catalog`; never build one.';

/** The codes whose own hint (errors/hints.ts) already says where the keys come from. */
const HINTED_CODES = new Set(['profile_fact_key_not_of_flow', 'profile_fact_not_groupable']);

const FACT_FIELD = /^fact_filters\.(\d+)(?:\.(.+))?$/;
const KEY_FIELD = /^fact_filters\.\d+\.fact_key$/;

type Sent = {
    answers?: readonly AnswerFilter[] | undefined;
    splitByAnswer?: string | undefined;
};

const messagesOf = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value]).filter((message): message is string => typeof message === 'string');

/** The flag the user typed for one `errors` key of the server, or undefined for a key that is not an answer one. */
const flagOf = (field: string, keys: readonly string[], split: string | undefined): string | undefined => {
    if (field === 'group_by_fact') {
        return split === undefined ? '--split-by-answer' : `--split-by-answer ${split}`;
    }

    if (field === 'fact_filters') {
        return '--answer';
    }

    const match = FACT_FIELD.exec(field);

    if (match === null) {
        return undefined;
    }

    const key = keys[Number(match[1])];
    const flag = key === undefined ? '--answer' : `--answer ${key}`;

    return match[2] === undefined || match[2] === 'fact_key' ? flag : `${flag} (${match[2]})`;
};

/**
 * A 400 that refuses an answer filter or the split names the refused part in `errors` (`fact_filters.<i>.fact_key`,
 * `group_by_fact`); `error_code` is specific only when one key is refused (`base_error` for two or more). So the
 * text is made from the `errors` keys: each refused part as the flag the user typed, every other field as the
 * server named it. `--json` keeps the server's `errors` unchanged. Any other error passes as it is.
 */
export const explainAnswerRefusal = (error: unknown, sent: Sent): unknown => {
    if (!(error instanceof ApiError) || error.status !== 400 || typeof error.details !== 'object' || error.details === null) {
        return error;
    }

    const fields = (error.details as { errors?: unknown }).errors;

    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
        return error;
    }

    const keys = toFactFilters(sent.answers).map(filter => filter.fact_key);
    const entries = Object.entries(fields as Record<string, unknown>);

    if (!entries.some(([field]) => flagOf(field, keys, sent.splitByAnswer) !== undefined)) {
        return error;
    }

    const lines = entries.flatMap(([field, value]) => {
        const name = flagOf(field, keys, sent.splitByAnswer) ?? (field === 'non_field_errors' ? undefined : field);

        return messagesOf(value).map(message => (name === undefined ? message : `${name}: ${message}`));
    });

    const worded = new ApiError({
        code: error.code,
        details: error.details,
        message: lines.join('\n'),
        retryAfterMs: error.retryAfterMs,
        status: error.status,
    });

    // A refused key under a code without a hint of its own (`base_error`, two or more keys) gets the catalog hint
    // here, in the text and as `hint` in --json, as the codes of errors/hints.ts get theirs
    const keyRefused = entries.some(([field]) => field === 'group_by_fact' || KEY_FIELD.test(field));
    const hinted = error.code !== undefined && HINTED_CODES.has(error.code);
    const mapped = keyRefused && !hinted ? toCliError(worded) : undefined;

    if (!(mapped instanceof CliError)) {
        return worded;
    }

    return new CliError(`${worded.message}\n${CATALOG_HINT}`, mapped.exitCode, mapped.code, {
        cause: error,
        json: { ...mapped.json, hint: CATALOG_HINT },
    });
};
