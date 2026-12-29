import type { PushStore } from './model.js';
import type { Issue } from '../../core/errors.js';

export type PushProductInput = {
    /** App Store: turn Family Sharing on. Off when not given; Apple does not let it be turned off later. */
    familySharable?: boolean | undefined;
    /** App Store, subscriptions only. */
    groupId?: string | undefined;
    /** Google Play, subscriptions only. */
    androidBasePlanId?: string | undefined;
    /** FunnelFox Billing, required there: the ID of the new price of the product `storeProductId`. */
    priceId?: string | undefined;
    /** A data URI of the review screenshot, required by the App Store. */
    screenshot?: string | undefined;
    store: PushStore;
    /** FunnelFox Billing: the product (a feature of the organization), an existing one or a new one. */
    storeProductId: string;
};

type StoreField = 'androidBasePlanId' | 'familySharable' | 'groupId' | 'priceId' | 'screenshot';

/** The one store each store-specific field goes with. */
const FIELD_STORES: Readonly<Record<StoreField, PushStore>> = {
    androidBasePlanId: 'play_store',
    familySharable: 'app_store',
    groupId: 'app_store',
    priceId: 'funnelfox-billing',
    screenshot: 'app_store',
};

const FIELD_OF: Readonly<Record<PushStore, string>> = {
    'app_store': 'an App Store field',
    'funnelfox-billing': 'a FunnelFox Billing field',
    'play_store': 'a Google Play field',
};

const STORE_NAMES: Readonly<Record<PushStore, string>> = {
    'app_store': 'the App Store',
    'funnelfox-billing': 'FunnelFox Billing',
    'play_store': 'Google Play',
};

const storeFields = Object.keys(FIELD_STORES) as StoreField[];

/**
 * An App Store push needs the review screenshot, a FunnelFox Billing push the price ID. A field of another store is
 * refused: the server would ignore it, and the user would think it was used.
 */
export const validatePushProduct = (input: PushProductInput): Issue[] => {
    const issues: Issue[] = [];

    if (input.storeProductId.trim() === '') {
        issues.push({ message: 'must not be empty', path: 'storeProductId' });
    }

    for (const field of storeFields) {
        const store = FIELD_STORES[field];

        if (input[field] !== undefined && store !== input.store) {
            issues.push({ message: `is ${FIELD_OF[store]}: it does not go with ${STORE_NAMES[input.store]}`, path: field });
        }
    }

    if (input.store === 'app_store' && input.screenshot === undefined) {
        issues.push({ message: 'is required for an App Store push', path: 'screenshot' });
    }

    if (input.store === 'funnelfox-billing' && input.priceId === undefined) {
        issues.push({ message: 'is required for a FunnelFox Billing push', path: 'priceId' });
    }

    if (input.priceId?.trim() === '') {
        issues.push({ message: 'must not be empty', path: 'priceId' });
    }

    return issues;
};

type PushProductRequest = {
    base_plan_id?: string;
    family_sharable?: boolean;
    group_id?: string;
    price_id?: string;
    screenshot?: string;
    store_product_id: string;
};

/** An App Store push always says whether Family Sharing is on, so the server default never decides it. */
export const toPushRequest = (input: PushProductInput): PushProductRequest => ({
    store_product_id: input.storeProductId,
    ...(input.store === 'app_store' ? { family_sharable: input.familySharable === true } : {}),
    ...(input.groupId === undefined ? {} : { group_id: input.groupId }),
    ...(input.androidBasePlanId === undefined ? {} : { base_plan_id: input.androidBasePlanId }),
    ...(input.priceId === undefined ? {} : { price_id: input.priceId }),
    ...(input.screenshot === undefined ? {} : { screenshot: input.screenshot }),
});
