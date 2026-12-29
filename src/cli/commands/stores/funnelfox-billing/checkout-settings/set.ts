import { Flags } from '@oclif/core';

import { checkoutTemplates } from '../../../../../sdk/adapty/index.js';
import { validateCheckoutSettings } from '../../../../../sdk/adapty/stores/index.js';
import { assertValid } from '../../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../../base/adapty/index.js';
import { appIdFlag } from '../../../../input/app.js';
import { confirmAction, yesFlag } from '../../../../input/confirm.js';
import { parseHidingValues } from '../../../../input/secret.js';
import { renderStatus } from '../../../../views/stores.js';

import type { CheckoutSettingsInput, StoreConnectionStatus } from '../../../../../sdk/adapty/index.js';

export default class StoresFunnelfoxBillingCheckoutSettingsSet extends AdaptyCommand {
    static override summary = 'Set the FunnelFox Billing web checkout settings of an app: the template and the app return URL';

    static override description = [
        'The server takes both settings in one write, so both are required: --template, and --app-return-url or '
        + '--no-app-return-url. The CLI reads nothing before the write and never fills a value in from the stored one; '
        + '`stores status` shows the stored settings (funnelfox_billing.checkout_settings).',
        '--template is the layout of the checkout: express (the default), wallet-first, tiles or classic (it keeps its own '
        + 'colors). It applies to a checkout on Primer only; on Stripe or Adyen the checkout looks the same whatever it is. '
        + '--app-return-url is the URL scheme (myapp://checkout) or universal link of the app that the "Back to the app" '
        + 'button of the checkout opens, at most 2048 characters; --no-app-return-url removes the button. The server '
        + 'refuses a URL with no <scheme>://, one of the schemes about, blob, data, file, ftp, http, javascript, vbscript, '
        + 'ws and wss, or with control characters (400 base_error on app_return_url), and saves nothing then.',
        'The settings belong to the app: they are saved for an app not connected to FunnelFox Billing too. The CDN keeps '
        + 'the production checkout up to 60 seconds, so a change reaches it up to a minute later. Answers the status with '
        + 'the saved settings. Asks before the write (--yes; exit 6 when nobody can answer). Needs edit rights.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> stores funnelfox-billing checkout-settings set --app UUID --template express --app-return-url myapp://checkout',
        '<%= config.bin %> stores funnelfox-billing checkout-settings set --app UUID --template tiles --no-app-return-url --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...yesFlag,
        'app-return-url': Flags.string({
            description: 'URL scheme or universal link that the "Back to the app" button opens (or --no-app-return-url)',
            exactlyOne: ['app-return-url', 'no-app-return-url'],
        }),
        'no-app-return-url': Flags.boolean({
            description: 'Remove the "Back to the app" button (or --app-return-url)',
            exactlyOne: ['app-return-url', 'no-app-return-url'],
        }),
        'template': Flags.option({ description: 'Layout of the checkout (Primer only)', options: checkoutTemplates, required: true })(),
    };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresFunnelfoxBillingCheckoutSettingsSet));
        const input: CheckoutSettingsInput = { appReturnUrl: flags['app-return-url'] ?? null, template: flags.template };

        assertValid(validateCheckoutSettings(input));

        await confirmAction({
            effect: `Set the FunnelFox Billing web checkout of app ${flags.app}: template ${input.template}, `
                + (input.appReturnUrl === null
                    ? 'no "Back to the app" button (the stored app return URL is removed).'
                    : `the "Back to the app" button opens ${input.appReturnUrl.trim()}.`)
                + ' Both settings replace the stored ones; the production checkout shows them up to a minute later.',
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const answer = await this.adapty.stores.funnelfoxBilling.setCheckoutSettings(flags.app, input);

        this.render(answer, renderStatus);

        return answer;
    }
}
