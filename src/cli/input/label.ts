import { Flags } from '@oclif/core';

import { usageError } from '../errors.js';

// The server owns the label rule (characters, length, lowercase): a write with a bad label gets its 400 that says why,
// and a list with a bad label finds nothing

/** `list --label`: one label; the server matches it in any case. */
export const labelFilterFlag = {
    label: Flags.string({
        description: 'Only the items with this label (any case). Archived items with it are listed too.',
    }),
};

/**
 * The `filter[label]` of a list. `--label=` reaches the command as an empty string (oclif does not parse an empty
 * value), and the server reads an empty filter as no filter: it would list every item, so it is refused here.
 */
export const labelFilter = (label: string | undefined): string | undefined => {
    if (label === '') {
        throw usageError('--label needs a label. Omit --label to list every item.');
    }

    return label;
};

/** `create` and `update --label`: `null` removes the label. */
export const labelWriteFlag = {
    label: Flags.custom<null | string>({
        description: 'Label that groups copies of one item, for example "spring.promo" (Latin letters, digits, ".", "-", "_"; '
            + 'stored in lowercase), or null for none. An update without it keeps the label.',
        parse: input => Promise.resolve(input === 'null' ? null : input),
    })(),
};
