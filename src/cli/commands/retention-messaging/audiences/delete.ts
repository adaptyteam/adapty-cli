import { RetentionAudienceCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { audienceIdArg, listVersionFlag } from '../../../input/retention-audiences.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { deleteAudienceEffect } from '../../../views/retention-audiences.js';
import { AUDIENCE_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAudienceListAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAudiencesDelete extends RetentionAudienceCommand {
    static override summary = 'Delete an audience; its message stays';

    static override description = [
        'It cannot be undone, and a Draft A/B test of the audience is deleted with it. An audience with a Live A/B test is refused '
        + '(409 retention_ab_test_locked): stop the test first. To stop an audience for a time, use `audiences update --pause`.',
        AUDIENCE_WRITE_RULE,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging audiences delete AUDIENCE_ID --app UUID --mode production --list-version 8 --yes',
    ];

    static override args = { ...audienceIdArg };

    static override flags = { ...appIdFlag, ...modeFlag('The Apple environment of the audience'), ...listVersionFlag, ...yesFlag };

    async run(): Promise<RetentionAudienceListAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAudiencesDelete);
        const scope = { mode: flags.mode, version: flags['list-version'] };

        return this.writeAudiences({
            appId: flags.app,
            done: () => `Audience deleted: ${args.audience_id}`,
            effect: deleteAudienceEffect(args.audience_id, scope),
            scope,
            send: audiences => audiences.delete(flags.app, args.audience_id, scope),
            yes: flags.yes,
        });
    }
}
