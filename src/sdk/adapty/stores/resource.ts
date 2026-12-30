import { assertValid } from '../../core/validation.js';

import { checkoutSettingsBody, validateCheckoutSettings } from './checkout-settings.js';
import { appStoreSettingsBody, googleKeyBody, validateAppStoreSettings, validateGoogleKey } from './write.js';

import type { CatalogPeriod, StoreCatalog } from './catalog.js';
import type { CheckoutSettingsInput } from './checkout-settings.js';
import type {
    AppStoreTestNotification,
    AppStoreWriteAnswer,
    PlayStoreTestNotification,
    StoreCheck,
    StoreConnectionStatus,
} from './model.js';
import type { AppStoreSettingsInput, GoogleKeyInput } from './write.js';
import type { Http } from '../../core/http/index.js';
import type { PushStore } from '../products/index.js';

/**
 * The store connection of an app: the status, the store catalog, the key writes, the checks and the test
 * notifications of the App Store and Google Play. Only the reads are retried. A write, a check and a test request
 * call Apple or Google and are sent once.
 */
export const stores = (http: Http) => {
    const base = (appId: string): string => `/apps/${appId}/stores`;
    const appStore = (appId: string): string => `${base(appId)}/app-store`;
    const playStore = (appId: string): string => `${base(appId)}/play-store`;

    return {
        status: (appId: string) => http.get<StoreConnectionStatus>(base(appId)),

        /** The products of a store to link, read from the store at each call, for the period of the product to link. */
        catalog: (appId: string, store: PushStore, period: CatalogPeriod) =>
            http.get<StoreCatalog>(`/apps/${appId}/store-catalog/${store}`, { query: { product_period: period } }),

        appStore: {
            /** Answers the status and `written`: each place that the write filled or kept, as the server decided. */
            set: async (appId: string, input: AppStoreSettingsInput): Promise<AppStoreWriteAnswer> => {
                assertValid(validateAppStoreSettings(input));

                return http.patch<AppStoreWriteAnswer>(appStore(appId), appStoreSettingsBody(input));
            },

            check: (appId: string) => http.post<StoreCheck>(`${appStore(appId)}/check`),

            testNotification: (appId: string) => http.post<AppStoreTestNotification>(`${appStore(appId)}/test-notification`),

            /** Takes back the token and the request time that `testNotification` answered. */
            testResult: (appId: string, input: { requestedAt: string; token: string }) =>
                http.post<AppStoreTestNotification>(
                    `${appStore(appId)}/test-notification/result`,
                    { requested_at: input.requestedAt, test_notification_token: input.token },
                ),
        },

        funnelfoxBilling: {
            /**
             * Writes both values of the web checkout settings; answers the status with them. Calls no store, and works
             * for an app that is not connected too. The CDN keeps the production checkout up to a minute.
             */
            setCheckoutSettings: async (appId: string, input: CheckoutSettingsInput) => {
                assertValid(validateCheckoutSettings(input));

                return http.put<StoreConnectionStatus>(
                    `${base(appId)}/funnelfox-billing/checkout-settings`,
                    checkoutSettingsBody(input),
                );
            },
        },

        playStore: {
            setKey: async (appId: string, input: GoogleKeyInput): Promise<StoreConnectionStatus> => {
                assertValid(validateGoogleKey(input));

                return http.put<StoreConnectionStatus>(`${playStore(appId)}/service-account-key`, googleKeyBody(input));
            },

            /**
             * Creates the Google topic and the Adapty push subscription of the app again, as the dashboard does.
             * Answers the status with the topic-created flag.
             */
            createTopic: (appId: string) => http.post<StoreConnectionStatus>(`${playStore(appId)}/topic`),

            check: (appId: string) => http.post<StoreCheck>(`${playStore(appId)}/check`),

            testNotification: (appId: string) => http.post<PlayStoreTestNotification>(`${playStore(appId)}/test-notification`),

            /** Takes back the request time that `testNotification` answered. */
            testResult: (appId: string, requestedAt: string) => http.post<PlayStoreTestNotification>(
                `${playStore(appId)}/test-notification/result`,
                { requested_at: requestedAt },
            ),
        },
    };
};

export type StoresApi = ReturnType<typeof stores>;
