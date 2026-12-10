import type { Issue } from '../../core/errors.js';

/** The store bindings that the create and the update of a product send: one field for each server field. */
export type StoreIdInput = {
    androidBasePlanId?: string | undefined;
    androidProductId?: string | undefined;
    iosProductId?: string | undefined;
    paddlePriceId?: string | undefined;
    paddleProductId?: string | undefined;
    stripePriceId?: string | undefined;
    stripeProductId?: string | undefined;
};

type StoreIdField = keyof StoreIdInput;

export const storeIdFields = [
    'iosProductId',
    'androidProductId',
    'androidBasePlanId',
    'stripeProductId',
    'stripePriceId',
    'paddleProductId',
    'paddlePriceId',
] as const satisfies readonly StoreIdField[];

// The server reads a blank id as absent, so a pair check there would not match this one.
export const blankStoreIdIssues = (input: StoreIdInput): Issue[] =>
    storeIdFields
        .filter(field => input[field]?.trim() === '')
        .map(field => ({ message: 'must not be empty', path: field }));

/** The server takes the ids of a Stripe or Paddle pair both or neither. */
const pairIssues = (input: StoreIdInput, a: StoreIdField, b: StoreIdField): Issue[] => {
    if ((input[a] === undefined) === (input[b] === undefined)) {
        return [];
    }

    const [missing, given] = input[a] === undefined ? [a, b] : [b, a];

    return [{ fields: [given], message: `required with {${given}}`, path: missing }];
};

export const storePairIssues = (input: StoreIdInput): Issue[] => [
    ...pairIssues(input, 'stripeProductId', 'stripePriceId'),
    ...pairIssues(input, 'paddleProductId', 'paddlePriceId'),
];

export type StoreIdRequest = {
    android_base_plan_id?: string;
    android_product_id?: string;
    ios_product_id?: string;
    paddle_price_id?: string;
    paddle_product_id?: string;
    stripe_price_id?: string;
    stripe_product_id?: string;
};

/** Only the given fields: an absent one keeps the stored binding of its store. */
export const toStoreIdRequest = (input: StoreIdInput): StoreIdRequest => ({
    ...(input.iosProductId === undefined ? {} : { ios_product_id: input.iosProductId }),
    ...(input.androidProductId === undefined ? {} : { android_product_id: input.androidProductId }),
    ...(input.androidBasePlanId === undefined ? {} : { android_base_plan_id: input.androidBasePlanId }),
    ...(input.stripeProductId === undefined ? {} : { stripe_product_id: input.stripeProductId }),
    ...(input.stripePriceId === undefined ? {} : { stripe_price_id: input.stripePriceId }),
    ...(input.paddleProductId === undefined ? {} : { paddle_product_id: input.paddleProductId }),
    ...(input.paddlePriceId === undefined ? {} : { paddle_price_id: input.paddlePriceId }),
});
