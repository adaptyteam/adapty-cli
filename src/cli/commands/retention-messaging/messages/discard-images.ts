import { RetentionActionCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { messageIdArg } from '../../../input/retention-messaging.js';
import { ACTION_RULE, CHOOSE_AN_ACTION } from '../../../views/retention-messaging.js';

import type { RetentionMessageAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingMessagesDiscardImages extends RetentionActionCommand {
    static override summary = 'Drop the edits of the header image and the bullet icons of a retention message';

    static override description = [
        'The live header image and the live bullet icons come back, in all languages together. This cannot be undone. Text edits '
        + 'stay and can go to Apple review again. A new bullet point keeps its icon. When no language has a live version, nothing '
        + 'changes.',
        ACTION_RULE,
        CHOOSE_AN_ACTION,
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging messages discard-images MESSAGE_ID --app UUID --yes'];

    static override args = { ...messageIdArg };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionMessageAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingMessagesDiscardImages);

        return this.runAction({
            appId: flags.app,
            effect: `Discard the edits of the header image and the bullet icons of retention message ${args.message_id}, in all `
                + 'languages. This cannot be undone. The live images come back. Text edits stay and can go to Apple review again.',
            messageId: args.message_id,
            send: messages => messages.discardImages(flags.app, args.message_id),
            unchanged: 'If no image had an edit or no language had a live version, nothing changed.',
            yes: flags.yes,
        });
    }
}
