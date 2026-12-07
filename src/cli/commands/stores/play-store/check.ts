import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderCheck } from '../../../views/stores.js';

import type { StoreCheck } from '../../../../sdk/adapty/index.js';

export default class StoresPlayStoreCheck extends AdaptyCommand {
    static override summary = 'Check the stored Google service account key of an app with Google';

    static override description = 'One result: valid, not_valid, not_set (no key stored) or unavailable (Google did not '
        + 'answer: retry). The check writes nothing and exits 0 whatever the result; read `keys` in --json. Needs edit '
        + 'rights, as it calls Google with the stored key.';

    static override examples = ['<%= config.bin %> stores play-store check --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<StoreCheck> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreCheck));
        const check = await storesCall(() => this.adapty.stores.playStore.check(flags.app));

        this.render(check, renderCheck);

        return check;
    }
}
