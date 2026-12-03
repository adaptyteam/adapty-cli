import type {
    AppStoreConnection,
    AppStoreTestNotification,
    GoogleTopic,
    NotificationUrls,
    PlayStoreConnection,
    PlayStoreTestNotification,
    StoreCheck,
    StoreConnectionStatus,
    StoredKey,
    StoreKeySetting,
} from '../../sdk/adapty/index.js';

/** The store connection as a person reads it. No view prints a key: the server sends none. */

export const SETTING_LABELS: Readonly<Record<StoreKeySetting, string>> = {
    app_store_connect_key: 'App Store Connect API key',
    google_service_account_key: 'Google service account key',
    in_app_purchase_key: 'In-App Purchase key',
    promotional_offers_key: 'promotional offers key',
    shared_secret: 'shared secret',
};

/** The server can name a setting that this CLI does not know yet: it is printed as it came. */
const labelOf = (setting: string): string =>
    (Object.hasOwn(SETTING_LABELS, setting) ? SETTING_LABELS[setting as StoreKeySetting] : setting);

/** A stored key as a replace warning names it: by its key ID, the Google `private_key_id`, or no ID for the secret. */
export const describeStoredKey = ({ keyId, setting }: StoredKey): string => {
    if (setting === 'shared_secret') {
        return 'shared secret (a shared secret is stored; it has no key id)';
    }

    return `${labelOf(setting)} (${setting === 'google_service_account_key' ? 'private_key_id' : 'key id'} ${keyId ?? 'unknown'})`;
};

const NEXT_STEPS: Readonly<Record<string, (app: string) => string>> = {
    apple_bundle_id: app => `set the Apple bundle ID: adapty apps update ${app} --apple-bundle-id BUNDLE_ID`,
    app_store_connect_key: app => `write the App Store Connect API key: adapty stores app-store connect-key --app ${app} --key-file PATH --issuer-id ID --key-id ID`,
    app_store_server_notification_url: app => 'set the App Store notification URL as both the Production and the Sandbox Server URL '
        + '(Version 2) in App Store Connect '
        + `(adapty stores notification-urls --app ${app}), then send a test: adapty stores app-store test-notification --app ${app}`,
    google_bundle_id: app => `set the Google bundle ID: adapty apps update ${app} --google-bundle-id PACKAGE_NAME`,
    google_service_account_key: app => `write the service account key: adapty stores play-store set --app ${app} --service-account-key-file PATH`,
    in_app_purchase_key: app => `write the In-App Purchase key: adapty stores app-store set --app ${app} `
        + '--in-app-purchase-key-file PATH --in-app-purchase-issuer-id ID --in-app-purchase-key-id ID',
    play_console_topic: app => 'paste the topic into Play Console (Real-time developer notifications), '
        + `then send a test: adapty stores play-store test-notification --app ${app}`,
};

const nextStep = (step: null | string, app: string): string => {
    if (step === null) {
        return 'Next step: none, the store is connected.';
    }

    const words = NEXT_STEPS[step];

    return `Next step: ${words === undefined ? step : words(app)}`;
};

const time = (value: null | string): string => value ?? 'never';

const keyLine = (label: string, key: { issuer_id?: null | string; key_id: null | string; set: boolean }): string => {
    if (!key.set) {
        return `  ${label}: not set`;
    }

    const ids = [key.issuer_id ? `issuer id ${key.issuer_id}` : undefined, key.key_id ? `key id ${key.key_id}` : undefined].filter(Boolean);

    return `  ${label}: set${ids.length > 0 ? ` (${ids.join(', ')})` : ''}`;
};

const validity = (valid: boolean | null): string => {
    if (valid === null) {
        return 'not checked yet';
    }

    return valid ? 'valid' : 'not valid';
};

