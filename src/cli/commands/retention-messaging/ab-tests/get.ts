import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { renderRetentionAbTest } from '../../../views/retention-ab-tests.js';

import type { RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsGet extends AdaptyCommand {
    static override summary = 'Show one A/B test of a retention audience';

    static override description = 'Its status, its audience, its leader, its winner, and each variant with its variant ID, its message and its '
        + 'weight. The variant "Without this audience" has no message (message_id null in --json): its subscribers go on to the '
        + 'next audience that answers, or the default message.';

    static override examples = ['<%= config.bin %> retention-messaging ab-tests get AB_TEST_ID --app UUID'];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag };

    async run(): Promise<RetentionAbTestAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsGet);
        const answer = await this.adapty.retentionMessaging.abTests.get(flags.app, args.ab_test_id);

        this.render(answer, value => renderRetentionAbTest(value.data));

        return answer;
    }
}
