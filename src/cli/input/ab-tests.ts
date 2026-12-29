import { Args, Flags } from '@oclif/core';

import {
    abTestStates, abTestTypes, predictReasons, probabilityReasons, pValueReasons, stopContent,
} from '../../sdk/adapty/index.js';
import { usageError } from '../errors.js';
import { glossary, P_VALUE_REASON_TEXTS, PREDICT_REASON_TEXTS, PROBABILITY_REASON_TEXTS } from '../views/ab-tests/reasons.js';

import { favoritesFlag } from './favorites.js';
import { pageParams, paginationFlags } from './pagination.js';
import { uuidParser } from './uuid.js';

import type { AbTestType, FlowArm, ListAbTestsParams, PaywallArm, StopAbTestInput } from '../../sdk/adapty/index.js';

const TEST_ID_HINT = 'Invalid A/B test ID format. Run `adapty ab-tests list --app <app>` to find the test ID.';
const CROSS_TEST_ID_HINT = 'Invalid A/B test ID format. Run `adapty cross-ab-tests list --app <app>` to find the test ID.';

/** A flag value that is an id: the hint names the command that lists the ids, as `appIdFlag` does. */
const idParser = (what: string, whereToLook: string) => uuidParser(`Invalid ${what} ID format. ${whereToLook}`);

const placementParser = idParser('placement', 'Run `adapty placements list --app <app>` to find it.');
const segmentParser = idParser('segment', 'Run `adapty segments list --app <app>` to find it.');
const contentParser = idParser('content', 'Run `adapty paywalls list --app <app>` or `adapty flows list --app <app>` to find it.');

/** What the numbers of the A/B metrics mean, in the help of the commands that print them. */
export const metricsNumbersHelp = {
    notComputed: 'P2BB is the chance, in percent, that an arm is the best by revenue per viewer. '
        + 'When the arms are not compared it is empty (null in --json) on every arm, and so is the p-value, for any one of three reasons: '
        + 'fewer than two arms have viewers (a lone arm, as in a period or a filter where only one arm has rows, or no views on any arm); '
        + 'an arm has more payers than viewers (purchases counted while the view was never logged); or the model gave no number. '
        + 'The revenue per 1,000 viewers and its range stay. '
        + 'Otherwise only an arm without viewers has an empty P2BB (never 0): it is left out and its range is 0 / 0 / 0, '
        + 'while the other arms are compared among themselves (such a test has three or more arms, so no arm has a p-value). '
        + 'In a period all of this holds for each period on its own: an arm of a flow test with no views in that period, '
        + 'or of a paywall test with no views from the start of the window to the end of that period, is empty there, not 0. '
        + 'P2BB 0 on one arm beside an arm above 0 is a real 0. '
        + 'The same P2BB on every arm with viewers, with no purchase on any arm, is no result: there is nothing to tell apart. '
        + 'Why a value is empty is a code next to it, probability_reason and p_value_reason (null when the value is there), '
        + 'in --json and --csv; the table marks the empty cell (— [1]) and explains each mark under the table. '
        + `P2BB: ${probabilityReasons.join(', ')}; p-value: ${pValueReasons.join(', ')}. `
        + 'A code this version does not know reads as not computed. ',
    range: 'The range is the 99 % range of revenue per 1,000 unique viewers (low / mean / high). Revenue is net of refunds, '
        + 'so the mean is below 0 where refunds outweigh purchases. The range is always ordered and holds the mean: '
        + 'with 50 payers (users of the arm whose net revenue is at least 0.01 USD) or more it is the model\'s range, stretched to the mean '
        + 'when the mean is outside it; with 1 to 49 payers it is 0, the mean and two times the mean (two times the mean, the mean and 0 '
        + 'for a negative mean); with no payers it runs from 0 to the mean (the mean, the mean and 0 for a negative mean; '
        + '0, 0 and 0 only with no revenue or no viewers). ',
    pValue: 'The p-value exists only for a flow test with exactly two arms; it is empty (null in --json) when it is not computed '
        + 'or with three or more arms.',
};

/**
 * What the arms of an A/B test carry in a placement tree, for the help of `placements metrics get`:
 * the table and `--csv` show none of it, so the help names every code with its meaning.
 */
