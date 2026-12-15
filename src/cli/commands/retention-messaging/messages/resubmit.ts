import { RetentionActionCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { messageIdArg } from '../../../input/retention-messaging.js';
import { ACTION_RULE, CHOOSE_AN_ACTION } from '../../../views/retention-messaging.js';

import type { RetentionMessageAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingMessagesResubmit extends RetentionActionCommand {
    static override summary = 'Send again, with no change, what Apple rejected in a retention message';

    static override description = [
        'Sends to Apple again every text and image that Apple rejected, and each text that waits for a rejected image. The content '
        + 'stays the same, so Apple can reject it again: use `messages update` to correct it. An inactive message stays inactive.',
        ACTION_RULE,
        CHOOSE_AN_ACTION,
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging messages resubmit MESSAGE_ID --app UUID --yes'];

    static override args = { ...messageIdArg };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionMessageAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingMessagesResubmit);

        return this.runAction({
            appId: flags.app,
            effect: `Send again to Apple everything that Apple rejected in retention message ${args.message_id}, with no change. `
                + 'Apple can reject the same content again. After Apple approves it, an active message shows it to subscribers.',
            messageId: args.message_id,
            send: messages => messages.resubmit(flags.app, args.message_id),
            unchanged: 'If Apple had rejected nothing, nothing changed.',
            yes: flags.yes,
        });
    }
}
