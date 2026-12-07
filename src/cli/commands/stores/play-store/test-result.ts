import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderPlayStoreTest } from '../../../views/stores.js';

import type { PlayStoreTestNotification } from '../../../../sdk/adapty/index.js';

export default class StoresPlayStoreTestResult extends AdaptyCommand {
    static override summary = 'Read the result of a Google Play test notification';

    static override description = 'received: Adapty got a Play notification after the request. pending: not yet, for a '
        + 'few minutes after the request; read again later. not_received: the test message did not reach Adapty from the '
        + 'topic. Takes the request time that `stores play-store test-notification` answered. Needs edit rights. Exits 0 '
        + 'whatever the status.';

    static override examples = ['<%= config.bin %> stores play-store test-result --app UUID --requested-at 2026-12-01T10:00:00Z'];

    static override flags = {
        ...appIdFlag,
        'requested-at': Flags.string({
            description: 'requested_at of the test notification request (ISO 8601 time with a time zone)',
            required: true,
        }),
    };

    async run(): Promise<PlayStoreTestNotification> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreTestResult));
        const answer = await storesCall(() => this.adapty.stores.playStore.testResult(flags.app, flags['requested-at']));

        this.render(answer, renderPlayStoreTest(flags.app));

        return answer;
    }
}
