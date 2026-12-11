import { AdaptyCommand, paywallIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { CACHE_NOTE, renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class PaywallsArchive extends AdaptyCommand {
    static override args = { ...paywallIdArg };

    static override description = 'Archive a paywall; `paywalls restore` brings it back. It asks first';

    static override examples = [
        '<%= config.bin %> paywalls archive --app UUID PAYWALL_ID',
        '<%= config.bin %> paywalls archive --app UUID PAYWALL_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(PaywallsArchive);

        await confirmAction({
            effect: `Archive paywall ${args.paywall_id}. ${CACHE_NOTE} Bring it back with \`adapty paywalls restore\`.`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const deletion = await this.adapty.paywalls.archive(flags.app, args.paywall_id);

        this.render(deletion, renderDeletion('Archived paywall'));

        return deletion;
    }
}
