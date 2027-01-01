/**
 * A warning that goes with an answer: one `Warning: <text>` line on stderr, written directly, because
 * `this.warn()` wraps it at the terminal width and adds a margin. Whether `--json` keeps it is the
 * caller's call: a size warning is only for a person, a fonts warning is said under `--json` too.
 */
export const writeWarning = (text: string): void => {
    process.stderr.write(`Warning: ${text}\n`);
};
