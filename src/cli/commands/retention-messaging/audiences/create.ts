import { Flags } from '@oclif/core';

import { RetentionAudienceCommand } from '../../../base/adapty/index.js';
import { usageError } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { listVersionFlag, whoFlags, whoFromFlags } from '../../../input/retention-audiences.js';
import { messageIdParser, modeFlag } from '../../../input/retention-messaging.js';
import { createAudienceEffect } from '../../../views/retention-audiences.js';
import { AUDIENCE_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAudienceCreatedAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAudiencesCreate extends RetentionAudienceCommand {
    static override summary = 'Create an audience: who sees a promo message or a realtime text';

    static override description = [
        'Say who it is for: --everyone, or --segment and --template for some subscribers (a subscriber in any one of them '
        + 'matches). An audience for some subscribers goes to the top of the list, one for everyone to the bottom. A default '
        + 'message has no audience.',
        AUDIENCE_WRITE_RULE,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging audiences create --app UUID --mode production --list-version 7 --title "Trials" --message UUID --template free_trial --yes',
        '<%= config.bin %> retention-messaging audiences create --app UUID --mode sandbox --list-version 7 --title "All" --message UUID --everyone --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the audience'),
        ...listVersionFlag,
        title: Flags.string({ description: 'Title of the audience', required: true }),
        message: Flags.string({
            description: 'The promo message or realtime text that the audience shows (ID)',
            parse: messageIdParser,
            required: true,
        }),
        ...whoFlags,
        paused: Flags.boolean({ default: false, description: 'Create it paused: it answers nobody until you resume it' }),
        ...yesFlag,
    };

    async run(): Promise<RetentionAudienceCreatedAnswer> {
        const { flags } = await this.parse(RetentionMessagingAudiencesCreate);
        const who = whoFromFlags(flags);

        if (who === undefined) {
            throw usageError('Say who the audience is for: --everyone, or at least one --segment or --template.');
        }

        const input = {
            messageId: flags.message,
            mode: flags.mode,
            paused: flags.paused,
            title: flags.title,
            version: flags['list-version'],
            who,
        };

        return this.writeAudiences({
            appId: flags.app,
            done: answer => `Audience created: ${answer.audience_id}`,
            effect: createAudienceEffect(input),
            scope: input,
            send: audiences => audiences.create(flags.app, input),
            yes: flags.yes,
        });
    }
}