const appStoreLines = (store: AppStoreConnection, app: string): string[] => [
    'App Store',
    `  Bundle ID: ${store.bundle_id ?? 'not set'}`,
    `  Apple App ID: ${store.apple_app_id ?? 'not set'}`,
    keyLine('In-App Purchase key', store.in_app_purchase_key),
    keyLine('App Store Connect API key', store.app_store_connect_key),
    keyLine('Promotional offers key', store.promotional_offers_key),
    `  Shared secret: ${store.shared_secret.set ? `set, ${validity(store.shared_secret.valid)}` : 'not set'}`,
    `  Notification URL: ${store.notifications.url ?? 'none'}`,
    `  Last notification: ${time(store.notifications.last_notification_at)}`,
    `  Last test notification: ${time(store.notifications.last_test_notification_at)}`,
    `  ${nextStep(store.next_step, app)}`,
];

/** A topic that Adapty could not read from Google now is a fallback, and says so. */
const topicLine = ({ topic, topic_source: source }: PlayStoreConnection['notifications']): string => {
    if (topic === null) {
        return 'none';
    }

    return source === 'adapty_created'
        ? `${topic} (fallback: the topic that Adapty created on the key save; Google could not be read now, `
        + 'so after a topic write it can be out of date)'
        : `${topic} (read from the push subscription)`;
};

const playStoreLines = (store: PlayStoreConnection, app: string): string[] => {
    const key = store.service_account_key;

    return [
        'Google Play',
        `  Bundle ID: ${store.bundle_id ?? 'not set'}`,
        `  Service account key: ${key.set ? `set (private_key_id ${key.key_id ?? 'unknown'}, ${key.client_email ?? 'no email'}), ${validity(key.valid)}` : 'not set'}`,
        `  Push URL: ${store.notifications.url ?? 'none'}`,
        `  Topic for Play Console: ${topicLine(store.notifications)}`,
        `  Last notification: ${time(store.notifications.last_notification_at)}`,
        `  ${nextStep(store.next_step, app)}`,
    ];
};

export const renderStatus = (app: string) => (status: StoreConnectionStatus): string =>
    [...appStoreLines(status.app_store, app), '', ...playStoreLines(status.play_store, app)].join('\n');

export const renderNotificationUrls = (urls: NotificationUrls): string => [
    `App Store server notification URL: ${urls.app_store.url ?? 'none'}`,
    `Google Play push URL: ${urls.play_store.url ?? 'none'}`,
].join('\n');

const capitalized = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const RESULTS: Readonly<Record<string, string>> = {
    not_set: 'not set',
    not_valid: 'not valid',
    unavailable: 'no answer from the store, retry',
    valid: 'valid',
};

export const renderCheck = (check: StoreCheck): string => check.keys
    .map(row => `${capitalized(labelOf(row.setting))}: ${RESULTS[row.result] ?? row.result}${row.detail ? ` — ${row.detail}` : ''}`)
    .join('\n');

const STATUSES: Readonly<Record<string, string>> = { not_received: 'not received', pending: 'pending', received: 'received' };

const statusLine = (answer: { cause: null | string; status: string }): string =>
    `Test notification: ${STATUSES[answer.status] ?? answer.status}${answer.cause ? `. ${answer.cause}` : ''}`;

export const renderAppStoreTest = (app: string) => (answer: AppStoreTestNotification): string => {
    const lines = [statusLine(answer), `Requested at: ${answer.requested_at}`];

    if (answer.status === 'pending' && answer.test_notification_token !== null) {
        lines.push(`Read the result: adapty stores app-store test-result --app ${app} `
            + `--token ${answer.test_notification_token} --requested-at ${answer.requested_at}`);
    }

    return lines.join('\n');
};

export const renderPlayStoreTest = (app: string) => (answer: PlayStoreTestNotification): string => {
    const lines = [statusLine(answer), `Requested at: ${answer.requested_at}`, answer.note];

    if (answer.status === 'pending') {
        lines.push(`Read the result: adapty stores play-store test-result --app ${app} --requested-at ${answer.requested_at}`);
    }

    return lines.join('\n');
};

export const renderTopic = (app: string) => (answer: GoogleTopic): string =>
    [`The Adapty push subscription is on ${answer.topic}.`, '', ...playStoreLines(answer.status.play_store, app)].join('\n');