export const placementArmsHelp = 'In --json, an arm of an A/B test in the tree carries its weight, the 99 % range of revenue per 1,000 viewers '
    + '(low_boundary, average_per_1000, upper_boundary) and probability, the P2BB (the chance, in percent, that the arm is the best by revenue per viewer); '
    + 'the table and --csv show none of these. A flow placement has them on every variation, with p_value (a flow test with exactly two arms); '
    + 'a flow shown alone, with no weight, has a null P2BB, a null p_value and both reasons null: it is compared with nothing. '
    + 'A paywall placement has them only on a variant of a cross A/B test, with predicted_probability, the P2BB the revenue prediction gives it; '
    + 'an arm of a regular paywall A/B test has only its weight. '
    + 'An empty P2BB is null, never 0, and the code next to it says why (null while the value is a number): '
    + `probability_reason: ${glossary(probabilityReasons, PROBABILITY_REASON_TEXTS)}; `
    + `p_value_reason: ${glossary(pValueReasons, P_VALUE_REASON_TEXTS)}; `
    + `predicted_probability_reason: ${glossary(predictReasons, PREDICT_REASON_TEXTS)}. `
    + 'A code not named here means the value is not computed.';

export const abTestIdArg = {
    ab_test_id: Args.string({
        description: 'A/B test ID (UUID)',
        parse: uuidParser(TEST_ID_HINT),
        required: true,
    }),
};

export const crossAbTestIdArg = {
    ab_test_id: Args.string({
        description: 'Crossplacement A/B test ID (UUID)',
        parse: uuidParser(CROSS_TEST_ID_HINT),
        required: true,
    }),
};

const ARM_USAGE = 'Arms are a JSON array: [{"paywall_id": "<id>", "weight": 50, "title": "A"}, ...] '
    + '(--flows: the same with "flow_id"). "title" is optional.';

/**
 * The shape of one arm, as the flag takes it. Only the shape: the weights, the number of arms and
 * the content are the backend's rules and reach the user with its text.
 */
const parseArms = <Arm extends FlowArm | PaywallArm>(raw: string, idKey: 'flow_id' | 'paywall_id'): Arm[] => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch {
        throw usageError(`The arms are not valid JSON. ${ARM_USAGE}`);
    }

    if (!Array.isArray(parsed)) {
        throw usageError(`The arms must be a JSON array. ${ARM_USAGE}`);
    }

    return parsed.map((item: unknown, index): Arm => {
        const arm = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
        const id = arm[idKey];
        const { title, weight } = arm;

        if (typeof id !== 'string' || typeof weight !== 'number' || !Number.isInteger(weight)) {
            throw usageError(`Arm ${String(index + 1)} needs "${idKey}" (a string) and "weight" (an integer). ${ARM_USAGE}`);
        }

        if (title !== undefined && title !== null && typeof title !== 'string') {
            throw usageError(`Arm ${String(index + 1)}: "title" must be a string. ${ARM_USAGE}`);
        }

        // Named keys only: whatever else the JSON carries never reaches the server
        return (title === undefined ? { [idKey]: id, weight } : { [idKey]: id, title, weight }) as Arm;
    });
};

/** Spread into create, update and replace: `static flags = { ...abTestWriteFlags }`. */
export const abTestWriteFlags = {
    flows: Flags.custom<FlowArm[]>({
        description: 'Arms of a flow test as JSON: [{"flow_id": "<id>", "weight": 50, "title": "A"}, ...]',
        exactlyOne: ['paywalls', 'flows'],
        parse: input => Promise.resolve(parseArms<FlowArm>(input, 'flow_id')),
    })(),
    goal: Flags.string({ default: '', description: 'What the test is meant to show' }),
    paywalls: Flags.custom<PaywallArm[]>({
        description: 'Arms of a paywall test as JSON: [{"paywall_id": "<id>", "weight": 50, "title": "A"}, ...]',
        exactlyOne: ['paywalls', 'flows'],
        parse: input => Promise.resolve(parseArms<PaywallArm>(input, 'paywall_id')),
    })(),
    title: Flags.string({ description: 'Test title', required: true }),
};

export const requiredPlacementFlag = (description: string) => ({
    placement: Flags.string({ description, parse: placementParser, required: true }),
});

