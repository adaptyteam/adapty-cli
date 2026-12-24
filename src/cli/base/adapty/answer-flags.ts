import { Flags } from '@oclif/core';

import { usageError } from '../../errors.js';
import { splitFilter } from '../../input/filter.js';

import type { AnswerFilter } from '../../../sdk/adapty/index.js';

/**
 * The flags of the quiz answers of a flow (`flows answers get`, `flows funnel get`). A question is
 * named by its `fact_key` from `flows answers catalog`: the CLI never builds or checks one, the server does; its
 * refusals are put into the words of these flags in `cli/errors/flow-answers.ts`.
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
            + 'in "No answer"). The table grows by two columns per answer: for a question with many answers read --json',
        parse: parseSplitByAnswer,
    }),
};
