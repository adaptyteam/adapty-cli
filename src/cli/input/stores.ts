import { Flags } from '@oclif/core';

import { CliError, exitCode } from '../errors.js';
import { describeStoredKey } from '../views/stores.js';

import { canAsk, confirmAction } from './confirm.js';

import type { StoredKey } from '../../sdk/adapty/index.js';

/** Spread into a store key write: `static flags = { ...replaceFlag }`. */
export const replaceFlag = {
    replace: Flags.boolean({
        description: 'Replace a key that is stored already; give it only after a separate yes to the replacement. '
            + 'A replaced key cannot be restored',
    }),
};

export type StoreWriteConfirmation = {
    /** What the write does, in words: shown before the question and in a refusal. */
    effect: string;
    interactive: boolean;
    /**
     * A key of the write comes from stdin (`-`): stdin is used up, so nobody can answer a question, also at a terminal.
     * The write then needs --yes, and a replace --replace --yes.
     */
    keyOnStdin: boolean;
    /** The --replace flag. */
    replace: boolean;
    signal: AbortSignal;
    /** The keys that the status shows as stored and that the write sets again. */
    stored: readonly StoredKey[];
    yes: boolean;
};

const warningOf = (stored: readonly StoredKey[]): string =>
    `Warning: this app has a stored ${stored.map(key => describeStoredKey(key)).join(' and a stored ')}. `
    + 'The write replaces it, and the stored key cannot be restored.';

/**
 * The yes of a store write. Returns whether the write replaces a stored key, so the command sends `replace` only after
 * a yes to the replacement:
 *
 *   no stored key, or --replace    one question, skipped with --yes (exit 6 with no terminal and no --yes)
 *   a stored key, no --replace     in a terminal the question (skipped with --yes), then a second one that names the
 *                                  stored key, asked also with --yes; with no terminal exit 6 that names the stored key
 *
 * A key read from stdin counts as no terminal: stdin is used up and cannot give an answer.
 */
export const confirmStoreWrite = async (options: StoreWriteConfirmation): Promise<boolean> => {
    const { keyOnStdin, replace, signal, stored, yes } = options;
    const interactive = options.interactive && !keyOnStdin;
    const effect = keyOnStdin ? `${options.effect}\nThe key comes from stdin, so no question can be answered here.` : options.effect;

    if (stored.length === 0 || replace) {
        await confirmAction({ effect: stored.length === 0 ? effect : `${effect}\n${warningOf(stored)}`, interactive, signal, yes });

        return stored.length > 0;
    }

    // --yes is no yes to the replacement: a person gets the second question, a program gets exit 6
    if (!canAsk({ interactive })) {
        throw new CliError(
            `${warningOf(stored)}\n\nNothing was sent. To replace it, show this to the user, get a separate yes to the `
            + 'replacement and re-run with --replace --yes.',
            exitCode.confirmRequired,
            'confirm_required',
        );
    }

    await confirmAction({ effect, interactive, signal, yes });
    await confirmAction({ effect: warningOf(stored), interactive: true, signal, yes: false });

    return true;
};
