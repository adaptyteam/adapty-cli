import { readFile } from 'node:fs/promises';

import { Flags } from '@oclif/core';

import { errorCode, usageError } from '../errors.js';

/**
 * A secret (a private key, a shared secret, a service account key) comes only from a file or from stdin, never from
 * a flag value: a value on the command line stays in the shell history and in the process list. No error here prints
 * what the user gave, not even a path: a key pasted where the path goes is the key.
 */

const STDIN = '-';

const fileFlagText = (description: string) => ({
    description: `${description}, or - to read it from stdin. Never the key itself`,
    helpValue: 'PATH|-',
});

/** A flag that takes the path of a file that holds a secret, or `-` for stdin. */
export const secretFileFlag = (description: string, dependsOn: string[] = []) =>
    Flags.string({ ...fileFlagText(description), dependsOn });

/** `secretFileFlag` of a command that needs the secret. */
export const requiredSecretFileFlag = (description: string) =>
    Flags.string({ ...fileFlagText(description), required: true });

/**
 * Hidden flags under the names a person would try for the key itself (`--shared-secret=...`). They exist only so that
 * the CLI can refuse them without the value: oclif prints an unknown `--flag=value` back in its error.
 */
export const secretValueFlags = (names: readonly string[]) => Object.fromEntries(names.map(name => [
    name,
    Flags.string({ description: 'Refused: a key is never a flag value', hidden: true }),
]));

/** `values`: the hidden value flag of each secret and the file flag to use in its place. */
export const refuseSecretValues = (flags: Record<string, unknown>, values: Record<string, string>): void => {
    for (const [name, fileFlag] of Object.entries(values)) {
        if (flags[name] !== undefined) {
            throw usageError(`--${name} takes no key value: a key on the command line stays in the shell history. `
                + `Give the path of the key file with --${fileFlag} PATH, or pipe it with --${fileFlag} -. Nothing was sent.`);
        }
    }
};

/** What a person pastes in place of the path of a key: a PEM block, a JSON key file, more than one line. */
const looksLikeKey = (value: string): boolean => /-----BEGIN|PRIVATE KEY|[\n\r]/.test(value) || value.trimStart().startsWith('{');

const readStdin = async (stdin: NodeJS.ReadableStream): Promise<string> => {
    const chunks: Buffer[] = [];

    for await (const chunk of stdin) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }

    return Buffer.concat(chunks).toString('utf8');
};

const unreadable = (flag: string, error: unknown): Error => {
    const reason = errorCode(error) === 'ENOENT' ? 'no file at the given path' : `the file cannot be read (${errorCode(error) ?? 'unknown error'})`;

    return usageError(`--${flag}: ${reason}. The path is not printed, as it can be a key. Nothing was sent.`);
};

/** The secret of one flag: the text of the file, or all of stdin for `-`. */
export const readSecret = async (
    flag: string,
    source: string,
    stdin: NodeJS.ReadableStream = process.stdin,
): Promise<string> => {
    if (source !== STDIN && looksLikeKey(source)) {
        throw usageError(`--${flag} takes the path of the key file, not the key: a key on the command line stays in the `
            + `shell history. Give the path, or pipe the key with --${flag} -. The value is not printed. Nothing was sent.`);
    }

    let text: string;

    try {
        text = source === STDIN ? await readStdin(stdin) : await readFile(source, 'utf8');
    } catch (error) {
        throw unreadable(flag, error);
    }

    if (text.trim() === '') {
        throw usageError(`--${flag}: the ${source === STDIN ? 'input on stdin' : 'file'} is empty. Nothing was sent.`);
    }

    return text;
};

/**
 * The secrets of several flags, by flag name; a flag that was not given is left out. Only one of them can read stdin.
 */
export const readSecrets = async (sources: Record<string, string | undefined>): Promise<Record<string, string>> => {
    const given = Object.entries(sources).filter((entry): entry is [string, string] => entry[1] !== undefined);
    const fromStdin = given.filter(([, source]) => source === STDIN).map(([flag]) => `--${flag}`);

    if (fromStdin.length > 1) {
        throw usageError(`Only one key can come from stdin, but ${fromStdin.join(' and ')} both read it. Give the others by path.`);
    }

    const secrets: Record<string, string> = {};

    for (const [flag, source] of given) {
        secrets[flag] = await readSecret(flag, source);
    }

    return secrets;
};
