/**
 * The store connection of an app as the server sends it. No answer holds a key value: a key is a set mark and its IDs.
 * Times are ISO 8601 UTC strings or null.
 */

/** A setting that holds a key. The server names a key by it in a check row, an error field and a replace refusal. */
export type StoreKeySetting
    = | 'app_store_connect_key'
        | 'google_service_account_key'
        | 'in_app_purchase_key'
        | 'promotional_offers_key'
        | 'shared_secret';

export type AppStoreKeyState = { issuer_id: null | string; key_id: null | string; set: boolean };

export type AppStoreConnection = {
    apple_app_id: null | string;
    app_store_connect_key: AppStoreKeyState;
    bundle_id: null | string;
    in_app_purchase_key: AppStoreKeyState;
    notifications: {
        last_notification_at: null | string;
        last_test_notification_at: null | string;
        url: null | string;
    };
    promotional_offers_key: { key_id: null | string; set: boolean };
    /** `valid`: the last receipt check of Apple, null when none. The secret itself has no ID. */
    shared_secret: { set: boolean; valid: boolean | null };
};

export type PlayStoreConnection = {
    bundle_id: null | string;
    /**
     * `topic`: the topic to set in Play Console, null with no Google key. `topic_created`: whether Adapty created the
     * topic and its push subscription in the project of the key, as the dashboard shows it. `access_url`: the Google
     * Cloud link that a failed create gave (for example to turn on an API), null when there is none.
     */
    notifications: {
        access_url: null | string;
        last_notification_at: null | string;
        topic: null | string;
        topic_created: boolean;
        url: null | string;
    };
    /** `key_id` is the `private_key_id` of the key file. `valid` is null when no key is set. */
    service_account_key: { client_email: null | string; key_id: null | string; set: boolean; valid: boolean | null };
};

/**
 * `app_return_url`: the URL scheme or universal link that the "Back to the app" button of the checkout opens, or null
 * (no button). `template`: `express` (the default), `wallet-first`, `tiles` or `classic`; it applies to a checkout on
 * Primer only.
 */
export type FunnelfoxBillingCheckoutSettings = { app_return_url: null | string; template: string };

/**
 * The FunnelFox Billing connection of the app, from what Adapty keeps, with no call to FunnelFox Billing. `connected`:
 * the app has a production organization; the organization IDs are null without one (`sandbox_org_id` also when the
 * production organization has no sandbox twin). `payment_provider_type`: `primer`, `stripe` or `adyen`, the provider
 * of the web checkout in production, or null. `can_create_products`: Adapty has the FunnelFox Billing service key; with
 * false, a push and the sandbox copy of a link are refused with `funnelfox_billing_key_missing`. The connection is made
 * in the dashboard only (App settings → FunnelFox Billing).
 */
export type FunnelfoxBillingConnection = {
    can_create_products: boolean;
    /** The web checkout settings of the app, kept for an app not connected too (the defaults when never saved). */
    checkout_settings: FunnelfoxBillingCheckoutSettings;
    connected: boolean;
    payment_provider_type: null | string;
    production_org_id: null | string;
    sandbox_org_id: null | string;
};

/** `funnelfox_billing` is missing from the answer of a server that does not know it yet. */
export type StoreConnectionStatus = {
    app_store: AppStoreConnection;
    funnelfox_billing?: FunnelfoxBillingConnection | undefined;
    play_store: PlayStoreConnection;
};

/**
 * One place that an App Store settings write filled or kept, as the server names it. `key_id` is null for the Apple
 * App ID and the shared secret. `same_key_as`: the place holds the key of the In-App Purchase key of the write.
 */
export type WrittenSetting = {
    key_id: null | string;
    result: 'kept' | 'saved';
    same_key_as?: 'in_app_purchase_key';
    setting: 'apple_app_id' | StoreKeySetting;
};

/** The answer of an App Store settings write: the status, and each place that the write filled or kept. */
export type AppStoreWriteAnswer = StoreConnectionStatus & { written: WrittenSetting[] };

export type StoreCheckResult = 'not_set' | 'not_valid' | 'unavailable' | 'valid';

/** One row for each key of the store; a check writes nothing. */
export type StoreCheck = { keys: { detail: null | string; result: StoreCheckResult; setting: StoreKeySetting }[] };

export type TestNotificationStatus = 'not_received' | 'pending' | 'received';

export type AppStoreTestNotification = {
    cause: null | string;
    requested_at: string;
    status: TestNotificationStatus;
    /** What the result read takes back, with `requested_at`; null when Apple refused the request at once. */
    test_notification_token: null | string;
};

export type PlayStoreTestNotification = {
    cause: null | string;
    message_id: null | string;
    /** What the test proves and what it does not. */
    note: string;
    requested_at: string;
    status: TestNotificationStatus;
};
