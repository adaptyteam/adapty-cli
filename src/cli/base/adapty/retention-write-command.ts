import { withUnknownResult } from '../../errors/unknown-result.js';
import { confirmAction } from '../../input/confirm.js';
import { ASK_THE_USER } from '../../views/retention-messaging.js';

import { AdaptyCommand } from './adapty-command.js';

type RetentionWrite<T> = {
    ask?: { effect: string; yes: boolean };
    lost: string;
    send: () => Promise<T>;
    view: (answer: T) => string;
};

export abstract class RetentionWriteCommand extends AdaptyCommand {
    protected async writeOnce<T>({ ask, lost, send, view }: RetentionWrite<T>): Promise<T> {
        if (ask !== undefined) {
            await confirmAction({
                effect: `${ask.effect}\n${ASK_THE_USER}`,
                interactive: this.interactive,
                signal: this.signal,
                yes: ask.yes,
            });
        }

        const answer = await send().catch((error: unknown) => {
            throw withUnknownResult(error, lost);
        });

        this.render(answer, view);

        return answer;
    }
}
