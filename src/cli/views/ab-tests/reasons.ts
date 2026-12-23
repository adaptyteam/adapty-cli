import type { predictReasons, probabilityReasons, pValueReasons } from '../../../sdk/adapty/index.js';

/**
 * What each reason code of an empty A/B value means, in one place for the table legend of
 * `ab-tests metrics` and the help of the commands that return the codes only in `--json`. A code the
 * server adds needs a text here, or the type check fails; a code this version does not know reads as
 * "not computed".
 */

export const PROBABILITY_REASON_TEXTS: Record<(typeof probabilityReasons)[number], string> = {
    arm_without_views: 'this arm has no viewers, so it is left out; the other arms are compared among themselves',
    calculation_failed: 'the model failed or gave no number',
    no_views: 'no arm has viewers',
    one_viewed_arm: 'only one arm has viewers: there is nothing to compare it with',
    other_arm_payers_exceed_viewers: 'another arm has more payers than viewers, so no arm is compared',
    payers_exceed_viewers: 'this arm has more payers than viewers, so no arm is compared',
};

export const P_VALUE_REASON_TEXTS: Record<(typeof pValueReasons)[number], string> = {
    more_than_two_arms: 'three or more arms and no control arm',
    no_conversion_rate: 'this arm or the arm it is compared with has no conversion rate',
    not_compared: 'the arms are not compared, see the P2BB',
    same_extreme_rate: 'both arms converted at 0 % or both at 100 %',
};

/** The 20 % is the server's gate (`active_trials_rate` on the dashboard): above it no prediction is made. */
export const PREDICT_REASON_TEXTS: Record<(typeof predictReasons)[number], string> = {
    arm_without_purchases: 'the prediction of the test is certain and this arm has no purchases in it',
    no_purchases: 'no purchases to predict from',
    not_certain: 'the prediction is not certain enough to show',
    nothing_to_compare: 'no arm of the test has a P2BB',
    trials_active: 'more than 20 % of the trials of the test are still active',
    unavailable: 'the prediction could not be computed',
};

/** `code` (what it means), … in the order of the SDK list, for a help text. */
export const glossary = (codes: readonly string[], texts: Readonly<Record<string, string>>): string =>
    codes.map(code => `${code} (${texts[code] ?? 'not computed'})`).join(', ');
