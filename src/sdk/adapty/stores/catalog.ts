/**
 * The catalog of a store: its products as the dashboard product form lists them to link one to an Adapty product, as
 * the server sends them. Each item is told apart by `product_type`; the CLI reads no rule into it.
 */
import type { Paginated } from '../pagination.js';

/**
 * The period of the Adapty product to link, as the dashboard names it. The App Store and Google Play list their in-app
 * products for `lifetime`, `nonsubscriptions`, `uncategorised` and `consumable`, and their subscriptions for the
 * others; FunnelFox Billing lists the prices that renew by the period (`lifetime`: paid once).
 */
export const catalogPeriods = [
    'weekly',
    'monthly',
    'two_months',
    'trimonthly',
    'semiannual',
    'annual',
    'lifetime',
    'nonsubscriptions',
    'uncategorised',
    'consumable',
] as const;
export type CatalogPeriod = (typeof catalogPeriods)[number];

type Linked = {
    /** The store product of this app that links the item already (a deleted product of the app too), or null. */
    vendor_product_id: null | string;
};

export type AppStoreCatalogItem = Linked & (
    | { product_type: 'app_store_in_app'; store_product_id: string }
    | { product_type: 'app_store_subscription'; store_product_id: string; subscription_group_id: string }
);

/** A Google Play subscription comes once for each base plan. */
export type PlayStoreCatalogItem = Linked & (
    | { base_plan_id: string; product_type: 'play_store_subscription'; store_product_id: string }
    | { product_type: 'play_store_in_app'; store_product_id: string }
);

/** An amount as a decimal string, with the digits of its currency. */
export type CatalogPrice = { amount: string; currency: string };

/** `price` is null for a free trial; `unit` is `minutes`, `days`, `weeks`, `months` or `years`. */
export type CatalogIntro = {
    period: null | number;
    price: null | string;
    type: string;
    unit: null | string;
};

/**
 * One product (a feature of the production organization, `store_product_id`) of one price (`price_id`).
 * `in_sandbox`: the sandbox organization has the same product at the same price; when false, a link copies it there.
 * `linked_in_other_app`: a product of another app connected to the same production organization links it (a deleted
 * one too), so a link here is refused with `funnelfox_billing_price_linked_in_other_app`.
 */
export type FunnelfoxBillingCatalogItem = Linked & {
    in_sandbox: boolean;
    intro: CatalogIntro | null;
    linked_in_other_app: boolean;
    price: CatalogPrice | null;
    price_id: string;
    product_title: null | string;
    product_type: 'funnelfox_billing';
    store_product_id: string;
};

export type CatalogItem = AppStoreCatalogItem | FunnelfoxBillingCatalogItem | PlayStoreCatalogItem;

/** All items in one page. */
export type StoreCatalog = Paginated<CatalogItem>;
