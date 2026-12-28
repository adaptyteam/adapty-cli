import { Flags } from '@oclif/core';

import {
    retentionMessageStates,
    retentionMessageTypes,
    retentionOrderings,
    retentionStatusFilters,
} from '../../../../sdk/adapty/retention-messaging/index.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { pageParams, paginationFlags } from '../../../input/pagination.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { renderPage } from '../../../views/list.js';
import { CHOOSE_AN_ACTION } from '../../../views/retention-messaging.js';

import type { RetentionMessageList } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingMessagesList extends AdaptyCommand {
    static override summary = 'List the retention messages of one mode, with their metrics';

    static override description = [
        'Each row has the name, type, state and six metrics of the last 12 months, the columns of the dashboard table, with the '
        + 'audiences that serve the message and its Draft and Live A/B tests. The '
        + 'dashboard table counts its selected period (Last 30 days by default), so its numbers can differ. A display is one '
        + '(subscription, UTC day) pair. shown = retained + churned + pending. retention_rate = retained / (retained + churned) '
        + '× 100, one decimal. save_rate = saved_users / matured displays (older than 24 hours) × 100, one decimal. A rate with '
        + 'a zero denominator is 0.0. saved_revenue is in USD before the Apple commission, two decimals. For another period or a '
        + 'split by product, country or day, use `retention-messaging report`.',
        'The read asks Apple for review results and saves them, as the dashboard does: it can start to show a message that '
        + 'Apple has approved to subscribers. meta.exists says whether the mode has any message, with no filter.',
        '--status needs_action finds each message with a failed send or a rejection in any language or image, also when the '
        + 'message is ready or inactive. The other four values tell only the state of English (US), its text and its images. '
        + '--active gives the messages that are turned on, also while they are in review or rejected, --inactive the ones that '
        + 'are turned off; with neither flag the list has both.',
        CHOOSE_AN_ACTION,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging messages list --app UUID --mode production --state live',
        '<%= config.bin %> retention-messaging messages list --app UUID --mode sandbox --search "Winter" --ordering -name',
        '<%= config.bin %> retention-messaging messages list --app UUID --mode production --status needs_action --active',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the messages'),
        active: Flags.boolean({ description: 'Only the messages that are turned on, in review or rejected too', exclusive: ['inactive'] }),
        inactive: Flags.boolean({ description: 'Only the messages that are turned off', exclusive: ['active'] }),
        ordering: Flags.option({ description: 'Sort order; a minus sorts descending', options: retentionOrderings })(),
        search: Flags.string({ description: 'Part of the name (any case), or the exact message ID' }),
        state: Flags.option({ description: 'Only the messages in this state', options: retentionMessageStates })(),
        status: Flags.option({
            description: 'needs_action: a failed send or a rejection in any language or image; the others: only the state of English (US)',
            options: retentionStatusFilters,
        })(),
        type: Flags.option({ description: 'Only the messages of this type', options: retentionMessageTypes })(),
        ...paginationFlags,
    };

    async run(): Promise<RetentionMessageList> {
        const { flags } = await this.parse(RetentionMessagingMessagesList);

        const list = await this.adapty.retentionMessaging.messages.list(flags.app, {
            // oclif leaves a boolean flag undefined when it is not given: no filter
            enabled: flags.inactive ? false : flags.active,
            mode: flags.mode,
            ordering: flags.ordering,
            search: flags.search,
            state: flags.state,
            status: flags.status,
            type: flags.type,
            ...pageParams(flags),
        });

        this.render(list, renderPage);

        return list;
    }
}
