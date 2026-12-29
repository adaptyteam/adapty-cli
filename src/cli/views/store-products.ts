import { printList } from '../../lib/output.js';

import type { StoreProduct, StoreProductList } from '../../sdk/adapty/index.js';

/**
 * The texts of the store products commands. The server decides what a write does (add, replace or rewrite), so the
 * questions say what can happen with a fixed text: the CLI reads nothing before it asks.
 */

/** The same-ID line of the help and the upsert question. */
export const SAME_ID_NOTE = 'An upsert with the same IDs rewrites the stored store product: it clears store_status, '
    + 'the App Store subscription_group_id and the Google Play fallback product.';

/**
 * What the server does with a funnelfox-billing pair new to the product or changed, for an app connected to FunnelFox
 * Billing; in the help of the upsert and of `products create`, and in the upsert question.
 */
export const FUNNELFOX_BILLING_CHECK = 'For an app connected to FunnelFox Billing (`stores status`), a funnelfox-billing '
    + 'pair new to the product or changed is checked before it is linked: the production organization must have the '
    + 'price price_id of the product product_id (400 funnelfox_billing_catalog_product_not_found), and no product of '
    + 'another app of the organization may link it (400 funnelfox_billing_price_linked_in_other_app). Then Adapty copies '
    + 'it into the sandbox organization when that lacks it: 409 funnelfox_billing_sandbox_price_conflict when the sandbox '
    + 'has the price ID for another product, 400 funnelfox_billing_key_missing when Adapty cannot create products there, '
    + '400 funnelfox_billing_refused with the reason of FunnelFox Billing. FunnelFox Billing busy or not answering: 429 '
    + 'funnelfox_billing_busy, 502 funnelfox_billing_unavailable or funnelfox_billing_access_denied. A refusal links '
    + 'nothing, and its errors name price_id. `stores catalog --store funnelfox-billing` lists the pairs to link. An app '
    + 'with no connection links the IDs as they are, unchecked.';

/** The hint for the duplicate refusal of the server, in the help of the upsert. */
export const DUPLICATE_NOTE = 'An ID that another product of the app has fails with 400 duplicate_vendor_product_store_id: '
    + 'find the product that has it with `products list`.';

const LEAVES = 'A replaced or removed store product takes its plans out of the product; the product in the store stays.';

/** The question of an upsert: `store` is the `store` of the body, as given. */
export const upsertEffect = (productId: string, store: unknown): string => {
    const named = typeof store === 'string' ? `the ${store} store product` : 'the store product of the body';

    const billing = store === 'funnelfox-billing'
        ? ' For an app connected to FunnelFox Billing, Adapty checks the pair in the production organization and copies it '
        + 'into the sandbox organization when it is not there.'
        : '';

    return `Link ${named} to product ${productId}: it is added, or it replaces the one of that store when its IDs `
        + `differ. ${LEAVES} ${SAME_ID_NOTE}${billing}`;
};

/** The question of a delete; the command reads nothing first, so it names the store product by its ID. */
export const deleteEffect = (productId: string, storeProductId: string): string =>
    `Remove store product ${storeProductId} from product ${productId}. ${LEAVES}`;

export const renderStoreProductList = (productId: string) => (list: StoreProductList): string => {
    if (list.data.length === 0) {
        return `Product ${productId} has no store products.`;
    }

    const lines: string[] = [];

    printList(list.data, line => lines.push(line));

    return lines.join('\n');
};

/** The store product of an upsert answer, with the server field names. */
export const renderStoreProduct = (storeProduct: StoreProduct): string => {
    const lines: string[] = [];

    printList([storeProduct], line => lines.push(line));

    return lines.join('\n');
};
