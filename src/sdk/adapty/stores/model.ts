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
    /** The first missing step of the App Store, null when none is missing. */
    next_step: null | string;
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
    /** The first missing step of Google Play, null when none is missing. */
    next_step: null | string;
    /**
     * `topic`: the topic of the Adapty push subscription, to set in Play Console. `topic_source`: `push_subscription`
     * (read from Google now) or `adapty_created` (Google could not be read: the topic that Adapty created on the key
     * save, which can be out of date after a topic write); both null when there is none.
     */
    notifications: {
        last_notification_at: null | string;
        topic: null | string;
        topic_source: null | string;
        url: null | string;
    };
    /** `key_id` is the `private_key_id` of the key file. `valid` is null when no key is set. */
    service_account_key: { client_email: null | string; key_id: null | string; set: boolean; valid: boolean | null };
};

export type StoreConnectionStatus = { app_store: AppStoreConnection; play_store: PlayStoreConnection };

export type NotificationUrls = { app_store: { url: null | string }; play_store: { url: null | string } };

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

/** `topic`: the topic the Adapty push subscription of the app is on now. */
export type GoogleTopic = { status: StoreConnectionStatus; topic: string };
