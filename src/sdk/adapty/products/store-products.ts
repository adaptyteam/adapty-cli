/**
 * One store product of a product as the dashboard reads and writes it: `store` (`app_store`, `play_store`, `stripe`,
 * `paddle`, `funnelfox-billing` or a custom store of the app), its `vendor_product_id` and the fields of that store.
 * The server owns the shape, so the CLI sends and prints it as it is: a list item goes back as an upsert body
 * unchanged, and the server alone refuses one (an old funnelfox-billing store product listed with price_id null).
 */
export type StoreProduct = {
    [field: string]: unknown;
    store: string;
    vendor_product_id?: null | string;
};

/** The answer of the store products list. */
export type StoreProductList = {
    data: StoreProduct[];
};
