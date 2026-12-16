import { RetentionActionCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { messageIdArg } from '../../../input/retention-messaging.js';
import { ACTION_RULE, CHOOSE_AN_ACTION } from '../../../views/retention-messaging.js';

import type { RetentionMessageAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingMessagesRetry extends RetentionActionCommand {
    static override summary = 'Send again what failed to send in a retention message';

    static override description = [
        'Sends to Apple again the texts, the images and the default-message assignments of products whose send failed. The content '
        + 'stays the same. When send_failed_reason is apple_limit, the send can fail again until Apple has room for the message. '
        + 'An inactive message stays inactive.',
        ACTION_RULE,
        CHOOSE_AN_ACTION,
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging messages retry MESSAGE_ID --app UUID --yes'];

    static override args = { ...messageIdArg };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionMessageAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingMessagesRetry);

        return this.runAction({
            appId: flags.app,
            effect: `Send again to Apple everything in retention message ${args.message_id} that failed to send. The content stays `
                + 'the same. After Apple approves it, an active message shows it to subscribers.',
            messageId: args.message_id,
            send: messages => messages.retry(flags.app, args.message_id),
            unchanged: 'If nothing had failed to send, nothing changed.',
            yes: flags.yes,
        });
    }
}
