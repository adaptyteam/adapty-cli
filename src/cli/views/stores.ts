import type {
    AppStoreConnection,
    AppStoreTestNotification,
    AppStoreWriteAnswer,
    FunnelfoxBillingConnection,
    PlayStoreConnection,
    PlayStoreTestNotification,
    StoreCheck,
    StoreConnectionStatus,
    StoreKeySetting,
    WrittenSetting,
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

const appStoreLines = (store: AppStoreConnection): string[] => [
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
];

const playStoreLines = (store: PlayStoreConnection): string[] => {
    const key = store.service_account_key;
    const { access_url: accessUrl, topic, topic_created: created } = store.notifications;

    return [
        'Google Play',
        `  Bundle ID: ${store.bundle_id ?? 'not set'}`,
        `  Service account key: ${key.set ? `set (private_key_id ${key.key_id ?? 'unknown'}, ${key.client_email ?? 'no email'}), ${validity(key.valid)}` : 'not set'}`,
        `  Push URL: ${store.notifications.url ?? 'none'}`,
        `  Topic for Play Console: ${topic ?? 'none'}`,
        `  Topic created: ${created ? 'yes' : 'no'}`,
        ...(accessUrl ? [`  Topic access URL: ${accessUrl}`] : []),
        `  Last notification: ${time(store.notifications.last_notification_at)}`,
    ];
};

/** The web checkout settings belong to the app, so they are shown with no connection too. */
const checkoutLines = (billing: FunnelfoxBillingConnection): string[] => [
    `  Checkout template: ${billing.checkout_settings.template}`,
    `  Checkout app return URL: ${billing.checkout_settings.app_return_url ?? 'none (no "Back to the app" button)'}`,
];

/** Connecting is dashboard-only: with no connection, the lines say where to connect, then the checkout settings. */
const funnelfoxBillingLines = (billing: FunnelfoxBillingConnection): string[] => {
    if (!billing.connected) {
        return [
            'FunnelFox Billing',
            '  Connected: no. Connect it in the Adapty Dashboard: App settings → FunnelFox Billing.',
            ...checkoutLines(billing),
        ];
    }

    return [
        'FunnelFox Billing',
        '  Connected: yes',
        `  Production organization: ${billing.production_org_id ?? 'none'}`,
        `  Sandbox organization: ${billing.sandbox_org_id ?? 'none'}`,
        `  Payment provider: ${billing.payment_provider_type ?? 'none'}`,
        `  Adapty can create products: ${billing.can_create_products
            ? 'yes'
            : 'no (products push --store funnelfox-billing and the sandbox copy of a link are refused with funnelfox_billing_key_missing)'}`,
        ...checkoutLines(billing),
    ];
};

/** A server that does not know FunnelFox Billing yet sends no block, and the view shows none. */
export const renderStatus = (status: StoreConnectionStatus): string => [
    ...appStoreLines(status.app_store),
    '',
    ...playStoreLines(status.play_store),
    ...(status.funnelfox_billing === undefined ? [] : ['', ...funnelfoxBillingLines(status.funnelfox_billing)]),
].join('\n');

const capitalized = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/**
 * One line for each place that an App Store settings write filled or kept, as the server names it in `written`: for
 * example "Promotional offers key: saved, the same key as the In-App Purchase key (key id ABC123DEFG)".
 */
export const writtenLine = (row: WrittenSetting): string => {
    const label = row.setting === 'apple_app_id' ? 'Apple App ID' : capitalized(labelOf(row.setting));
    const sameKey = row.same_key_as === undefined ? '' : `, the same key as the ${labelOf(row.same_key_as)}`;
    const id = row.key_id === null ? '' : ` (key id ${row.key_id})`;

    return `${label}: ${row.result}${sameKey}${id}`;
};

export const renderAppStoreWrite = (answer: AppStoreWriteAnswer): string =>
    [...answer.written.map(row => writtenLine(row)), '', renderStatus(answer)].join('\n');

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