/**
 * The page and the filters of a list, for the regular and for the crossplacement tests. An id filter may repeat:
 * the tests of any given id match.
 */
export const abTestListFlags = {
    ...paginationFlags,
    ...favoritesFlag,
    placement: Flags.string({
        description: 'Only the tests of this placement (ID); repeat it for several placements',
        multiple: true,
        parse: placementParser,
    }),
    search: Flags.string({ description: 'Only the tests whose title has this text' }),
    segment: Flags.string({
        description: 'Only the tests that run for exactly this segment (ID); repeat it for several segments',
        multiple: true,
        parse: segmentParser,
    }),
    state: Flags.option({
        description: 'Only the tests in this state',
        options: abTestStates,
    })(),
    type: Flags.option({
        default: 'flow',
        description: 'Which tests to list: flow tests or paywall tests',
        options: abTestTypes,
    })(),
};

type AbTestListFlags = Parameters<typeof pageParams>[0] & Pick<ListAbTestsParams, 'search' | 'state' | 'type'> & {
    favorites?: boolean | undefined;
    placement?: string[] | undefined;
    segment?: string[] | undefined;
};

/** The one place where the list flags meet sdk field names. */
export const abTestListParams = (flags: AbTestListFlags): ListAbTestsParams => ({
    ...pageParams(flags),
    favoritesOnly: flags.favorites,
    placementIds: flags.placement,
    search: flags.search,
    segmentIds: flags.segment,
    state: flags.state,
    type: flags.type,
});

/** At most one of the two: none is no planned audience. `note` is added to both descriptions. */
export const plannedAudienceFlags = (note?: string) => {
    const suffix = note === undefined ? '' : `. ${note}`;

    return {
        'all-users': Flags.boolean({
            description: `Plan the test for All users${suffix}`,
            exclusive: ['segment'],
        }),
        'segment': Flags.string({
            description: `Plan the test for one segment (ID)${suffix}`,
            exclusive: ['all-users'],
            parse: segmentParser,
        }),
    };
};

/** Exactly one of the two: the audience of a start is chosen on purpose. */
export const runningAudienceFlags = {
    'all-users': Flags.boolean({
        description: 'Run the test for All users',
        exactlyOne: ['segment', 'all-users'],
    }),
    'segment': Flags.string({
        description: 'Run the test for one segment (ID)',
        exactlyOne: ['segment', 'all-users'],
        parse: segmentParser,
    }),
};

/** `--segment X` is `["X"]`, `--all-users` is `[]`, none is not sent. */
export const segmentIds = (flags: { 'all-users'?: boolean | undefined; 'segment'?: string | undefined }): string[] | undefined => {
    if (flags.segment !== undefined) {
        return [flags.segment];
    }

    return flags['all-users'] === true ? [] : undefined;
};

/** The audience of a start: `--segment X` is `["X"]`; `exactlyOne` makes anything else `--all-users`, which is `[]`. */
export const runningSegmentIds = (flags: { segment?: string | undefined }): string[] =>
    (flags.segment === undefined ? [] : [flags.segment]);

/** Exactly one: the content that the audience shows after the stop, or nothing. */
export const stopFlags = {
    'no-content': Flags.boolean({
        description: 'Show nothing: the audience is removed from the placement (refused on All users)',
        exactlyOne: ['winner', 'other', 'no-content'],
    }),
    'other': Flags.string({
        description: 'Show other content (a paywall of a paywall test, a flow of a flow test) instead',
        exactlyOne: ['winner', 'other', 'no-content'],
        parse: contentParser,
    }),
    'winner': Flags.string({
        description: 'Show the content of this arm (paywall or flow ID) to the whole audience',
        exactlyOne: ['winner', 'other', 'no-content'],
        parse: contentParser,
    }),
};

/** The server names the content kind in the field: the type of the test decides which one is sent. */
export const stopInput = (
    type: AbTestType,
    flags: { 'no-content'?: boolean | undefined; 'other'?: string | undefined; 'winner'?: string | undefined },
): StopAbTestInput => {
    if (flags.winner !== undefined) {
        return stopContent(type, { id: flags.winner, kind: 'winner' });
    }

    if (flags.other !== undefined) {
        return stopContent(type, { id: flags.other, kind: 'other' });
    }

    return {};
};
