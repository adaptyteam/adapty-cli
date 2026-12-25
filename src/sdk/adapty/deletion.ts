/**
 * The answer to the archive of a paywall and to the delete of a placement, a product, a store product, a segment, an
 * access level, a profile or a custom attribute of a profile: its id and `deleted: true`. A flow archive answers with
 * the flow read back.
 */
export type Deletion = {
    deleted: true;
    id: string;
};
