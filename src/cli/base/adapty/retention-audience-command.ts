import { withUnknownResult } from '../../errors/unknown-result.js';
import { confirmAction } from '../../input/confirm.js';
import { renderAudienceList } from '../../views/retention-audiences.js';
import { ASK_THE_USER } from '../../views/retention-messaging.js';

import { AdaptyCommand } from './adapty-command.js';

import type {
    AudienceWriteScope,
    RetentionAudienceListAnswer,
    RetentionMessagingApi,
} from '../../../sdk/adapty/retention-messaging/index.js';

type AudienceWrite<T> = {
    appId: string;
    done: (answer: T) => string;
    effect: string;
    scope: AudienceWriteScope;
    send: (audiences: RetentionMessagingApi['audiences']) => Promise<T>;
    yes: boolean;
};

/** AdaptyCommand plus what the four audience writes share: ask, send once, print the list with its new version. */
export abstract class RetentionAudienceCommand extends AdaptyCommand {
    protected async writeAudiences<T extends RetentionAudienceListAnswer>(write: AudienceWrite<T>): Promise<T> {
        const { mode, version } = write.scope;

        await confirmAction({
            effect: `${write.effect}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: write.yes,
        });

        const answer = await write.send(this.adapty.retentionMessaging.audiences).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the write. Read the list with `adapty retention-messaging audiences list '
                + `--app ${write.appId} --mode ${mode}\` and look for the change: the write was made on version ${version}.`);
        });

        this.render(answer, value => `${write.done(value)}\n${renderAudienceList(value)}`);

        return answer;
    }
}
