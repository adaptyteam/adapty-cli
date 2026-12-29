import type { AbTestPlacement, AbTestType } from '../ab-tests/index.js';

/**
 * A crossplacement test: one set of variants that runs on several placements at once. The entity as
 * the server sends it; the types and the states are those of the regular tests.
 */

export type CrossAbTestVariantSummary = {
    title: string;
    weight: number;
};

/** What a variant shows on one placement of a paywall test. */
export type CrossAbTestPaywall = {
    paywall_id: string;
    paywall_title: string;
    placement_id: string;
    placement_title: string;
    /** The id of the arm that the app SDK reports. */
    variation_id: null | string;
};

/** What a variant shows on one placement of a flow test. */
export type CrossAbTestFlow = {
    flow_id: string;
    flow_name: string;
    placement_id: string;
    placement_title: string;
    variation_id: null | string;
};

/** One entry for each placement of the test: in `paywalls` or in `flows`, by the type of the test. */
export type CrossAbTestVariant = CrossAbTestVariantSummary & {
    flows: CrossAbTestFlow[];
    paywalls: CrossAbTestPaywall[];
};

type CrossAbTestBase = {
    ab_test_id: string;
    placements: AbTestPlacement[];
    /** `[]` is "All users", `null` is no audience at all (a draft that has none planned). */
    segment_ids: null | string[];
    started_at: null | string;
    /** Not the AbTestState union: the server owns this list and may grow it without asking us. */
    state: string;
    stopped_at: null | string;
    title: string;
    type: AbTestType;
};

/** What list answers with: the variants have no content there. */
export type CrossAbTestSummary = CrossAbTestBase & {
    /** Whether the owner of the token starred it. Only a list has it; an older server leaves it out. */
    is_favorite?: boolean;
    variants: CrossAbTestVariantSummary[];
};

export type CrossAbTestDetail = CrossAbTestBase & {
    goal: string;
    variants: CrossAbTestVariant[];
};
