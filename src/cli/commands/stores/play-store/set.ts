import { validateGoogleKey } from '../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { parseHidingValues, readSecret, readsStdin, refuseSecretValues, requiredSecretFileFlag, secretValueFlags } from '../../../input/secret.js';
import { confirmStoreWrite, refuseBeforeStdinRead, replaceFlag, sendStoreWrite } from '../../../input/stores.js';
import { renderStatus } from '../../../views/stores.js';

import type { StoreConnectionStatus } from '../../../../sdk/adapty/index.js';

const FILE = 'service-account-key-file';

const VALUE_FLAGS = { 'api-key': FILE, 'key': FILE, 'private-key': FILE, 'secret': FILE, 'service-account-key': FILE };

export default class StoresPlayStoreSet extends AdaptyCommand {
    static override summary = 'Write the Google service account key of an app';

    static override description = 'The key comes only from its JSON key file or from stdin (-), never from a flag value. '
        + 'Adapty checks the key with Google and saves it, then creates the Pub/Sub topic and the Adapty push subscription '
        + 'in the project of the key; the status names the topic to paste into Play Console and whether it is created. '
        + 'When Google refuses the key, nothing is saved. When the service account may not create the topic or the '
        + 'subscription, the key stays saved and the topic is not created: give the service account the Pub/Sub rights, '
        + 'then run `stores play-store create-topic`. Needs the Google bundle ID of the app. Asks before the write (--yes; '
        + 'exit 6 when nobody can answer). When the write would replace a stored key, Adapty refuses it and names the '
        + 'private_key_id of the stored key: in a terminal the command then asks a second time, also with --yes, and on a '
        + 'yes sends the write again as a replace; with no terminal it exits 6 unless --replace was given. A key on stdin '
        + 'counts as no terminal: no question is asked. Needs edit rights.';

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

        const confirmation = {
            effect: `Write the Google service account key of app ${flags.app}. Adapty checks it with Google and saves it, `
                + 'then creates the Pub/Sub topic and the Adapty push subscription in the project of the key.',
            interactive: this.interactive,
            keyOnStdin: readsStdin(flags[FILE]),
            replace: flags.replace,
            signal: this.signal,
            yes: flags.yes,
        };

        await refuseBeforeStdinRead(confirmation);

        const serviceAccountKey = await readSecret(FILE, flags[FILE]);

        // The rule of the SDK, before the question: bad input is exit 2 with nothing asked and nothing sent
        assertValid(validateGoogleKey({ serviceAccountKey }));

        await confirmStoreWrite(confirmation);

        const answer = await sendStoreWrite(
            confirmation,
            replace => this.adapty.stores.playStore.setKey(flags.app, { replace, serviceAccountKey }),
        );

        this.render(answer, renderStatus);

        return answer;
    }
}
