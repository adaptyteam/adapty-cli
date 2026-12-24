import { Flags } from '@oclif/core';

import { retentionAbTestStatuses } from '../../../../sdk/adapty/retention-messaging/index.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { renderRetentionAbTests } from '../../../views/retention-ab-tests.js';

import type { RetentionAbTestList } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsList extends AdaptyCommand {
    static override summary = 'List the A/B tests of the retention audiences of one mode, newest first';

    static override description = 'A test splits the subscribers of one audience between its messages. The leader is the one variant with the '
        + 'highest P2BB (the probability in percent that its Save rate is the highest) over every product. When A/B tests are off '
        + 'for the app, the output says so (enabled false in --json). For A/B tests of paywalls and flows, use `ab-tests list`.';

    static override examples = [
        '<%= config.bin %> retention-messaging ab-tests list --app UUID --mode production',
        '<%= config.bin %> retention-messaging ab-tests list --app UUID --mode production --status live',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the A/B tests'),
        status: Flags.option({ description: 'Only the tests with this status', options: retentionAbTestStatuses })(),
    };

    async run(): Promise<RetentionAbTestList> {
        const { flags } = await this.parse(RetentionMessagingAbTestsList);
        const { abTests } = this.adapty.retentionMessaging;
        const list = await abTests.list(flags.app, { mode: flags.mode, status: flags.status });

        this.render(list, renderRetentionAbTests);

        return list;
    }
}
