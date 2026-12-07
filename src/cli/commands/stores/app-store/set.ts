import { validateAppStoreSettings } from '../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import {
    idFlag,
    parseHidingValues,
    readSecrets,
    readsStdin,
    refuseSecretValues,
    secretFileFlag,
    secretValueFlags,
} from '../../../input/secret.js';
import { confirmStoreWrite, refuseBeforeStdinRead, replaceFlag, sendStoreWrite } from '../../../input/stores.js';
import { renderAppStoreWrite } from '../../../views/stores.js';

import type { AppStoreSettingsInput, AppStoreWriteAnswer } from '../../../../sdk/adapty/index.js';

const IAP_FILE = 'in-app-purchase-key-file';
const IAP_ISSUER = 'in-app-purchase-issuer-id';
const IAP_KEY_ID = 'in-app-purchase-key-id';
const PROMO_FILE = 'promotional-offers-key-file';
const PROMO_KEY_ID = 'promotional-offers-key-id';
const SECRET_FILE = 'shared-secret-file';
const ASC_FILE = 'app-store-connect-key-file';
const ASC_ISSUER = 'app-store-connect-issuer-id';
const ASC_KEY_ID = 'app-store-connect-key-id';

/** The names a person would try for a key value, and the file flag to use in their place. */
const VALUE_FLAGS = {
    'api-key': IAP_FILE,
    'app-store-connect-api-key': ASC_FILE,
    'app-store-connect-key': ASC_FILE,
    'in-app-purchase-key': IAP_FILE,
    'key': IAP_FILE,
    'private-key': IAP_FILE,
    'promotional-offers-key': PROMO_FILE,
    'secret': SECRET_FILE,
    'shared-secret': SECRET_FILE,
};

type Parsed = {
    'app-store-connect-issuer-id'?: string | undefined;
    'app-store-connect-key-file'?: string | undefined;
    'app-store-connect-key-id'?: string | undefined;
    'apple-app-id'?: string | undefined;
    'in-app-purchase-issuer-id'?: string | undefined;
    'in-app-purchase-key-file'?: string | undefined;
    'in-app-purchase-key-id'?: string | undefined;
    'promotional-offers-key-file'?: string | undefined;
    'promotional-offers-key-id'?: string | undefined;
    'shared-secret-file'?: string | undefined;
};

/** The key source (a path or `-`) of each key flag. */
const sourcesOf = (flags: Parsed): Record<string, string | undefined> => ({
    [ASC_FILE]: flags[ASC_FILE],
    [IAP_FILE]: flags[IAP_FILE],
    [PROMO_FILE]: flags[PROMO_FILE],
    [SECRET_FILE]: flags[SECRET_FILE],
});

/** Each key flag that was given, with no text: what the yes card names before any key is read. */
const unread = (sources: Record<string, string | undefined>): Record<string, string> =>
    Object.fromEntries(Object.entries(sources).filter(([, source]) => source !== undefined).map(([flag]) => [flag, '']));

/** The input of the write from the key texts by flag name. oclif holds the IDs and the files together. */
const settingsOf = (flags: Parsed, secrets: Record<string, string>): AppStoreSettingsInput => {
    const asc = secrets[ASC_FILE];
    const iap = secrets[IAP_FILE];
    const promo = secrets[PROMO_FILE];

    return {
        appleAppId: flags['apple-app-id'],
        appStoreConnectKey: asc === undefined ? undefined : { issuerId: flags[ASC_ISSUER] ?? '', keyId: flags[ASC_KEY_ID] ?? '', privateKey: asc },
        inAppPurchaseKey: iap === undefined ? undefined : { issuerId: flags[IAP_ISSUER] ?? '', keyId: flags[IAP_KEY_ID] ?? '', privateKey: iap },
        promotionalOffersKey: promo === undefined ? undefined : { keyId: flags[PROMO_KEY_ID] ?? '', privateKey: promo },
        sharedSecret: secrets[SECRET_FILE],
    };
};

const effectOf = (app: string, input: AppStoreSettingsInput): string => {
    const { appStoreConnectKey: asc, inAppPurchaseKey: iap, promotionalOffersKey: promo } = input;

    const parts = [
        input.appleAppId === undefined ? undefined : `Apple App ID ${input.appleAppId}`,
        iap === undefined ? undefined : `In-App Purchase key (issuer id ${iap.issuerId}, key id ${iap.keyId})`,
        input.sharedSecret === undefined ? undefined : 'shared secret',
        promo === undefined ? undefined : `promotional offers key (key id ${promo.keyId})`,
        asc === undefined ? undefined : `App Store Connect API key (issuer id ${asc.issuerId}, key id ${asc.keyId})`,
    ].filter(Boolean);

    const fill = iap !== undefined && promo === undefined
        ? ' Adapty also saves the In-App Purchase key as the promotional offers key when the app has none, or has one'
        + ' with the same key id.'
        : '';

    const checks = [
        iap === undefined ? undefined : 'the In-App Purchase key with Apple',
        input.sharedSecret === undefined ? undefined : 'the format of the shared secret',
        promo === undefined ? undefined : 'the format of the promotional offers key',
    ].filter(Boolean);

    return `Write the App Store settings of app ${app}: ${parts.join(', ')}.${fill}`
        + (checks.length === 0 ? '' : ` Adapty checks ${checks.join(' and ')} before the save; when a check fails, nothing of this write is saved.`);
};

