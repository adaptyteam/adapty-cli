import { renderWritten } from '../../views/retention-messaging.js';

import { RetentionWriteCommand } from './retention-write-command.js';

import type { RetentionMessageAnswer, RetentionMessagingApi } from '../../../sdk/adapty/retention-messaging/index.js';

type RetentionAction = {
    appId: string;
    /** What the action does, in words: the question, and the refusal when nobody can answer it. */
    effect: string;
    messageId: string;
    send: (messages: RetentionMessagingApi['messages']) => Promise<RetentionMessageAnswer>;
    /** When the action changed nothing: the answer does not say whether it did. */
    unchanged: string;
    yes: boolean;
};

/**
 * RetentionWriteCommand plus what the four actions on a retention message that needs action share: ask, send
 * once, say how to check a lost answer, and print the message as it is now with no claim of a change.
 */
export abstract class RetentionActionCommand extends RetentionWriteCommand {
    protected runAction(action: RetentionAction): Promise<RetentionMessageAnswer> {
        return this.writeOnce({
            ask: action,
            lost: 'Do not repeat the action. Read the message with `adapty retention-messaging messages '
                + `get ${action.messageId} --app ${action.appId}\` and check its statuses.`,
            send: () => action.send(this.adapty.retentionMessaging.messages),
            view: renderWritten(`The message now. ${action.unchanged}`),
        });
    }
}
