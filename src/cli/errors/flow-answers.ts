import { toFactFilters } from '../../sdk/adapty/index.js';
import { isSdkError } from '../../sdk/core/errors.js';

import { withMessage } from './with-message.js';

import type { FlowFunnelInput } from '../../sdk/adapty/index.js';

/**
 * `fact_filters.0.fact_key: ...` or `group_by_fact: ...` at the start of each `; `-joined field message: the server
 * names the part of the body it refuses, the user typed a flag.
 */
const FACT_PATH = /(^|; )(?:group_by_fact|fact_filters(?:\.(\d+)[^\s:]*)?): /g;

/**
 * A refusal in the words of the flags: `--answer <fact_key>: ...` or `--split-by-answer <fact_key>: ...`, one line
 * for each refused part, with the server's reason.
 */
export const withAnswerFlags = (
    error: unknown,
    { answers, splitByAnswer }: Pick<FlowFunnelInput, 'answers' | 'splitByAnswer'> = {},
): unknown => {
    if (!isSdkError(error) || error.kind !== 'api') {
        return error;
    }

    const filters = toFactFilters(answers);

    const message = error.message
        .replace(FACT_PATH, (path, lead: string, index?: string) => {
            const flag = path.includes('group_by_fact')
                ? ['--split-by-answer', splitByAnswer]
                : ['--answer', filters[Number(index)]?.fact_key];

            return `${lead === '' ? '' : '\n'}${flag.filter(part => part !== undefined).join(' ')}: `;
        })
        .replace('`flow_version_id`', '--flow-version-id');

    return message === error.message ? error : withMessage(error, message);
};
