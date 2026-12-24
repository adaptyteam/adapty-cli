import { RetentionAudienceCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { audienceOrderFlag, listVersionFlag } from '../../../input/retention-audiences.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { orderAudiencesEffect } from '../../../views/retention-audiences.js';
import { AUDIENCE_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAudienceListAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAudiencesOrder extends RetentionAudienceCommand {
    static override summary = 'Save the order of the audiences, top first';

    static override description = [
        'Repeat --audience for each audience of the list once, top first, paused ones too: an order that misses one is refused '
        + '(400 audience_order_invalid). The first audience that takes a subscriber answers.',
        AUDIENCE_WRITE_RULE,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging audiences order --app UUID --mode production --list-version 8 --audience UUID --audience UUID --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the audiences'),
        ...listVersionFlag,
        ...audienceOrderFlag,
        ...yesFlag,
    };

    async run(): Promise<RetentionAudienceListAnswer> {
        const { flags } = await this.parse(RetentionMessagingAudiencesOrder);
        const scope = { mode: flags.mode, version: flags['list-version'] };

        return this.writeAudiences({
            appId: flags.app,
            done: () => 'Order saved!',
            effect: orderAudiencesEffect(flags.audience, scope),
            scope,
            send: audiences => audiences.order(flags.app, scope, flags.audience),
            yes: flags.yes,
        });
    }
}
