import { Errors } from '@oclif/core';

import { exitCode, usageError } from '../errors.js';

import type { CliError } from '../errors.js';
import type { Hook, Interfaces } from '@oclif/core';

/** The topics whose commands take a key: a word typed after their command words can be the key. */
const GUARDED_TOPICS = new Set(['stores']);

/**
 * The longest run of `words` from the start that is a command or a topic. Only these words are printed: each of them is
 * the name of a command or a topic, so none is a value the user typed.
 */
export const knownWords = (words: readonly string[], ids: ReadonlySet<string>): string[] => {
    let known: string[] = [];

    for (let length = 1; length <= words.length; length += 1) {
        const prefix = words.slice(0, length);

        if (ids.has(prefix.join(':'))) {
            known = prefix;
        }
    }

    return known;
};

/**
 * The error of an argv that names no command, in a guarded topic. oclif reads each word typed before the first flag as
 * one more word of the command ID, so `stores status <value>` finds no command, and its own error prints the whole
 * argv, the value too. This one names only the command words that exist and counts the rest.
 */
export const notFoundError = (
    words: readonly string[],
    ids: ReadonlySet<string>,
    commands: ReadonlySet<string>,
): CliError => {
    const known = knownWords(words, ids);
    const named = known.join(' ');
    const extra = words.length - known.length;

    const counted = `${extra} word${extra === 1 ? '' : 's'} after \`adapty ${named}\` ${extra === 1 ? 'is' : 'are'} not printed, `
        + `as ${extra === 1 ? 'it' : 'one'} can be a key`;

    const lead = commands.has(known.join(':'))
        ? `\`adapty ${named}\` takes no argument: ${counted}. Give each value with its flag; a key goes only by the path `
        + 'of its file or by stdin (-).'
        : `No command of \`adapty ${named}\` matches: ${counted}.`;

    return usageError(`${lead} See \`adapty ${named} --help\`. Nothing was sent.`);
};

/** Whether a command ID is in a topic whose commands take a key. */
export const isGuarded = (id: string): boolean => GUARDED_TOPICS.has(id.split(':')[0] ?? '');

/** The error of a command ID that names no command, in a guarded topic; `undefined` for each other topic. */
export const guardedNotFound = (id: string, config: Interfaces.Config): CliError | undefined => {
    if (!isGuarded(id)) {
        return undefined;
    }

    const words = id.split(':');

    const commands = new Set(config.commandIDs);
    const ids = new Set([...commands, ...config.topics.map(topic => topic.name)]);

    return notFoundError(words, ids, commands);
};

/** Exits 2 with `error`. --json reads the error as each command prints it: on stdout, with the same exit code. */
export const refuse = (context: Hook.Context, error: CliError, argv: readonly string[]): never => {
    if (argv.includes('--json')) {
        context.log(JSON.stringify({ error: error.json }, null, 2));
        context.exit(exitCode.usage);
    }

    throw error;
};

/**
 * oclif runs this hook when the typed words name no command. For a guarded topic it exits 2 with an error that holds
 * no typed word; for each other topic it throws the error of oclif as it is.
 */
const hook: Hook.CommandNotFound = function (options) {
    const error = guardedNotFound(options.id, options.config);

    if (error === undefined) {
        throw new Errors.CLIError(`command ${options.id} not found`);
    }

    return refuse(this, error, options.argv ?? []);
};

export default hook;
