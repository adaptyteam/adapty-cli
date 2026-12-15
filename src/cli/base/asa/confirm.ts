import { CliError, exitCode } from '../../errors.js';
import { confirmAction } from '../../input/confirm.js';

/** What an asa write will do: in words, and the exact request. */
export type AsaWritePreview = {
    body: unknown;
    /** The command that confirms this very change without a question, for whoever cannot answer one. */
    confirmCommand: string;
    method: string;
    path: string;
    summary: string;
};

export const renderAsaPreview = (preview: AsaWritePreview): string =>
    [preview.summary, `${preview.method} ${preview.path}`, JSON.stringify(preview.body, null, 2)].join('\n');

export type ConfirmAsaWriteOptions = {
    interactive: boolean;
    preview: AsaWritePreview;
    /**
     * The command names the whole change it confirms, as `confirmCommand` does (for apply: the version of the card, and
     * the amount or the unfinished apply it finishes): only then is --yes a confirmation of what the person saw.
     */
    pinned: boolean;
    signal: AbortSignal;
    yes: boolean;
};

/**
 * The confirmation of every asa write: the change in words and the exact request body, then `Apply? [y/N]`. With
 * nobody to answer (--json, a pipe), or --yes on a command that does not name the whole change, the asa refusal: the
 * preview on stderr, exit 2 `confirm_required`, and the command that confirms this change.
 */
export const confirmAsaWrite = async (options: ConfirmAsaWriteOptions): Promise<void> => {
    const { interactive, pinned, preview, signal, yes } = options;

    const refuse = (output: NodeJS.WritableStream): Error => {
        output.write(`${renderAsaPreview(preview)}\n`);

        return new CliError(
            // A summary of several lines ends on a budget line: the sentence starts a line of its own after it
            `${preview.summary}${preview.summary.includes('\n') ? '\nThis' : ''} changes your account. To confirm this change `
            + `without a prompt, run:\n  ${preview.confirmCommand}`,
            exitCode.usage,
            'confirm_required',
        );
    };

    // --yes alone confirms whatever the card says when it is read, which may not be what the person saw
    if (yes && !pinned) {
        throw refuse(process.stderr);
    }

    await confirmAction({ effect: renderAsaPreview(preview), interactive, refuse, signal, yes });
};
