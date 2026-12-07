import { Flags } from '@oclif/core';

import { isSdkError } from '../../sdk/core/errors.js';
import { CliError, exitCode } from '../errors.js';

import { canAsk, confirmAction } from './confirm.js';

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
    yes: boolean;
};

const REPLACE_WARNING = 'Warning: the write replaces a stored key, and the stored key cannot be restored.';

/** Whether a person can answer: a key on stdin has used stdin up. */
const answerable = ({ interactive, keyOnStdin }: StoreWriteConfirmation): boolean => interactive && !keyOnStdin;

/** The first yes of a store write, skipped with --yes (exit 6 with no terminal and no --yes). */
export const confirmStoreWrite = async (options: StoreWriteConfirmation): Promise<void> => {
    const { keyOnStdin, replace, signal, yes } = options;

    const effect = [
        options.effect,
        ...(replace ? [REPLACE_WARNING] : []),
        ...(keyOnStdin ? ['The key comes from stdin, so no question can be answered here.'] : []),
    ].join('\n');

    await confirmAction({ effect, interactive: answerable(options), signal, yes });
};

/**
 * A key on stdin and no --yes: nobody can answer, so the write exits 6 here, before the key is read, and a person at a
 * terminal does not paste a key for nothing. Each other case goes on to the read.
 */
export const refuseBeforeStdinRead = async (options: StoreWriteConfirmation): Promise<void> => {
    if (options.keyOnStdin && !options.yes) {
        await confirmStoreWrite(options);
    }
};

/** The refusal of the server to replace a stored key: its text and its field errors name each stored key. */
const replaceRefusal = (error: unknown): undefined | { errors: unknown; text: string } => {
    if (!isSdkError(error) || error.kind !== 'api' || error.status !== 409 || error.code !== 'store_key_already_set') {
        return undefined;
    }

    const { details } = error;
    const errors = typeof details === 'object' && details !== null && 'errors' in details ? details.errors : undefined;

    return { errors, text: error.message };
};

/**
 * Sends a store write; the server decides if it replaces a stored key. Without --replace the write goes without
 * `replace`, and the server refuses it (409 `store_key_already_set`) when it would replace a stored key. Then:
 *
 *   a person at a terminal   the second question: a warning and the server text that names the stored key, asked also
 *                            with --yes; on a yes the same write goes again with `replace`
 *   no terminal, a key on stdin, --json
 *                            exit 6 `confirm_required` with the server text: nothing was saved
 *
 * Each other error passes as it is.
 */
export const sendStoreWrite = async <T>(
    options: StoreWriteConfirmation,
    send: (replace: boolean) => Promise<T>,
): Promise<T> => {
    if (options.replace) {
        return send(true);
    }

    try {
        return await send(false);
    } catch (error) {
        const refusal = replaceRefusal(error);

        if (refusal === undefined) {
            throw error;
        }

        // --yes is no yes to the replacement: a person gets the second question, a program gets exit 6
        if (!canAsk({ interactive: answerable(options) })) {
            throw new CliError(
                `${refusal.text}\n\nNothing was saved. To replace the stored key, show this to the user, get a separate yes `
                + 'to the replacement and re-run with --replace --yes.',
                exitCode.confirmRequired,
                'confirm_required',
                { cause: error, json: { errors: refusal.errors, status: 409 } },
            );
        }

        await confirmAction({ effect: `${REPLACE_WARNING}\n${refusal.text}`, interactive: true, signal: options.signal, yes: false });

        return send(true);
    }
};
