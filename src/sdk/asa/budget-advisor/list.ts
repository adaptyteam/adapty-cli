import type { AdvisorConfidence, AdvisorKind, AdvisorStatus } from './model.js';

/** Filters of the live recommendations; one left out matches every row. Values go out as given. */
export type ListInput = {
    adamId?: number | undefined;
    campaignGroupId?: string | undefined;
    confidences?: readonly AdvisorConfidence[] | undefined;
    kinds?: readonly AdvisorKind[] | undefined;
    statuses?: readonly AdvisorStatus[] | undefined;
};

/** Only the filters the caller set: the server takes an absent one as "any" (statuses: every live one). */
export const listBody = (input: ListInput): Record<string, unknown> => ({
    ...(input.adamId === undefined ? {} : { adam_id: input.adamId }),
    ...(input.campaignGroupId === undefined ? {} : { campaign_group_id: input.campaignGroupId }),
    ...(input.confidences === undefined ? {} : { confidences: input.confidences }),
    ...(input.kinds === undefined ? {} : { kinds: input.kinds }),
    ...(input.statuses === undefined ? {} : { statuses: input.statuses }),
});
