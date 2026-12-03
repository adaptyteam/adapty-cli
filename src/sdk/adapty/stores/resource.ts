import { assertValid } from '../../core/validation.js';

import {
    appStoreSettingsBody,
    connectKeyBody,
    googleKeyBody,
    validateAppStoreSettings,
    validateConnectKey,
    validateGoogleKey,
} from './write.js';

import type {
    AppStoreTestNotification,
    GoogleTopic,
    NotificationUrls,
    PlayStoreTestNotification,
    StoreCheck,
    StoreConnectionStatus,
} from './model.js';
import type { AppStoreConnectKeyInput, AppStoreSettingsInput, GoogleKeyInput } from './write.js';
import type { Http } from '../../core/http/index.js';

/**
 * The store connection of an app: the status, the key writes, the checks and the test notifications of the App
 * Store and Google Play. Only the reads are retried. A write, a check and a test request call Apple or Google and
 * are sent once.
 */
export const stores = (http: Http) => {
    const base = (appId: string): string => `/apps/${appId}/stores`;
    const appStore = (appId: string): string => `${base(appId)}/app-store`;
    const playStore = (appId: string): string => `${base(appId)}/play-store`;

    return {
        status: (appId: string) => http.get<StoreConnectionStatus>(base(appId)),

        notificationUrls: (appId: string) => http.get<NotificationUrls>(`${base(appId)}/notification-urls`),

        appStore: {
            set: async (appId: string, input: AppStoreSettingsInput): Promise<StoreConnectionStatus> => {
                assertValid(validateAppStoreSettings(input));

                return http.patch<StoreConnectionStatus>(appStore(appId), appStoreSettingsBody(input));
            },

            setConnectKey: async (appId: string, input: AppStoreConnectKeyInput): Promise<StoreConnectionStatus> => {
                assertValid(validateConnectKey(input));

                return http.put<StoreConnectionStatus>(`${appStore(appId)}/app-store-connect-key`, connectKeyBody(input));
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

        playStore: {
            setKey: async (appId: string, input: GoogleKeyInput): Promise<StoreConnectionStatus> => {
                assertValid(validateGoogleKey(input));

                return http.put<StoreConnectionStatus>(`${playStore(appId)}/service-account-key`, googleKeyBody(input));
            },

            /** Moves the Adapty push subscription of the app to a topic of the user (a full Pub/Sub topic name). */
            setTopic: (appId: string, topic: string) => http.put<GoogleTopic>(`${playStore(appId)}/topic`, { topic }),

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
