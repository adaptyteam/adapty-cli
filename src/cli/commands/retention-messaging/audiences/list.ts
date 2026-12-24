import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { renderAudienceList } from '../../../views/retention-audiences.js';

import type { RetentionAudienceListAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAudiencesList extends AdaptyCommand {
    static override summary = 'Show the audience list of one mode, top first, with its version';

    static override description = [
        'An audience says which subscribers see which message. When a subscriber opens the cancel screen, the first audience from '
        + 'the top that takes the subscriber and has a live message for the product answers; when none does, the default message '
        + 'of the product shows.',
        'Each audience has its Who (everyone, or a subscriber in any one of its segments), its message, its pause, its warnings and '
        + 'its Draft or Live A/B test. Warnings: never_reached and partly_reached (audiences for everyone above it take all or '
        + 'some of its products), skipped (its message is not live), last_known_fields (a segment uses a field that can be old). '
        + 'The version goes into the next write as --list-version. --json also has every message of the mode.',
        'When the app is not on audiences, the output says so (enabled false in --json).',
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging audiences list --app UUID --mode production'];

    static override flags = { ...appIdFlag, ...modeFlag('The Apple environment of the audiences') };

    async run(): Promise<RetentionAudienceListAnswer> {
        const { flags } = await this.parse(RetentionMessagingAudiencesList);
        const answer = await this.adapty.retentionMessaging.audiences.list(flags.app, flags.mode);

        this.render(answer, renderAudienceList);

        return answer;
    }
}
