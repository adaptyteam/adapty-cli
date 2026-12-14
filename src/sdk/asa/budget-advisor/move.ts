import type { AdvisorRecommendation } from './model.js';

/** The share of its average daily spend the server's move leaves the donor: the stored move target is S × 0.8. */
const DONOR_KEEP = { denominator: 4n, numerator: 5n };

/** Money in ten-thousandths: exact for the server's two-decimal amounts and the spend it works out from them. */
const SCALE = 10_000n;
const CENT = 100n;

const MONEY = /^(\d+)(?:\.(\d{1,2}))?$/;

const toUnits = (value: null | string | undefined): bigint | undefined => {
    const match = value === null || value === undefined ? null : MONEY.exec(value.trim());

    if (match === null) {
        return undefined;
    }

    const [, whole = '0', fraction = ''] = match;

    return (BigInt(whole) * SCALE) + (BigInt(fraction.padEnd(2, '0')) * CENT);
};

/** Decimal's quantize to 0.01 in its default rounding, half to even, as the server rounds the receiver. */
const toCents = (units: bigint): string => {
    const remainder = units % CENT;
    const cents = (units / CENT) + (remainder > 50n || (remainder === 50n && (units / CENT) % 2n === 1n) ? 1n : 0n);

    return `${cents / CENT}.${String(cents % CENT).padStart(2, '0')}`;
};

const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);

/**
 * The receiver's new budget for an own donor amount, as the server plans it (the API has no preview of an apply, so
 * this repeats the server's rule until it has one): the donor's average daily spend S is the stored move target over
 * 0.8; the donor spends at most its budget B, so an own amount X frees min(S, B) - X, never below zero, and the
 * receiver gets that on top of its budget. Undefined when the card lacks one of the amounts or writes one the server
 * would not.
 */
export const receiverBudgetAfter = (recommendation: AdvisorRecommendation, donorAfter: string): string | undefined => {
    const stored = toUnits(recommendation.variants.find(variant => variant.variant_id === 'move')?.daily_budget);
    const budget = toUnits(recommendation.daily_budget);
    const receiver = toUnits(recommendation.receiver_daily_budget);
    const donor = toUnits(donorAfter);

    if (stored === undefined || budget === undefined || receiver === undefined || donor === undefined) {
        return undefined;
    }

    const spend = stored * DONOR_KEEP.numerator / DONOR_KEEP.denominator;
    const freed = min(spend, budget) - donor;

    return toCents(receiver + (freed > 0n ? freed : 0n));
};
