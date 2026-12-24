import { Flags } from '@oclif/core';

import { retentionStatusActions } from '../../../../sdk/adapty/retention-messaging/index.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { messageIdArg } from '../../../input/retention-messaging.js';
import { ASK_THE_USER, LIVE_TEST_LOCK, renderWritten } from '../../../views/retention-messaging.js';

import type { RetentionMessageAnswer, RetentionStatusAction } from '../../../../sdk/adapty/retention-messaging/index.js';

const ONLY_THROUGH_AUDIENCES = 'In an app with audiences on, a promo message or a realtime text shows only through its audiences: '
    + 'when no audience serves it, the activation of an inactive promo message makes an audience for everyone at the bottom of the '
    + 'audience list, and a realtime text shows to nobody until an audience serves it.';

const effectOf = (action: RetentionStatusAction, messageId: string): string => (action === 'activate'
    ? `Activate retention message ${messageId}. After Apple approves it, Apple shows it to subscribers on the cancel screen. ${ONLY_THROUGH_AUDIENCES}`
    : `Deactivate retention message ${messageId}. Apple stops showing it from now on; the displays that already happened stay.`);

export default class RetentionMessagingMessagesSetStatus extends AdaptyCommand {
    static override summary = 'Activate or deactivate a retention message';

    static override description = 'activate takes an inactive message, deactivate a live one. It asks first in both modes, '
        + `sandbox and production (--yes; exit 6 when nobody can answer, exit 1 on no). The change is sent once. If its answer is lost (exit 5, or `
        + `4 on a 5xx), the result is unknown: read the message, do not repeat. ${ONLY_THROUGH_AUDIENCES} ${LIVE_TEST_LOCK}`;

    static override examples = [
        '<%= config.bin %> retention-messaging messages set-status MESSAGE_ID --app UUID --action deactivate --yes',
    ];

    static override args = { ...messageIdArg };

    static override flags = {
        ...appIdFlag,
        action: Flags.option({ description: 'What to do with the message', options: retentionStatusActions, required: true })(),
        ...yesFlag,
    };

    async run(): Promise<RetentionMessageAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingMessagesSetStatus);

        await confirmAction({
            effect: `${effectOf(flags.action, args.message_id)}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const { messages } = this.adapty.retentionMessaging;

        const answer = await messages.setStatus(flags.app, args.message_id, flags.action).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the action. Read the message with `adapty retention-messaging messages '
                + `get ${args.message_id} --app ${flags.app}\` and check its state.`);
        });

        this.render(answer, renderWritten(flags.action === 'activate' ? 'Message activated!' : 'Message deactivated!'));

        return answer;
    }
}
