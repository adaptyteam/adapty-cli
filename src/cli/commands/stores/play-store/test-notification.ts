import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderPlayStoreTest } from '../../../views/stores.js';

import type { PlayStoreTestNotification } from '../../../../sdk/adapty/index.js';

export default class StoresPlayStoreTestNotification extends AdaptyCommand {
    static override summary = 'Publish a Google Play test notification to the topic of the Adapty push subscription';

    static override description = 'Answers pending with the request time that `stores play-store test-result` takes. The '
        + 'test proves the delivery from the topic to Adapty, not the Play Console setting: use the test button of '
        + 'Real-time developer notifications in Play Console for that. Needs the service account key and edit rights. '
        + 'Exits 0 whatever the status; read `status` in --json.';

    static override examples = ['<%= config.bin %> stores play-store test-notification --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<PlayStoreTestNotification> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreTestNotification));
        const answer = await storesCall(() => this.adapty.stores.playStore.testNotification(flags.app));

        this.render(answer, renderPlayStoreTest(flags.app));

        return answer;
    }
}
