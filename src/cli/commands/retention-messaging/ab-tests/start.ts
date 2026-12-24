import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { renderRetentionAbTest, startTestEffect } from '../../../views/retention-ab-tests.js';
import { ASK_THE_USER } from '../../../views/retention-messaging.js';

import type { RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsStart extends AdaptyCommand {
    static override summary = 'Start a Draft A/B test of a retention audience';

    static override description = [
        'The subscribers of the audience are split between the variants at once. The weights lock, and until the stop the messages of '
        + 'the test, and the segments and the message of its audience, cannot change. A Live test cannot go back to Draft.',
        'Each message needs the same languages, approved by Apple, and no edit that waits for Apple: else the start is refused '
        + '(409 retention_ab_test_languages_not_ready or retention_ab_test_variant_pending_edit).',
        'It reads the test, then asks in both modes, sandbox and production (--yes; exit 6 when nobody can answer, exit 1 on no). The start is '
        + 'sent once. If its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: read the test, do not repeat.',
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging ab-tests start AB_TEST_ID --app UUID --yes'];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<RetentionAbTestAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsStart);
        const { abTests } = this.adapty.retentionMessaging;
        const { data: test } = await abTests.get(flags.app, args.ab_test_id);

        await confirmAction({
            effect: `${startTestEffect(test)}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const answer = await abTests.start(flags.app, args.ab_test_id).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the start. Read the test with `adapty retention-messaging ab-tests get '
                + `${args.ab_test_id} --app ${flags.app}\` and check its status: live means that it started.`);
        });

        this.render(answer, value => `A/B test started!\n${renderRetentionAbTest(value.data)}`);

        return answer;
    }
}
