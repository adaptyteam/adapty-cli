import type { Issue } from '../../core/errors.js';

/**
 * The layout of the FunnelFox Billing web checkout of the app. It applies to a checkout on Primer only; on Stripe or
 * Adyen the checkout looks the same whatever it is. `express` is the default, `classic` keeps its own colors.
 */
export const checkoutTemplates = ['express', 'wallet-first', 'tiles', 'classic'] as const;
export type CheckoutTemplate = (typeof checkoutTemplates)[number];

/**
 * The whole web checkout settings of the app: the server takes both values in one write. `appReturnUrl` is the URL
 * scheme or universal link that the "Back to the app" button of the checkout opens; null removes the button.
 */
export type CheckoutSettingsInput = {
    appReturnUrl: null | string;
    template: CheckoutTemplate;
};

/** The server checks the URL itself (its scheme, its length); an empty one is the one input it asks to send as null. */
export const validateCheckoutSettings = (input: CheckoutSettingsInput): Issue[] =>
    (input.appReturnUrl?.trim() === ''
        ? [{
                fields: ['noAppReturnUrl'],
                message: 'must not be empty: to remove the button, give {noAppReturnUrl}',
                path: 'appReturnUrl',
            }]
        : []);

type CheckoutSettingsBody = { app_return_url: null | string; template: string };

export const checkoutSettingsBody = (input: CheckoutSettingsInput): CheckoutSettingsBody => ({
    app_return_url: input.appReturnUrl,
    template: input.template,
});
