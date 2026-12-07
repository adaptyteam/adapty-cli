import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderCheck } from '../../../views/stores.js';

import type { StoreCheck } from '../../../../sdk/adapty/index.js';

export default class StoresAppStoreCheck extends AdaptyCommand {
    static override summary = 'Check the stored App Store keys of an app with Apple';

    static override description = 'One result for each key, in this order: In-App Purchase key, App Store Connect API key, '
        + 'shared secret, promotional offers key. A result is valid, not_valid, not_set (no key stored) or unavailable '
        + '(Apple did not answer: retry). The shared secret and the promotional offers key get a format check only. The '
        + 'check writes nothing and exits 0 whatever the results; read `keys` in --json. Needs edit rights, as it calls '
        + 'Apple with the stored keys.';

    static override examples = ['<%= config.bin %> stores app-store check --app UUID --json'];

    static override flags = { ...appIdFlag };

    async run(): Promise<StoreCheck> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreCheck));
        const check = await storesCall(() => this.adapty.stores.appStore.check(flags.app));

        this.render(check, renderCheck);

        return check;
    }
}
