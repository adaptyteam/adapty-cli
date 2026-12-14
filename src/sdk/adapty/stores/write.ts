import type { Issue } from '../../core/errors.js';

/**
 * The store writes: their input, their rules and their request bodies. A key travels with its IDs, all parts in one
 * write, because the server checks them together. The server strips the outer whitespace of each value and checks
 * the formats; the sdk sends each value as it was given.
 */

export type ApiKeyInput = { issuerId: string; keyId: string; privateKey: string };

export type AppStoreSettingsInput = {
    appleAppId?: string | undefined;
    /** Saved as the dashboard saves it, with no check with Apple. */
    appStoreConnectKey?: ApiKeyInput | undefined;
    inAppPurchaseKey?: ApiKeyInput | undefined;
    promotionalOffersKey?: { keyId: string; privateKey: string } | undefined;
    /** Replace a key that is stored already; without it the server refuses and changes nothing. */
    replace?: boolean | undefined;
    sharedSecret?: string | undefined;
};

/** `serviceAccountKey`: the text of the Google Cloud service account JSON key file. */
export type GoogleKeyInput = { replace?: boolean | undefined; serviceAccountKey: string };

const blank = (value: string | undefined): boolean => value?.trim() === '';

const emptyIssues = (named: [string, string | undefined][]): Issue[] => named
    .filter(([, value]) => blank(value))
    .map(([name]) => ({ message: `The ${name} is empty.` }));

/** An App Store settings write names at least one setting, and no setting is empty: a write never clears one. */
export const validateAppStoreSettings = (input: AppStoreSettingsInput): Issue[] => {
    const { appleAppId, appStoreConnectKey: asc, inAppPurchaseKey: iap, promotionalOffersKey: promo } = input;
    const { sharedSecret } = input;

    if ([appleAppId, asc, iap, promo, sharedSecret].every(value => value === undefined)) {
        return [{ message: 'Give at least one App Store setting to write.' }];
    }

    return emptyIssues([
        ['Apple App ID', appleAppId],
        ['shared secret', sharedSecret],
        ['In-App Purchase issuer ID', iap?.issuerId],
        ['In-App Purchase key ID', iap?.keyId],
        ['In-App Purchase key', iap?.privateKey],
        ['promotional offers key ID', promo?.keyId],
        ['promotional offers key', promo?.privateKey],
        ['App Store Connect issuer ID', asc?.issuerId],
        ['App Store Connect key ID', asc?.keyId],
        ['App Store Connect API key', asc?.privateKey],
    ]);
};

export const validateGoogleKey = (input: GoogleKeyInput): Issue[] =>
    emptyIssues([['service account key', input.serviceAccountKey]]);

const replaceField = (replace: boolean | undefined) => (replace === true ? { replace: true } : {});

const apiKeyField = (name: string, key: ApiKeyInput | undefined) => (key === undefined
    ? {}
    : { [name]: { issuer_id: key.issuerId, key_id: key.keyId, private_key: key.privateKey } });

const promoField = (key: AppStoreSettingsInput['promotionalOffersKey']) => (key === undefined
    ? {}
    : { promotional_offers_key: { key_id: key.keyId, private_key: key.privateKey } });

export const appStoreSettingsBody = (input: AppStoreSettingsInput): Record<string, unknown> => ({
    ...(input.appleAppId === undefined ? {} : { apple_app_id: input.appleAppId }),
    ...(input.sharedSecret === undefined ? {} : { shared_secret: input.sharedSecret }),
    ...apiKeyField('in_app_purchase_key', input.inAppPurchaseKey),
    ...promoField(input.promotionalOffersKey),
    ...apiKeyField('app_store_connect_key', input.appStoreConnectKey),
    ...replaceField(input.replace),
});

export const googleKeyBody = (input: GoogleKeyInput): Record<string, unknown> => ({
    service_account_key: input.serviceAccountKey,
    ...replaceField(input.replace),
});
