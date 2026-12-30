/**
 * App Store: a subscription group. Google Play: a subscription (`group_id` is its id in the store). FunnelFox
 * Billing: a product (a feature) of the production organization, also one with no price: `group_id` is its ID, the
 * `store_product_id` of a push at a new price, and `group_name` its description, or its ID without one.
 */
export type ProductGroup = {
    group_id: string;
    group_name: string;
};

/** The server answers the create with the name only; the id is in the list. */
export type CreatedProductGroup = {
    group_name: string;
};