export default class StoresAppStoreSet extends AdaptyCommand {
    static override summary = 'Write the App Store settings of an app: Apple App ID, In-App Purchase key, shared secret, '
        + 'promotional offers key, App Store Connect API key';

    static override description = 'Each setting is optional; give at least one. One In-App Purchase key file serves both '
        + 'places: with no --promotional-offers-key-file, Adapty also saves the In-App Purchase key as the promotional '
        + 'offers key, in the same save, when the app has no promotional offers key or one with the same key ID; another '
        + 'promotional offers key is kept. The answer names each place that the write saved or kept. A key comes only '
        + 'from a file or from stdin (-), never from a flag value; only one key can read stdin. The settings that are not '
        + 'given stay as they are. Adapty checks the In-App Purchase key with Apple (it needs the Apple bundle ID of the '
        + 'app) and the format of the shared secret and the promotional offers key; when a check fails, nothing is saved. '
        + 'The App Store Connect API key is saved with no check with Apple. Asks before the write (--yes; exit 6 when '
        + 'nobody can answer). When the write would replace a stored key, Adapty refuses it and names the stored key: in '
        + 'a terminal the command then asks a second time, also with --yes, and on a yes sends the write again as a '
        + 'replace; with no terminal it exits 6 unless --replace was given. A key on stdin counts as no terminal: no '
        + 'question is asked. Needs edit rights.';

    static override examples = [
        '<%= config.bin %> stores app-store set --app UUID --in-app-purchase-key-file AuthKey_ABC123DEFG.p8 '
        + '--in-app-purchase-issuer-id ISSUER_UUID --in-app-purchase-key-id ABC123DEFG',
        '<%= config.bin %> stores app-store set --app UUID --app-store-connect-key-file AuthKey_XYZ987WVUT.p8 '
        + '--app-store-connect-issuer-id ISSUER_UUID --app-store-connect-key-id XYZ987WVUT',
        '<%= config.bin %> stores app-store set --app UUID --apple-app-id 1234567890 --yes',
        'cat shared-secret.txt | <%= config.bin %> stores app-store set --app UUID --shared-secret-file - --yes',
    ];

    static override flags = {
        ...appIdFlag,
        'apple-app-id': idFlag('The Apple App ID: the numeric ID of the app in App Store Connect'),
        [IAP_FILE]: secretFileFlag('Path of the In-App Purchase key file (.p8)', [IAP_ISSUER, IAP_KEY_ID]),
        [IAP_ISSUER]: idFlag('Issuer ID of the In-App Purchase key', [IAP_FILE, IAP_KEY_ID]),
        [IAP_KEY_ID]: idFlag('Key ID of the In-App Purchase key', [IAP_FILE, IAP_ISSUER]),
        [SECRET_FILE]: secretFileFlag('Path of a file that holds the App Store shared secret'),
        [PROMO_FILE]: secretFileFlag('Path of the promotional offers key file (.p8)', [PROMO_KEY_ID]),
        [PROMO_KEY_ID]: idFlag('Key ID of the promotional offers key', [PROMO_FILE]),
        [ASC_FILE]: secretFileFlag('Path of the App Store Connect API key file (.p8)', [ASC_ISSUER, ASC_KEY_ID]),
        [ASC_ISSUER]: idFlag('Issuer ID of the App Store Connect API key', [ASC_FILE, ASC_KEY_ID]),
        [ASC_KEY_ID]: idFlag('Key ID of the App Store Connect API key', [ASC_FILE, ASC_ISSUER]),
        ...replaceFlag,
        ...yesFlag,
        ...secretValueFlags(Object.keys(VALUE_FLAGS)),
    };

    async run(): Promise<AppStoreWriteAnswer> {
        const { flags } = await parseHidingValues(() => this.parse(StoresAppStoreSet));

        refuseSecretValues(flags, VALUE_FLAGS);

        const sources = sourcesOf(flags);

        const confirmation = {
            effect: effectOf(flags.app, settingsOf(flags, unread(sources))),
            interactive: this.interactive,
            keyOnStdin: readsStdin(...Object.values(sources)),
            replace: flags.replace,
            signal: this.signal,
            yes: flags.yes,
        };

        await refuseBeforeStdinRead(confirmation);

        // The files are read here, before any request
        const input = settingsOf(flags, await readSecrets(sources));

        // The rule of the SDK, before the question: bad input is exit 2 with nothing asked and nothing sent
        assertValid(validateAppStoreSettings(input));

        await confirmStoreWrite(confirmation);

        const saved = await sendStoreWrite(
            confirmation,
            replace => this.adapty.stores.appStore.set(flags.app, { ...input, replace }),
        );

        this.render(saved, renderAppStoreWrite);

        return saved;
    }
}
