import { leftTable } from './table.js';

import type { CatalogIntro, CatalogItem, CatalogPeriod, PushStore, StoreCatalog } from '../../sdk/adapty/index.js';

/**
 * The store catalog as a person picks an item from it: one row per item with the fields a link takes and the marks that
 * decide it, then how to link one. --json has every field, `vendor_product_id` among them.
 */

const NONE = '—';

const STORE_NAMES: Readonly<Record<PushStore, string>> = {
    'app_store': 'App Store',
    'funnelfox-billing': 'FunnelFox Billing',
    'play_store': 'Google Play',
};

const HEADERS: Readonly<Record<PushStore, string[]>> = {
    'app_store': ['Product ID', 'Type', 'Group ID', 'Linked here'],
    'funnelfox-billing': ['Product ID', 'Price ID', 'Title', 'Price', 'Intro', 'In sandbox', 'Linked in other app', 'Linked here'],
    'play_store': ['Product ID', 'Type', 'Base plan ID', 'Linked here'],
};

/** The upsert body of each store, with the column names in place of the values. */
const BODIES: Readonly<Record<PushStore, string>> = {
    'app_store': '{"store":"app_store","app_store_id":"<Product ID>","subscription_group_id":"<Group ID>"}',
    'funnelfox-billing': '{"store":"funnelfox-billing","product_id":"<Product ID>","price_id":"<Price ID>"}',
    'play_store': '{"store":"play_store","play_store_id":"<Product ID>","base_plan_id":"<Base plan ID>"}',
};

const yesNo = (value: boolean): string => (value ? 'yes' : 'no');

const INTRO_TYPES: Readonly<Record<string, string>> = { free_trial: 'free trial', paid_trial: 'paid trial' };

/** `free trial 7 days`, `paid trial 1 month at 0.99 USD`; the intro price is in the currency of the price. */
const introText = (intro: CatalogIntro | null, currency: string | undefined): string => {
    if (intro === null) {
        return NONE;
    }

    const unit = intro.period === 1 ? intro.unit?.replace(/s$/, '') : intro.unit;
    const length = intro.period === null || unit === null || unit === undefined ? '' : ` ${intro.period} ${unit}`;
    const price = intro.price === null ? '' : ` at ${intro.price}${currency === undefined ? '' : ` ${currency}`}`;

    return `${INTRO_TYPES[intro.type] ?? intro.type}${length}${price}`;
};

const rowOf = (item: CatalogItem): string[] => {
    const linked = yesNo(item.vendor_product_id !== null);

    switch (item.product_type) {
        case 'app_store_in_app': {
            return [item.store_product_id, 'in-app', NONE, linked];
        }

        case 'play_store_in_app': {
            return [item.store_product_id, 'in-app', NONE, linked];
        }

        case 'app_store_subscription': {
            return [item.store_product_id, 'subscription', item.subscription_group_id, linked];
        }

        case 'play_store_subscription': {
            return [item.store_product_id, 'subscription', item.base_plan_id, linked];
        }

        case 'funnelfox_billing': {
            return [
                item.store_product_id,
                item.price_id,
                item.product_title ?? NONE,
                item.price === null ? NONE : `${item.price.amount} ${item.price.currency}`,
                introText(item.intro, item.price?.currency),
                yesNo(item.in_sandbox),
                yesNo(item.linked_in_other_app),
                linked,
            ];
        }

        default: {
            // A type that the server added after this CLI: its ID, and every field in --json
            const id = (item as { store_product_id?: unknown }).store_product_id;

            return [typeof id === 'string' ? id : NONE];
        }
    }
};

const isFunnelfoxBilling = (item: CatalogItem): item is Extract<CatalogItem, { product_type: 'funnelfox_billing' }> =>
    item.product_type === 'funnelfox_billing';

/** A line for each mark that some row has, so a table with none of them stays short. */
const markNotes = (items: readonly CatalogItem[]): string[] => {
    const billing = items.filter(item => isFunnelfoxBilling(item));

    return [
        ...(billing.some(item => item.linked_in_other_app)
            ? ['Linked in other app "yes": another app of this FunnelFox Billing organization links it, and a link here is '
                + 'refused (funnelfox_billing_price_linked_in_other_app): one purchase would be recorded in both apps.']
            : []),
        ...(billing.some(item => !item.in_sandbox)
            ? ['In sandbox "no": Adapty copies it into the sandbox organization when you link it.']
            : []),
        ...(items.some(item => item.vendor_product_id !== null)
            ? ['Linked here "yes": a product of this app links it already (a deleted one too); its vendor_product_id is in '
                + '--json.']
            : []),
    ];
};

/** One table for the store of the command, then the link line and the notes of the marks the rows have. */
export const renderCatalog = (app: string, store: PushStore, period: CatalogPeriod) =>
    (catalog: StoreCatalog): string => {
        if (catalog.data.length === 0) {
            return `No ${STORE_NAMES[store]} products for the period ${period}.`;
        }

        return [
            leftTable([HEADERS[store], ...catalog.data.map(item => rowOf(item))]),
            '',
            `Link one to a product: adapty products store-products upsert --app ${app} --product PRODUCT_ID --file BODY.json, `
            + `with the body ${BODIES[store]}.`,
            ...markNotes(catalog.data),
        ].join('\n');
    };
