import type { Issue } from '../../core/errors.js';
import type { PushStore } from '../products/index.js';

export type CreateProductGroupInput = {
    name: string;
    store: PushStore;
};

const MAX_NAME_LENGTH = 64;

/** The server refuses it with product_group_create_not_supported before any call to FunnelFox Billing. */
const FUNNELFOX_BILLING_GROUP = 'FunnelFox Billing has no groups to create: its products are made in FunnelFox Billing, '
    + 'or by `products push --store funnelfox-billing`, which creates a product the organization lacks';

export const validateCreateProductGroup = (input: CreateProductGroupInput): Issue[] => {
    if (input.store === 'funnelfox-billing') {
        return [{ message: FUNNELFOX_BILLING_GROUP, path: 'store' }];
    }

    const name = input.name.trim();

    if (name === '') {
        return [{ message: 'must not be empty', path: 'name' }];
    }

    return name.length > MAX_NAME_LENGTH
        ? [{ message: `must be at most ${MAX_NAME_LENGTH} characters`, path: 'name' }]
        : [];
};
