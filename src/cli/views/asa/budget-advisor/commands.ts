import { versionArg } from '../../../base/asa/index.js';

import type { ApplyAmount, CardVersion } from '../../../../sdk/asa/index.js';

/** The command lines the views hand to a person or an agent: each one names the version of the card it confirms. */

type WriteOptions = {
    key?: string | undefined;
    yes?: boolean | undefined;
};

const shellQuote = (value: string): string => `'${value.replaceAll('\'', '\'\\\'\'')}'`;

const tail = ({ key, yes }: WriteOptions): string[] => [
    ...(key === undefined ? [] : [`--idempotency-key ${key}`]),
    ...(yes === true ? ['--yes'] : []),
];

export const amountFlag = (amount: ApplyAmount): string =>
    ('variant_id' in amount ? `--variant ${amount.variant_id}` : `--daily-budget ${amount.daily_budget}`);

export const applyCommand = (
    id: string,
    amount: ApplyAmount,
    version: CardVersion,
    options: WriteOptions & { insurance?: boolean | undefined; seasonReturn?: boolean | undefined } = {},
): string => [
    'adapty asa budget-advisor apply',
    id,
    amountFlag(amount),
    `--refreshed-at ${versionArg(version)}`,
    ...(options.insurance === true ? ['--insurance'] : []),
    ...(options.seasonReturn === true ? ['--season-return'] : []),
    ...tail(options),
].join(' ');

export const dismissCommand = (
    id: string,
    reason: string,
    version: CardVersion,
    options: WriteOptions & { comment?: string | undefined } = {},
): string => [
    'adapty asa budget-advisor dismiss',
    id,
    `--reason ${reason}`,
    `--refreshed-at ${versionArg(version)}`,
    ...(options.comment === undefined ? [] : [`--comment ${shellQuote(options.comment)}`]),
    ...tail(options),
].join(' ');
