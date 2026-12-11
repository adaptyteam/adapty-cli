import { AdaptyCommand, paywallIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { renderRecord } from '../../views/record.js';

import type { Paywall } from '../../../sdk/adapty/index.js';

export default class PaywallsRestore extends AdaptyCommand {
    static override args = { ...paywallIdArg };

    static override description = 'Bring an archived paywall back from the archive. '
        + 'It does not ask: it makes nothing unavailable';

    static override examples = ['<%= config.bin %> paywalls restore --app UUID PAYWALL_ID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<Paywall> {
        const { args, flags } = await this.parse(PaywallsRestore);
        const paywall = await this.adapty.paywalls.restore(flags.app, args.paywall_id);

        this.log(`Restored paywall "${paywall.title}".`);
        this.render(paywall, renderRecord);

        return paywall;
    }
}
