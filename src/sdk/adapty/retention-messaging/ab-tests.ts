import type { RetentionMode } from './model.js';
import type { Issue } from '../../core/errors.js';
import type { Http } from '../../core/http/index.js';

export const retentionAbTestStatuses = ['draft', 'live', 'completed'] as const;
export type RetentionAbTestStatus = (typeof retentionAbTestStatuses)[number];

/** `message_id` null is the variant "Without this audience": its subscribers go on to the next audience. */
export type RetentionAbTestVariant = { message_id: null | string; variant_id: string; weight: number };

export type RetentionAbTest = {
    ab_test_id: string;
    audience_id: null | string;
    audience_name: string;
    leader_p2bb: null | number;
    leader_variant_id: null | string;
    name: string;
    started_at: null | string;
    status: RetentionAbTestStatus;
    stopped_at: null | string;
    variants: RetentionAbTestVariant[];
    winner_variant_id: null | string;
};

export type RetentionAbTestAnswer = { data: RetentionAbTest };

/** `enabled` false: the app cannot create or start a test; a Live test still takes a stop. */
export type RetentionAbTestList = { data: RetentionAbTest[]; enabled: boolean };

export type RetentionAbTestResultRow = {
    p2bb: number;
    retained_users: number;
    retention_rate: number;
    save_rate: number;
    saved_revenue: number;
    saved_users: number;
    shown: number;
    subscriptions: number;
    variant_id: string;
    weight: number;
};

export type RetentionAbTestResults = {
    data: { capped_at: null | string; leader_variant_id: null | string; rows: RetentionAbTestResultRow[] };
};

export type AbTestVariantInput = { message_id: null | string; weight?: number | undefined };

export type CreateRetentionAbTestInput = {
    audienceId: string;
    mode: RetentionMode;
    name?: string | undefined;
    variants: readonly AbTestVariantInput[];
};

export type RetentionAbTestChange = {
    name?: string | undefined;
    variants?: readonly AbTestVariantInput[] | undefined;
};

export const validateRetentionAbTestChange = (change: RetentionAbTestChange): Issue[] =>
    (Object.values(change).every(value => value === undefined)
        ? [{ fields: ['name', 'variants'], message: 'name at least one change: {name} or {variants}' }]
        : []);

/** The A/B tests of the audiences. Each write is sent once. */
export const retentionAbTests = (http: Http, base: (appId: string) => string) => {
    const testPath = (appId: string, abTestId: string): string => `${base(appId)}/ab-tests/${abTestId}`;

    return {
        list: (appId: string, query: { mode: RetentionMode; status?: RetentionAbTestStatus | undefined }) =>
            http.get<RetentionAbTestList>(`${base(appId)}/ab-tests`, { query }),

        get: (appId: string, abTestId: string) => http.get<RetentionAbTestAnswer>(testPath(appId, abTestId)),

        create: (appId: string, { audienceId, mode, name, variants }: CreateRetentionAbTestInput) =>
            http.post<RetentionAbTestAnswer>(`${base(appId)}/ab-tests`, { audience_id: audienceId, mode, name, variants }),

        /** What is left out stays; `variants` replaces all of them. */
        update: (appId: string, abTestId: string, change: RetentionAbTestChange) =>
            http.put<RetentionAbTestAnswer>(testPath(appId, abTestId), change),

        /** 204, no body. */
        delete: (appId: string, abTestId: string) => http.delete<undefined>(testPath(appId, abTestId)),

        start: (appId: string, abTestId: string) => http.post<RetentionAbTestAnswer>(`${testPath(appId, abTestId)}/start`),

        /** `winnerVariantId` undefined is a stop with no winner: the audience keeps the first variant. */
        stop: (appId: string, abTestId: string, winnerVariantId: string | undefined) =>
            http.post<RetentionAbTestAnswer>(
                `${testPath(appId, abTestId)}/stop`,
                winnerVariantId === undefined ? {} : { winner_variant_id: winnerVariantId },
            ),

        results: (appId: string, abTestId: string, productId: string | undefined) =>
            http.get<RetentionAbTestResults>(`${testPath(appId, abTestId)}/results`, { query: { product_id: productId } }),
    };
};
