import { Args, Flags } from '@oclif/core';

import { usageError } from '../errors.js';

import { uuidParser } from './uuid.js';

const PRODUCT_ID_HINT = 'Invalid product ID format.';

export const productFlag = {
    product: Flags.string({
        description: 'Product ID (UUID)',
        parse: uuidParser(PRODUCT_ID_HINT),
        required: true,
    }),
};

export const productIdArg = {
    product_id: Args.string({
        description: 'Product ID (UUID)',
        parse: uuidParser(PRODUCT_ID_HINT),
        required: true,
    }),
};

/** A plain decimal, no sign, exponent or hex: the range is a rule of the sdk. */
export const isAmount = (text: string): boolean => /^\d+(\.\d+)?$/.test(text);

export const amountFlag = Flags.custom<number>({
    parse: (input) => {
        const amount = input.trim();

        return isAmount(amount)
            ? Promise.resolve(Number(amount))
            : Promise.reject(usageError(`Expected a number, got "${input}".`));
    },
});

/** The store bindings of `products create` and `products update`: one spelling and one help text for both. */
export const storeBindingFlags = {
    'ios-product-id': Flags.string({ description: 'iOS product ID', helpGroup: 'STORE BINDINGS' }),
    'android-product-id': Flags.string({ description: 'Android product ID', helpGroup: 'STORE BINDINGS' }),
    'android-base-plan-id': Flags.string({ description: 'Android base plan ID', helpGroup: 'STORE BINDINGS' }),
    'stripe-product-id': Flags.string({ description: 'Stripe product ID (requires --stripe-price-id)', helpGroup: 'STORE BINDINGS' }),
    'stripe-price-id': Flags.string({ description: 'Stripe price ID (requires --stripe-product-id)', helpGroup: 'STORE BINDINGS' }),
    'paddle-product-id': Flags.string({ description: 'Paddle product ID (requires --paddle-price-id)', helpGroup: 'STORE BINDINGS' }),
    'paddle-price-id': Flags.string({ description: 'Paddle price ID (requires --paddle-product-id)', helpGroup: 'STORE BINDINGS' }),
};

type StoreBindingValues = { [K in keyof typeof storeBindingFlags]?: string | undefined };

/** The one place where the store flag names meet the sdk field names. */
export const storeIdInput = (flags: StoreBindingValues) => ({
    androidBasePlanId: flags['android-base-plan-id'],
    androidProductId: flags['android-product-id'],
    iosProductId: flags['ios-product-id'],
    paddlePriceId: flags['paddle-price-id'],
    paddleProductId: flags['paddle-product-id'],
    stripePriceId: flags['stripe-price-id'],
    stripeProductId: flags['stripe-product-id'],
});
