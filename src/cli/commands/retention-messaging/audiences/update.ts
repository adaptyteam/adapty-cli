import { Flags } from '@oclif/core';

import { validateAudienceChange } from '../../../../sdk/adapty/retention-messaging/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { RetentionAudienceCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { audienceIdArg, listVersionFlag, whoFlags, whoFromFlags } from '../../../input/retention-audiences.js';
import { messageIdParser, modeFlag } from '../../../input/retention-messaging.js';
import { updateAudienceEffect } from '../../../views/retention-audiences.js';
import { AUDIENCE_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAudienceListAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAudiencesUpdate extends RetentionAudienceCommand {
    static override summary = 'Change an audience: its title, who it is for, its message or its pause';

    static override description = [
        'Only what you name changes, and the audience keeps its place in the list. --segment and --template replace the whole Who: '
        + 'name every segment that must stay. --everyone removes all its segments; nothing else does.',
        'While the audience has a Live A/B test, a change of who it is for or of its message is refused (409 '
        + 'retention_ab_test_locked): stop the test first. The title and the pause can change.',
        AUDIENCE_WRITE_RULE,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging audiences update AUDIENCE_ID --app UUID --mode production --list-version 8 --pause --yes',
        '<%= config.bin %> retention-messaging audiences update AUDIENCE_ID --app UUID --mode production --list-version 8 --segment UUID --template new_users:7 --yes',
    ];

    static override args = { ...audienceIdArg };

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the audience'),
        ...listVersionFlag,
        title: Flags.string({ description: 'New title' }),
        message: Flags.string({
            description: 'Another promo message or realtime text that the audience shows (ID)',
            parse: messageIdParser,
        }),
        ...whoFlags,
        pause: Flags.boolean({ description: 'Pause it: it answers nobody', exclusive: ['resume'] }),
        resume: Flags.boolean({ description: 'Resume a paused audience', exclusive: ['pause'] }),
        ...yesFlag,
    };

    async run(): Promise<RetentionAudienceListAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAudiencesUpdate);
        const scope = { mode: flags.mode, version: flags['list-version'] };

        const change = {
            messageId: flags.message,
            ...(flags.pause ? { paused: true } : {}),
            ...(flags.resume ? { paused: false } : {}),
            title: flags.title,
            who: whoFromFlags(flags),
        };

        assertValid(validateAudienceChange(change));

        return this.writeAudiences({
            appId: flags.app,
            done: () => `Audience updated: ${args.audience_id}`,
            effect: updateAudienceEffect(args.audience_id, scope, change),
            scope,
            send: audiences => audiences.update(flags.app, args.audience_id, scope, change),
            yes: flags.yes,
        });
    }
}
