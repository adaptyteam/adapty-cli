import { storedKeys } from '../../../../sdk/adapty/index.js';
import { validateGoogleKey } from '../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { parseHidingValues, readSecret, readsStdin, refuseSecretValues, requiredSecretFileFlag, secretValueFlags } from '../../../input/secret.js';
import { confirmStoreWrite, replaceFlag } from '../../../input/stores.js';
import { renderStatus } from '../../../views/stores.js';

import type { StoreConnectionStatus } from '../../../../sdk/adapty/index.js';

const FILE = 'service-account-key-file';

const VALUE_FLAGS = { 'api-key': FILE, 'key': FILE, 'private-key': FILE, 'secret': FILE, 'service-account-key': FILE };

export default class StoresPlayStoreSet extends AdaptyCommand {
    static override summary = 'Write the Google service account key of an app';

    static override description = 'The key comes only from its JSON key file or from stdin (-), never from a flag value. '
        + 'Adapty checks the key with Google, then creates a Pub/Sub topic and the Adapty push subscription in the project '
        + 'of the key; the status then names the topic to paste into Play Console. When Google refuses the key, or the '
        + 'service account may not create the topic or the subscription, nothing is saved. Needs the Google bundle ID of '
        + 'the app. Asks before the write (--yes; exit 6 when nobody can answer). Over a stored key it asks a second time '
        + 'and names its private_key_id, also with --yes; with no terminal it sends nothing and exits 6 unless --replace '
        + 'is given. A key on stdin counts as no terminal: no question is asked. Needs edit rights.';

    static override examples = [
        '<%= config.bin %> stores play-store set --app UUID --service-account-key-file service-account.json',
        '<%= config.bin %> stores play-store set --app UUID --service-account-key-file new-key.json --replace --yes',
    ];

    static override flags = {
        ...appIdFlag,
        [FILE]: requiredSecretFileFlag('Path of the Google Cloud service account JSON key file'),
        ...replaceFlag,
        ...yesFlag,
        ...secretValueFlags(Object.keys(VALUE_FLAGS)),
    };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreSet));

        refuseSecretValues(flags, VALUE_FLAGS);

        const serviceAccountKey = await readSecret(FILE, flags[FILE]);

        assertValid(validateGoogleKey({ serviceAccountKey }));

        const status = await storesCall(() => this.adapty.stores.status(flags.app));

        const replace = await confirmStoreWrite({
            effect: `Write the Google service account key of app ${flags.app}. Adapty checks it with Google, then creates `
                + 'the Pub/Sub topic and the Adapty push subscription in the project of the key.',
            interactive: this.interactive,
            keyOnStdin: readsStdin(flags[FILE]),
            replace: flags.replace,
            signal: this.signal,
            stored: storedKeys(status, ['google_service_account_key']),
            yes: flags.yes,
        });

        const write = { replace, serviceAccountKey };
        const answer = await storesCall(() => this.adapty.stores.playStore.setKey(flags.app, write));

        this.render(answer, renderStatus(flags.app));

        return answer;
    }
}
