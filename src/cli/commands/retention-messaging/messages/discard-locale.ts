import { Args } from '@oclif/core';

import { RetentionActionCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { messageIdArg } from '../../../input/retention-messaging.js';
import { ACTION_RULE, CHOOSE_AN_ACTION, DISCARD_LOCALE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionMessageAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingMessagesDiscardLocale extends RetentionActionCommand {
    static override summary = 'Drop the text edit of one language of a retention message';

    static override description = [
        'Drops the edit that is not live yet, and the live text of the language comes back. This cannot be undone. A language with '
        + 'no live version is removed from the message; English (US) with no live version is refused (exit 4). Image edits stay. '
        + 'When the language has no edit, the message stays as it is.',
        DISCARD_LOCALE_RULE,
        ACTION_RULE,
        CHOOSE_AN_ACTION,
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging messages discard-locale MESSAGE_ID de-DE --app UUID --yes'];

    static override args = {
        ...messageIdArg,
        locale: Args.string({ description: 'Language of the text edit, for example de-DE', required: true }),
    };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionMessageAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingMessagesDiscardLocale);

        return this.runAction({
            appId: flags.app,
            effect: `Discard the ${args.locale} text edit of retention message ${args.message_id}, also if it is in review. This cannot `
                + `be undone. The live text comes back. If ${args.locale} has no live version, the language is removed from the `
                + 'message. Image edits stay.',
            messageId: args.message_id,
            send: messages => messages.discardLocale(flags.app, args.message_id, args.locale),
            unchanged: `If ${args.locale} had no text edit, nothing changed.`,
            yes: flags.yes,
        });
    }
}
