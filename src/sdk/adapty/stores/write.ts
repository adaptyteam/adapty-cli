import type { StoreConnectionStatus, StoreKeySetting } from './model.js';
import type { Issue } from '../../core/errors.js';

/**
 * The store writes: their input, their rules and their request bodies. A key travels with its IDs, all parts in one
 * write, because the server checks them together. The server strips the outer whitespace of each value and checks
 * the formats; the sdk sends each value as it was given.
 */

export type ApiKeyInput = { issuerId: string; keyId: string; privateKey: string };

export type AppStoreSettingsInput = {
    appleAppId?: string | undefined;
    inAppPurchaseKey?: ApiKeyInput | undefined;
    promotionalOffersKey?: { keyId: string; privateKey: string } | undefined;
    /** Replace a key that is stored already; without it the server refuses and changes nothing. */
    replace?: boolean | undefined;
    sharedSecret?: string | undefined;
};

export type AppStoreConnectKeyInput = ApiKeyInput & { replace?: boolean | undefined };

/** `serviceAccountKey`: the text of the Google Cloud service account JSON key file. */
export type GoogleKeyInput = { replace?: boolean | undefined; serviceAccountKey: string };

const blank = (value: string | undefined): boolean => value?.trim() === '';

const emptyIssues = (named: [string, string | undefined][]): Issue[] => named
    .filter(([, value]) => blank(value))
    .map(([name]) => ({ message: `The ${name} is empty.` }));

/** An App Store settings write names at least one setting, and no setting is empty: a write never clears one. */
export const validateAppStoreSettings = (input: AppStoreSettingsInput): Issue[] => {
    const { appleAppId, inAppPurchaseKey: iap, promotionalOffersKey: promo, sharedSecret } = input;

    if ([appleAppId, iap, promo, sharedSecret].every(value => value === undefined)) {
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
    ]);
};

export const validateConnectKey = (input: AppStoreConnectKeyInput): Issue[] => emptyIssues([
    ['App Store Connect issuer ID', input.issuerId],
    ['App Store Connect key ID', input.keyId],
    ['App Store Connect API key', input.privateKey],
]);

export const validateGoogleKey = (input: GoogleKeyInput): Issue[] =>
    emptyIssues([['service account key', input.serviceAccountKey]]);

const replaceField = (replace: boolean | undefined) => (replace === true ? { replace: true } : {});

const iapField = (key: ApiKeyInput | undefined) => (key === undefined
    ? {}
    : { in_app_purchase_key: { issuer_id: key.issuerId, key_id: key.keyId, private_key: key.privateKey } });

const promoField = (key: AppStoreSettingsInput['promotionalOffersKey']) => (key === undefined
    ? {}
    : { promotional_offers_key: { key_id: key.keyId, private_key: key.privateKey } });

export const appStoreSettingsBody = (input: AppStoreSettingsInput): Record<string, unknown> => ({
    ...(input.appleAppId === undefined ? {} : { apple_app_id: input.appleAppId }),
    ...(input.sharedSecret === undefined ? {} : { shared_secret: input.sharedSecret }),
    ...iapField(input.inAppPurchaseKey),
    ...promoField(input.promotionalOffersKey),
    ...replaceField(input.replace),
});

export const connectKeyBody = (input: AppStoreConnectKeyInput): Record<string, unknown> => ({
    issuer_id: input.issuerId,
    key_id: input.keyId,
    private_key: input.privateKey,
    ...replaceField(input.replace),
});

export const googleKeyBody = (input: GoogleKeyInput): Record<string, unknown> => ({
    service_account_key: input.serviceAccountKey,
    ...replaceField(input.replace),
});

/** The keys an App Store settings write sets; the Apple App ID is no key and is overwritten freely. */
export const appStoreKeysOf = (input: AppStoreSettingsInput): StoreKeySetting[] => [
    ...(input.inAppPurchaseKey === undefined ? [] : ['in_app_purchase_key' as const]),
    ...(input.sharedSecret === undefined ? [] : ['shared_secret' as const]),
    ...(input.promotionalOffersKey === undefined ? [] : ['promotional_offers_key' as const]),
];

/** A key that a write would replace. `keyId` is null for the shared secret, which has no ID. */
export type StoredKey = { keyId: null | string; setting: StoreKeySetting };

const stateOf = (status: StoreConnectionStatus, setting: StoreKeySetting): { key_id?: null | string; set: boolean } => {
    switch (setting) {
        case 'app_store_connect_key': {
            return status.app_store.app_store_connect_key;
        }

        case 'google_service_account_key': {
            return status.play_store.service_account_key;
        }

        case 'in_app_purchase_key': {
            return status.app_store.in_app_purchase_key;
        }

        case 'promotional_offers_key': {
            return status.app_store.promotional_offers_key;
        }

        case 'shared_secret': {
            return status.app_store.shared_secret;
        }
    }
};

/** Which of the written keys the status shows as set: a write over them needs `replace`. */
export const storedKeys = (status: StoreConnectionStatus, settings: readonly StoreKeySetting[]): StoredKey[] => settings
    .map(setting => ({ setting, state: stateOf(status, setting) }))
    .filter(({ state }) => state.set)
    .map(({ setting, state }) => ({ keyId: state.key_id ?? null, setting }));
