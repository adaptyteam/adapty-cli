import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderAppStoreTest } from '../../../views/stores.js';

import type { AppStoreTestNotification } from '../../../../sdk/adapty/index.js';

export default class StoresAppStoreTestNotification extends AdaptyCommand {
    static override summary = 'Ask Apple to send a test App Store server notification for an app';

    static override description = 'Answers pending with the token and the request time that `stores app-store test-result` '
        + 'takes, or not_received at once with the cause (for example, App Store Connect has no Production Server URL '
        + 'for the app). Needs the In-App Purchase key and edit rights. Exits 0 whatever the status; read `status` in --json.';

    static override examples = ['<%= config.bin %> stores app-store test-notification --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<AppStoreTestNotification> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreTestNotification));
        const answer = await storesCall(() => this.adapty.stores.appStore.testNotification(flags.app));

        this.render(answer, renderAppStoreTest(flags.app));

        return answer;
    }
}
