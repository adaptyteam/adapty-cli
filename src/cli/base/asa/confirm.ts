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
    signal: AbortSignal;
    /** The version of the card the person confirms was named (--refreshed-at): what makes --yes a confirmation. */
    versionNamed: boolean;
    yes: boolean;
};

/**
 * The confirmation of every asa write: the change in words and the exact request body, then `Apply? [y/N]`. With
 * nobody to answer (--json, a pipe), or --yes without the version of the card it confirms, the asa refusal: the
 * preview on stderr, exit 2 `confirm_required`, and the command that confirms this change.
 */
export const confirmAsaWrite = async (options: ConfirmAsaWriteOptions): Promise<void> => {
    const { interactive, preview, signal, versionNamed, yes } = options;

    const refuse = (output: NodeJS.WritableStream): Error => {
        output.write(`${renderAsaPreview(preview)}\n`);

        return new CliError(
            `${preview.summary} changes your account. To confirm this change without a prompt, run:\n  ${preview.confirmCommand}`,
            exitCode.usage,
            'confirm_required',
        );
    };

    // --yes alone confirms whatever the card says when it is read, which may not be what the person saw
    if (yes && !versionNamed) {
        throw refuse(process.stderr);
    }

    await confirmAction({ effect: renderAsaPreview(preview), interactive, refuse, signal, yes });
};
