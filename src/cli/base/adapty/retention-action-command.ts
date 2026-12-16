import { withUnknownResult } from '../../errors/unknown-result.js';
import { confirmAction } from '../../input/confirm.js';
import { ASK_THE_USER, renderWritten } from '../../views/retention-messaging.js';

import { AdaptyCommand } from './adapty-command.js';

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
 * AdaptyCommand plus what the four actions on a retention message that needs action share: ask, send
 * once, say how to check a lost answer, and print the message as it is now with no claim of a change.
 */
export abstract class RetentionActionCommand extends AdaptyCommand {
    protected async runAction(action: RetentionAction): Promise<RetentionMessageAnswer> {
        await confirmAction({
            effect: `${action.effect}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: action.yes,
        });

        const answer = await action.send(this.adapty.retentionMessaging.messages).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the action. Read the message with `adapty retention-messaging messages '
                + `get ${action.messageId} --app ${action.appId}\` and check its statuses.`);
        });

        this.render(answer, renderWritten(`The message now. ${action.unchanged}`));

        return answer;
    }
}
