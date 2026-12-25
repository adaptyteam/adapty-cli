import { renderAudienceList } from '../../views/retention-audiences.js';

import { RetentionWriteCommand } from './retention-write-command.js';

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

export abstract class RetentionAudienceCommand extends RetentionWriteCommand {
    protected writeAudiences<T extends RetentionAudienceListAnswer>(write: AudienceWrite<T>): Promise<T> {
        const { mode, version } = write.scope;

        return this.writeOnce({
            ask: write,
            lost: 'Do not repeat the write. Read the list with `adapty retention-messaging audiences list '
                + `--app ${write.appId} --mode ${mode}\` and look for the change: the write was made on version ${version}.`,
            send: () => write.send(this.adapty.retentionMessaging.audiences),
            view: answer => `${write.done(answer)}\n${renderAudienceList(answer)}`,
        });
    }
}
