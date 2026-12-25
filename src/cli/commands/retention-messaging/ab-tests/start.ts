import { RetentionWriteCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { yesFlag } from '../../../input/confirm.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { readTheTest, renderRetentionAbTest, startTestEffect } from '../../../views/retention-ab-tests.js';
import { AB_TEST_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsStart extends RetentionWriteCommand {
    static override summary = 'Start a Draft A/B test of a retention audience';

    static override description = [
        'The subscribers of the audience are split between the variants at once. The weights lock, and until the stop the messages of '
        + 'the test, and the segments and the message of its audience, cannot change. A Live test cannot go back to Draft.',
        'Each message needs the same languages, approved by Apple, and no edit that waits for Apple: else the start is refused '
        + '(409 retention_ab_test_languages_not_ready or retention_ab_test_variant_pending_edit).',
        'It reads the test, then asks in both modes, sandbox and production (--yes; exit 6 when nobody can answer, exit 1 on no). '
        + AB_TEST_WRITE_RULE,
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging ab-tests start AB_TEST_ID --app UUID --yes'];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionAbTestAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsStart);
        const { abTests } = this.adapty.retentionMessaging;
        const { data: test } = await abTests.get(flags.app, args.ab_test_id);

        return this.writeOnce({
            ask: { effect: startTestEffect(test), yes: flags.yes },
            lost: readTheTest('start', flags.app, args.ab_test_id, ' and check its status: live means that it started'),
            send: () => abTests.start(flags.app, args.ab_test_id),
            view: answer => `A/B test started!\n${renderRetentionAbTest(answer.data)}`,
        });
    }
}
