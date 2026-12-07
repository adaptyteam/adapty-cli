import { Flags } from '@oclif/core';

import { appStoreKeysOf, storedKeys } from '../../../../sdk/adapty/index.js';
import { validateAppStoreSettings } from '../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { usageError } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { parseHidingValues, readSecrets, readsStdin, refuseSecretValues, secretFileFlag, secretValueFlags } from '../../../input/secret.js';
import { confirmStoreWrite, replaceFlag } from '../../../input/stores.js';
import { renderStatus } from '../../../views/stores.js';

import type { AppStoreSettingsInput, StoreConnectionStatus } from '../../../../sdk/adapty/index.js';

const IAP_FILE = 'in-app-purchase-key-file';
const IAP_ISSUER = 'in-app-purchase-issuer-id';
const IAP_KEY_ID = 'in-app-purchase-key-id';
const PROMO_FILE = 'promotional-offers-key-file';
const PROMO_KEY_ID = 'promotional-offers-key-id';
const SECRET_FILE = 'shared-secret-file';

/** The names a person would try for a key value, and the file flag to use in their place. */
const VALUE_FLAGS = {
    'api-key': IAP_FILE,
    'in-app-purchase-key': IAP_FILE,
    'key': IAP_FILE,
    'private-key': IAP_FILE,
    'promotional-offers-key': PROMO_FILE,
    'secret': SECRET_FILE,
    'shared-secret': SECRET_FILE,
};

type Parsed = {
    'apple-app-id'?: string | undefined;
    'in-app-purchase-issuer-id'?: string | undefined;
    'in-app-purchase-key-file'?: string | undefined;
    'in-app-purchase-key-id'?: string | undefined;
    'promotional-offers-key-file'?: string | undefined;
    'promotional-offers-key-id'?: string | undefined;
    'shared-secret-file'?: string | undefined;
};

/** The input of the write; the files are read here, before any request. oclif holds the IDs and the files together. */
const settingsOf = async (flags: Parsed): Promise<AppStoreSettingsInput> => {
    const secrets = await readSecrets({
        [IAP_FILE]: flags[IAP_FILE],
        [PROMO_FILE]: flags[PROMO_FILE],
        [SECRET_FILE]: flags[SECRET_FILE],
    });

    const iap = secrets[IAP_FILE];
    const promo = secrets[PROMO_FILE];

    return {
        appleAppId: flags['apple-app-id'],
        inAppPurchaseKey: iap === undefined ? undefined : { issuerId: flags[IAP_ISSUER] ?? '', keyId: flags[IAP_KEY_ID] ?? '', privateKey: iap },
        promotionalOffersKey: promo === undefined ? undefined : { keyId: flags[PROMO_KEY_ID] ?? '', privateKey: promo },
        sharedSecret: secrets[SECRET_FILE],
    };
};

const effectOf = (app: string, input: AppStoreSettingsInput): string => {
    const parts = [
        input.appleAppId === undefined ? undefined : `Apple App ID ${input.appleAppId}`,
        input.inAppPurchaseKey === undefined
            ? undefined
            : `In-App Purchase key (issuer id ${input.inAppPurchaseKey.issuerId}, key id ${input.inAppPurchaseKey.keyId})`,
        input.sharedSecret === undefined ? undefined : 'shared secret',
        input.promotionalOffersKey === undefined ? undefined : `promotional offers key (key id ${input.promotionalOffersKey.keyId})`,
    ].filter(Boolean);

    const checks = [
        input.inAppPurchaseKey === undefined ? undefined : 'the In-App Purchase key with Apple',
        input.sharedSecret === undefined ? undefined : 'the format of the shared secret',
        input.promotionalOffersKey === undefined ? undefined : 'the format of the promotional offers key',
    ].filter(Boolean);

    return `Write the App Store settings of app ${app}: ${parts.join(', ')}.`
        + (checks.length === 0 ? '' : ` Adapty checks ${checks.join(' and ')} before the save; when a check fails, nothing of this write is saved.`);
};

export default class StoresAppStoreSet extends AdaptyCommand {
    static override summary = 'Write the App Store settings of an app: Apple App ID, In-App Purchase key, shared secret, promotional offers key';

    static override description = 'Each setting is optional; give at least one. A key comes only from a file or from stdin '
        + '(-), never from a flag value; only one key can read stdin. The settings that are not given stay as they are. '
        + 'Adapty checks the In-App Purchase key with Apple (it needs the Apple bundle ID of the app) and the format of the '
        + 'shared secret and the promotional offers key; when a check fails, nothing is saved. Asks before the write '
        + '(--yes; exit 6 when nobody can answer). Over a stored key it asks a second time and names the stored key, also '
        + 'with --yes; with no terminal it sends nothing and exits 6 unless --replace is given. A key on stdin counts as '
        + 'no terminal: no question is asked. Needs edit rights.';

    static override examples = [
        '<%= config.bin %> stores app-store set --app UUID --in-app-purchase-key-file AuthKey_ABC123DEFG.p8 '
        + '--in-app-purchase-issuer-id ISSUER_UUID --in-app-purchase-key-id ABC123DEFG',
        '<%= config.bin %> stores app-store set --app UUID --apple-app-id 1234567890 --yes',
        'cat shared-secret.txt | <%= config.bin %> stores app-store set --app UUID --shared-secret-file - --yes',
    ];

    static override flags = {
        ...appIdFlag,
        'apple-app-id': Flags.string({ description: 'The Apple App ID: the numeric ID of the app in App Store Connect' }),
        [IAP_FILE]: secretFileFlag('Path of the In-App Purchase key file (.p8)', [IAP_ISSUER, IAP_KEY_ID]),
        [IAP_ISSUER]: Flags.string({ dependsOn: [IAP_FILE, IAP_KEY_ID], description: 'Issuer ID of the In-App Purchase key' }),
        [IAP_KEY_ID]: Flags.string({ dependsOn: [IAP_FILE, IAP_ISSUER], description: 'Key ID of the In-App Purchase key' }),
        [SECRET_FILE]: secretFileFlag('Path of a file that holds the App Store shared secret'),
        [PROMO_FILE]: secretFileFlag('Path of the promotional offers key file (.p8)', [PROMO_KEY_ID]),
        [PROMO_KEY_ID]: Flags.string({ dependsOn: [PROMO_FILE], description: 'Key ID of the promotional offers key' }),
        ...replaceFlag,
        ...yesFlag,
        ...secretValueFlags(Object.keys(VALUE_FLAGS)),
    };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreSet));

        refuseSecretValues(flags, VALUE_FLAGS);

        if ([flags['apple-app-id'], flags[IAP_FILE], flags[SECRET_FILE], flags[PROMO_FILE]].every(value => value === undefined)) {
            throw usageError(`Give at least one setting: --apple-app-id, --${IAP_FILE}, --${SECRET_FILE} or --${PROMO_FILE}.`);
        }

        const input = await settingsOf(flags);

        assertValid(validateAppStoreSettings(input));

        const status = await storesCall(() => this.adapty.stores.status(flags.app));

        const replace = await confirmStoreWrite({
            effect: effectOf(flags.app, input),
            interactive: this.interactive,
            keyOnStdin: readsStdin(flags[IAP_FILE], flags[SECRET_FILE], flags[PROMO_FILE]),
            replace: flags.replace,
            signal: this.signal,
            stored: storedKeys(status, appStoreKeysOf(input)),
            yes: flags.yes,
        });

        const answer = await storesCall(() => this.adapty.stores.appStore.set(flags.app, { ...input, replace }));

        this.render(answer, renderStatus(flags.app));

        return answer;
    }
}
