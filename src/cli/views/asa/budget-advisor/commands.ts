import { versionArg } from '../../../base/asa/index.js';

import type { ApplyAmount, CardVersion } from '../../../../sdk/asa/index.js';

/**
 * The command lines the views hand to a person or an agent. Each one names everything it confirms (the version of the
 * card, the amount, the unfinished apply it finishes, the key), and every value goes through `shellArg`, so a copy
 * pasted into a shell runs as printed.
 */

type WriteOptions = {
    key?: string | undefined;
    yes?: boolean | undefined;
};

/** A value as one shell word: bare when nothing in it is special to a POSIX shell, single-quoted otherwise. */
export const shellArg = (value: string): string =>
    (/^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll('\'', '\'\\\'\'')}'`);

const tail = ({ key, yes }: WriteOptions): string[] => [
    ...(key === undefined ? [] : [`--idempotency-key ${shellArg(key)}`]),
    ...(yes === true ? ['--yes'] : []),
];

export const amountFlag = (amount: ApplyAmount): string =>
    ('variant_id' in amount ? `--variant ${shellArg(amount.variant_id)}` : `--daily-budget ${shellArg(amount.daily_budget)}`);

export type ApplyCommandOptions = WriteOptions & {
    insurance?: boolean | undefined;
    /** The `action_id` of the unfinished apply the command finishes. */
    resume?: string | undefined;
    seasonReturn?: boolean | undefined;
};

export const applyCommand = (
    id: string,
    amount: ApplyAmount,
    version: CardVersion,
    options: ApplyCommandOptions = {},
): string => [
    'adapty asa budget-advisor apply',
    shellArg(id),
    amountFlag(amount),
    `--refreshed-at ${shellArg(versionArg(version))}`,
    ...(options.resume === undefined ? [] : [`--resume ${shellArg(options.resume)}`]),
    ...(options.insurance === true ? ['--insurance'] : []),
    ...(options.seasonReturn === true ? ['--season-return'] : []),
    ...tail(options),
].join(' ');

export type DismissCommandOptions = WriteOptions & {
    /** The `action_id` of the unfinished apply the dismissal leaves half done. */
    abandon?: string | undefined;
    comment?: string | undefined;
};

export const dismissCommand = (
    id: string,
    reason: string,
    version: CardVersion,
    options: DismissCommandOptions = {},
): string => [
    'adapty asa budget-advisor dismiss',
    shellArg(id),
    // One of the fixed reasons, or the `<reason>` placeholder of a hint, which must not be quoted
    `--reason ${reason}`,
    `--refreshed-at ${shellArg(versionArg(version))}`,
    ...(options.abandon === undefined ? [] : [`--abandon ${shellArg(options.abandon)}`]),
    ...(options.comment === undefined ? [] : [`--comment ${shellArg(options.comment)}`]),
    ...tail(options),
].join(' ');
