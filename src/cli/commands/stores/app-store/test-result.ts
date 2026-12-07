import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderAppStoreTest } from '../../../views/stores.js';

import type { AppStoreTestNotification } from '../../../../sdk/adapty/index.js';

export default class StoresAppStoreTestResult extends AdaptyCommand {
    static override summary = 'Read the result of an App Store test notification';

    static override description = 'received: Adapty got the Apple test notification after the request. pending: not yet, '
        + 'for a few minutes after the request; read again later. not_received: with the cause, for example that the '
        + 'Production Server URL in App Store Connect is not the Adapty URL of the app. Takes the token and the request time '
        + 'that `stores app-store test-notification` answered. Needs edit rights. Exits 0 whatever the status.';

    static override examples = [
        '<%= config.bin %> stores app-store test-result --app UUID --token TOKEN --requested-at 2026-12-01T10:00:00Z',
    ];

    static override flags = {
        ...appIdFlag,
        'token': Flags.string({ description: 'test_notification_token of the test notification request', required: true }),
        'requested-at': Flags.string({
            description: 'requested_at of the test notification request (ISO 8601 time with a time zone)',
            required: true,
        }),
    };

    async run(): Promise<AppStoreTestNotification> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreTestResult));
        const input = { requestedAt: flags['requested-at'], token: flags.token };
        const answer = await storesCall(() => this.adapty.stores.appStore.testResult(flags.app, input));

        this.render(answer, renderAppStoreTest(flags.app));

        return answer;
    }
}
