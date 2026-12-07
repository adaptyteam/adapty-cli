import { getHelpFlagAdditions, normalizeArgv } from '@oclif/core/help';
import { helpAddition } from '@oclif/core/run';

import { nonexistentFlagsError } from '../input/secret.js';

import { guardedNotFound, isGuarded, refuse } from './command-not-found.js';

import type { Hook, Interfaces } from '@oclif/core';

/** The flags of the `help` command of `@oclif/plugin-help`. */
const HELP_COMMAND_FLAGS = new Set(['--nested-commands', '-n']);

/**
 * The command ID whose help this run shows, read from the words as the help class reads it: the words after the `help`
 * command with no flag (the help command parses its flags out in each position: `help -n stores ...`,
 * `help --x=<value> stores ...`), or the ID of a run with --help. `undefined` when the run shows no help.
 */
const helpSubject = (id: string | undefined, argv: string[], config: Interfaces.Config): string | undefined => {
    if (id === 'help') {
        const [subject] = normalizeArgv(config, argv.filter(arg => !arg.startsWith('-')));

        return subject;
    }

    return helpAddition(argv, config) ? id : undefined;
};

/**
 * The flags of `help stores ...` that the help command does not have. Its parse error prints each one as typed, with
 * its `=value`: `help stores app-store set --shared-secret=<key>` would print the key.
 */
const unknownHelpFlags = (argv: readonly string[], config: Interfaces.Config): string[] => {
    const helpFlags = getHelpFlagAdditions(config);

    return argv.filter(arg => arg.startsWith('-') && !helpFlags.includes(arg) && !HELP_COMMAND_FLAGS.has(arg));
};

/**
 * oclif shows help before it looks for the command, and the help error of a command ID that names no command prints
 * the whole ID: `stores status <value> --help` and `help stores status <value>` would print the value. For a guarded
 * topic this hook gives the error of the `command_not_found` hook in its place, and refuses a flag of `help stores ...`
 * as a stores command refuses it; each other argv goes on as it is.
 */
const hook: Hook.Init = function (options) {
    const { argv, config, id } = options;
    const subject = helpSubject(id, argv, config);

    if (subject === undefined) {
        return Promise.resolve();
    }

    const unknownFlags = id === 'help' && isGuarded(subject) ? unknownHelpFlags(argv, config) : [];

    if (unknownFlags.length > 0) {
        refuse(this, nonexistentFlagsError(unknownFlags), argv);
    }

    if (config.findCommand(subject) || config.findTopic(subject)) {
        return Promise.resolve();
    }

    const error = guardedNotFound(subject, config);

    if (error !== undefined) {
        refuse(this, error, argv);
    }

    return Promise.resolve();
};

export default hook;
