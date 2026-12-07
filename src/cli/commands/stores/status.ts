import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { parseHidingValues } from '../../input/secret.js';
import { renderStatus } from '../../views/stores.js';

import type { StoreConnectionStatus } from '../../../sdk/adapty/index.js';

export default class StoresStatus extends AdaptyCommand {
    static override summary = 'Show the store connection of an app';

    static override description = 'For the App Store and Google Play, as the dashboard shows them: the bundle ID, the IDs '
        + 'of each key and whether it is set, the valid mark of the shared secret and the Google key, and the notification '
        + 'state (for Google Play the topic to paste into Play Console and whether Adapty created it). No answer holds a '
        + 'key. Needs view rights.';

    static override examples = ['<%= config.bin %> stores status --app UUID', '<%= config.bin %> stores status --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresStatus));
        const status = await this.adapty.stores.status(flags.app);

        this.render(status, renderStatus);

        return status;
    }
}
