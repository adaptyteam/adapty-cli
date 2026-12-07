import { AdaptyCommand } from '../../base/adapty/index.js';
import { storesCall } from '../../errors/stores.js';
import { appIdFlag } from '../../input/app.js';
import { parseHidingValues } from '../../input/secret.js';
import { renderNotificationUrls } from '../../views/stores.js';

import type { NotificationUrls } from '../../../sdk/adapty/index.js';

export default class StoresNotificationUrls extends AdaptyCommand {
    static override summary = 'Show the App Store server notification URL and the Google Play push URL of an app';

    static override description = 'Set the App Store URL as both the Production Server URL and the Sandbox Server URL '
        + 'of App Store Server Notifications (Version 2) in App Store Connect. A URL is null for an app with no notification token. Needs view rights.';

    static override examples = ['<%= config.bin %> stores notification-urls --app UUID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<NotificationUrls> {
        const { flags } = await parseHidingValues(() => this.parse(StoresNotificationUrls));
        const urls = await storesCall(() => this.adapty.stores.notificationUrls(flags.app));

        this.render(urls, renderNotificationUrls);

        return urls;
    }
}
