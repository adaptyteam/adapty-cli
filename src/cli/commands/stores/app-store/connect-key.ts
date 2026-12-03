import { Flags } from '@oclif/core';

import { storedKeys } from '../../../../sdk/adapty/index.js';
import { validateConnectKey } from '../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { parseHidingValues, readSecret, readsStdin, refuseSecretValues, requiredSecretFileFlag, secretValueFlags } from '../../../input/secret.js';
import { confirmStoreWrite, replaceFlag } from '../../../input/stores.js';
import { renderStatus } from '../../../views/stores.js';

import type { StoreConnectionStatus } from '../../../../sdk/adapty/index.js';

const VALUE_FLAGS = {
    'api-key': 'key-file',
    'app-store-connect-key': 'key-file',
    'key': 'key-file',
    'private-key': 'key-file',
    'secret': 'key-file',
};

export default class StoresAppStoreConnectKey extends AdaptyCommand {
    static override summary = 'Write the App Store Connect API key of an app';

    static override description = 'The key comes only from its .p8 file or from stdin (-), never from a flag value. Adapty '
        + 'checks the key with Apple before the save; when Apple refuses it, nothing is saved. Asks before the write (--yes; '
        + 'exit 6 when nobody can answer). Over a stored key it asks a second time and names the stored key ID, also with '
        + '--yes; with no terminal it sends nothing and exits 6 unless --replace is given. A key on stdin counts as no '
        + 'terminal: no question is asked. Needs edit rights.';

    static override examples = [
        '<%= config.bin %> stores app-store connect-key --app UUID --key-file AuthKey_ABC123DEFG.p8 --issuer-id ISSUER_UUID --key-id ABC123DEFG',
        '<%= config.bin %> stores app-store connect-key --app UUID --key-file AuthKey_NEW.p8 --issuer-id ISSUER_UUID --key-id NEWKEYID --replace --yes',
    ];

    static override flags = {
        ...appIdFlag,
        'key-file': requiredSecretFileFlag('Path of the App Store Connect API key file (.p8)'),
        'issuer-id': Flags.string({ description: 'Issuer ID of the App Store Connect API key', required: true }),
        'key-id': Flags.string({ description: 'Key ID of the App Store Connect API key', required: true }),
        ...replaceFlag,
        ...yesFlag,
        ...secretValueFlags(Object.keys(VALUE_FLAGS)),
    };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreConnectKey));

        refuseSecretValues(flags, VALUE_FLAGS);

        const privateKey = await readSecret('key-file', flags['key-file']);
        const input = { issuerId: flags['issuer-id'], keyId: flags['key-id'], privateKey };

        assertValid(validateConnectKey(input));

        const status = await storesCall(() => this.adapty.stores.status(flags.app));

        const replace = await confirmStoreWrite({
            effect: `Write the App Store Connect API key (issuer id ${input.issuerId}, key id ${input.keyId}) of app `
                + `${flags.app}. Adapty checks it with Apple before the save.`,
            interactive: this.interactive,
            keyOnStdin: readsStdin(flags['key-file']),
            replace: flags.replace,
            signal: this.signal,
            stored: storedKeys(status, ['app_store_connect_key']),
            yes: flags.yes,
        });

        const write = { ...input, replace };
        const answer = await storesCall(() => this.adapty.stores.appStore.setConnectKey(flags.app, write));

        this.render(answer, renderStatus(flags.app));

        return answer;
    }
}
