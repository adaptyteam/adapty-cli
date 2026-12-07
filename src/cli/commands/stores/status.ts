import { AdaptyCommand } from '../../base/adapty/index.js';
import { storesCall } from '../../errors/stores.js';
import { appIdFlag } from '../../input/app.js';
import { parseHidingValues } from '../../input/secret.js';
import { renderStatus } from '../../views/stores.js';

import type { StoreConnectionStatus } from '../../../sdk/adapty/index.js';

export default class StoresStatus extends AdaptyCommand {
    static override summary = 'Show the store connection of an app and its next missing step';

    static override description = 'For the App Store and Google Play: the bundle ID, the IDs of each key and whether it '
        + 'is set, the notification state, and the next missing step (`next_step` in --json, null when the store is '
        + 'connected). No answer holds a key. Needs view rights.';

    static override examples = ['<%= config.bin %> stores status --app UUID', '<%= config.bin %> stores status --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresStatus));
        const status = await storesCall(() => this.adapty.stores.status(flags.app));

        this.render(status, renderStatus(flags.app));

        return status;
    }
}
