import { productPeriods } from './model.js';
import { blankStoreIdIssues, storeIdFields, storePairIssues, toStoreIdRequest } from './store-ids.js';

import type { Product, StoredProductPeriod } from './model.js';
import type { StoreIdInput, StoreIdRequest } from './store-ids.js';
import type { Issue } from '../../core/errors.js';

/**
 * A store field adds the binding of its store or replaces the whole stored one (a Google Play product ID with no
 * base plan ID means no base plan); an absent field keeps it. No field removes a binding.
 */
export type UpdateProductInput = StoreIdInput & {
    accessLevelId?: string | undefined;
    /** The server sets it only while the product has no price: a set price stays. */
    priceUsd?: number | undefined;
    title?: string | undefined;
};

/** The checks that need no stored product: they run before any request. */
export const validateUpdateProduct = (input: UpdateProductInput): Issue[] => {
    const nothing = input.title === undefined
        && input.accessLevelId === undefined
        && input.priceUsd === undefined
        && storeIdFields.every(field => input[field] === undefined);

    if (nothing) {
        return [{ message: 'nothing to update: pass a title, an access level, a USD price or a store ID' }];
    }

    const issues: Issue[] = [];

    if (input.title?.trim() === '') {
        issues.push({ message: 'must not be empty', path: 'title' });
    }

    issues.push(...blankStoreIdIssues(input));

    if (input.priceUsd !== undefined && !(Number.isFinite(input.priceUsd) && input.priceUsd >= 0)) {
        issues.push({ message: 'must be a number of 0 or more', path: 'priceUsd' });
    }

    return [...issues, ...storePairIssues(input)];
};

const storedPlayProductId = (stored: Product): string | undefined =>
    stored.vendor_products.play_store?.product_id ?? undefined;

/** A Google Play subscription has a base plan; a lifetime or one-time product has none. */
const subscriptionPeriods: readonly StoredProductPeriod[] = productPeriods.filter(period => period !== 'lifetime');

/** The checks that need the stored product: they run after its read and before the write. */
export const validateStoreChange = (stored: Product, input: UpdateProductInput): Issue[] => {
    if (input.androidProductId === undefined) {
        const noPlayProduct = input.androidBasePlanId !== undefined && storedPlayProductId(stored) === undefined;

        return noPlayProduct
            ? [{ fields: ['androidProductId'], message: 'needs {androidProductId}: the product has no Google Play product ID', path: 'androidBasePlanId' }]
            : [];
    }

    // The Play product ID and its base plan are one binding: sent alone, the ID would drop the stored base plan
    const hasBasePlan = subscriptionPeriods.includes(stored.period)
        || (stored.vendor_products.play_store?.base_plan_id ?? null) !== null;

    return input.androidBasePlanId === undefined && hasBasePlan
        ? [{ fields: ['androidProductId'], message: 'required with {androidProductId} for a subscription', path: 'androidBasePlanId' }]
        : [];
};

/** A base plan ID alone goes with the stored Google Play product ID: the server replaces a Play binding whole. */
const requestPlayProductId = (stored: Product, input: UpdateProductInput): string | undefined =>
    input.androidProductId ?? (input.androidBasePlanId === undefined ? undefined : storedPlayProductId(stored));

type UpdateProductRequest = StoreIdRequest & {
    access_level_id: string;
    price_usd?: number;
    title: string;
};

/** The server takes the whole product: the fields that are not given come from the stored one. */
export const toUpdateRequest = (stored: Product, input: UpdateProductInput): UpdateProductRequest => ({
    access_level_id: input.accessLevelId ?? stored.access_level_id,
    title: input.title ?? stored.title,
    ...(input.priceUsd === undefined ? {} : { price_usd: input.priceUsd }),
    ...toStoreIdRequest({ ...input, androidProductId: requestPlayProductId(stored, input) }),
});

type StoreField = keyof StoreIdInput;

/** Where the answer carries each store field: the bindings are keyed by store, and a price ID is a `base_plan_id`. */
const answerFields: Record<StoreField, { key: 'base_plan_id' | 'product_id'; store: string }> = {
    androidBasePlanId: { key: 'base_plan_id', store: 'play_store' },
    androidProductId: { key: 'product_id', store: 'play_store' },
    iosProductId: { key: 'product_id', store: 'app_store' },
    paddlePriceId: { key: 'base_plan_id', store: 'paddle' },
    paddleProductId: { key: 'product_id', store: 'paddle' },
    stripePriceId: { key: 'base_plan_id', store: 'stripe' },
    stripeProductId: { key: 'product_id', store: 'stripe' },
};

/**
 * The stores whose given IDs the answer does not carry. A server that does not know the store fields ignores
 * them and answers 200, so only the answer tells. A Google Play product ID with no base plan ID expects none.
 * The server saves an ID without its surrounding spaces.
 */
export const unsavedStores = (input: UpdateProductInput, answer: Product): string[] => {
    const playWithNoPlan = input.androidProductId !== undefined && input.androidBasePlanId === undefined;

    const expected: [StoreField, null | string][] = [
        ...storeIdFields.flatMap((field): [StoreField, string][] => {
            const value = input[field];

            return value === undefined ? [] : [[field, value.trim()]];
        }),
        ...(playWithNoPlan ? [['androidBasePlanId', null] satisfies [StoreField, null]] : []),
    ];

    const unsaved = expected
        .filter(([field, value]) => {
            const { key, store } = answerFields[field];

            return (answer.vendor_products[store]?.[key] ?? null) !== value;
        })
        .map(([field]) => answerFields[field].store);

    return [...new Set(unsaved)];
};
