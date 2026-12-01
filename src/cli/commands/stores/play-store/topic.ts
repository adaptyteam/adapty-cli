import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { storesCall } from '../../../errors/stores.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { parseHidingValues } from '../../../input/secret.js';
import { renderTopic } from '../../../views/stores.js';

import type { GoogleTopic } from '../../../../sdk/adapty/index.js';

export default class StoresPlayStoreTopic extends AdaptyCommand {
    static override summary = 'Move the Adapty push subscription of an app to a Pub/Sub topic that you have';

    static override description = 'For a Play Console that sends its notifications to a topic of your own: the app has one '
        + 'Adapty push subscription, and this moves it to the given topic. The service account of the stored key must see '
        + 'the topic and may subscribe to it. Asks before the write (--yes; exit 6 when nobody can answer). Needs the '
        + 'service account key and edit rights.';

    static override examples = ['<%= config.bin %> stores play-store topic --app UUID --topic projects/my-project/topics/play-notifications --yes'];

    static override flags = {
        ...appIdFlag,
        topic: Flags.string({ description: 'The full Pub/Sub topic name: projects/<project>/topics/<topic>', required: true }),
        ...yesFlag,
    };

    async run(): Promise<GoogleTopic> {
        const { flags } = await parseHidingValues(() => this.parse(StoresPlayStoreTopic));

        await confirmAction({
            effect: `Move the Adapty push subscription of app ${flags.app} to the topic ${flags.topic}. Adapty then gets the `
                + 'Google Play notifications from that topic only.',
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const answer = await storesCall(() => this.adapty.stores.playStore.setTopic(flags.app, flags.topic));

        this.render(answer, renderTopic(flags.app));

        return answer;
    }
}
