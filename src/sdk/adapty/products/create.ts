import { blankStoreIdIssues, storePairIssues, toStoreIdRequest } from './store-ids.js';

import type { ProductPeriod } from './model.js';
import type { StoreIdInput, StoreIdRequest } from './store-ids.js';
import type { Issue } from '../../core/errors.js';

export type CreateProductInput = StoreIdInput & {
    accessLevelId: string;
    period: ProductPeriod;
    priceUsd?: number | undefined;
    title: string;
};

export const validateCreateProduct = (input: CreateProductInput): Issue[] => {
    const issues: Issue[] = [];

    if (input.title.trim() === '') {
        issues.push({ message: 'must not be empty', path: 'title' });
    }

    issues.push(...blankStoreIdIssues(input));

    if (input.priceUsd !== undefined && !(Number.isFinite(input.priceUsd) && input.priceUsd >= 0)) {
        issues.push({ message: 'must be a number of 0 or more', path: 'priceUsd' });
    }

    if (input.androidBasePlanId !== undefined && input.androidProductId === undefined) {
        issues.push({ fields: ['androidProductId'], message: 'needs {androidProductId}', path: 'androidBasePlanId' });
    }

    if (input.androidProductId !== undefined && input.androidBasePlanId === undefined && input.period !== 'lifetime') {
        issues.push({
            fields: ['androidProductId'],
            message: 'required with {androidProductId} for a subscription',
            path: 'androidBasePlanId',
        });
    }

    return [...issues, ...storePairIssues(input)];
};

type CreateProductRequest = StoreIdRequest & {
    access_level_id: string;
    period: ProductPeriod;
    price_usd?: number;
    title: string;
};

export const toCreateRequest = (input: CreateProductInput): CreateProductRequest => ({
    access_level_id: input.accessLevelId,
    period: input.period,
    title: input.title,
    ...(input.priceUsd === undefined ? {} : { price_usd: input.priceUsd }),
    ...toStoreIdRequest(input),
});
