import { isSdkError } from '../../sdk/core/errors.js';
import { CliError, toCliError } from '../errors.js';

import { withUnknownResult } from './unknown-result.js';

/**
 * The failures of a draft write that need a next step of their own: a 409 (the draft changed after its read), a
 * layout id that the draft does not hold, and a lost answer. The CLI never sends a write again on its own, so each
 * says what to run next, also as `hint` in --json. `again` is the next step after a 409; `read` the command that
 * reads the draft of this flow and app.
 */
export type DraftWriteSteps = {
    again: string;
    read: string;
};

const hintOf = (code: string | undefined, { again, read }: DraftWriteSteps): string | undefined => {
    if (code === 'flow_config_conflict') {
        return `Somebody changed the draft after your read, and nothing was written. ${again}`;
    }

    if (code === 'flow_draft_layout_unknown') {
        return `The layout id is wrong: the draft has no layout with it. Read the draft again with \`${read}\` and use its `
            + 'layout ids.';
    }

    return undefined;
};

const withDraftHint = (error: unknown, steps: DraftWriteSteps): unknown => {
    if (!isSdkError(error) || error.kind !== 'api') {
        return error;
    }

    const hint = hintOf(error.code, steps);
    const mapped = hint === undefined ? undefined : toCliError(error);

    if (hint === undefined || !(mapped instanceof CliError)) {
        return error;
    }

    return new CliError(`${error.message}\n${hint}`, mapped.exitCode, mapped.code, { cause: error, json: { ...mapped.json, hint } });
};

export const withDraftWriteHints = (error: unknown, steps: DraftWriteSteps): unknown => withUnknownResult(
    withDraftHint(error, steps),
    `Read the draft with \`${steps.read}\` before you run the write again: it can have passed.`,
);
