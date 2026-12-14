import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderStatus } from '../../../views/stores.js';

import type { StoreConnectionStatus } from '../../../../sdk/adapty/index.js';

export default class StoresPlayStoreCreateTopic extends AdaptyCommand {
    static override summary = 'Create the Google topic and the Adapty push subscription of an app again';

    static override description = 'As the dashboard does with its repeat create: Adapty creates the Pub/Sub topic and the '
        + 'Adapty push subscription again in the project of the stored service account key. Use it after the service '
        + 'account got the Pub/Sub rights, when the status shows the topic not created. Answers the status with the '
        + 'topic-created flag; when Google refuses, it exits with the error of Google and changes no key. Asks before the '
        + 'write (--yes; exit 6 when nobody can answer). Needs the service account key and edit rights.';

    static override examples = ['<%= config.bin %> stores play-store create-topic --app UUID --yes'];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<StoreConnectionStatus> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreCreateTopic));

        await confirmAction({
            effect: `Create the Google Pub/Sub topic and the Adapty push subscription of app ${flags.app} again, in the `
                + 'project of the stored service account key.',
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const answer = await this.adapty.stores.playStore.createTopic(flags.app);

        this.render(answer, renderStatus);

        return answer;
    }
}
