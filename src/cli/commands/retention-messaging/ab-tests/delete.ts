import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { renderDeletion } from '../../../views/removal.js';

import type { Deletion } from '../../../../sdk/adapty/index.js';

export default class RetentionMessagingAbTestsDelete extends AdaptyCommand {
    static override summary = 'Delete a Draft A/B test of a retention audience';

    static override description = 'Only a Draft can be deleted, and subscribers see no change, so the command does not ask. A Live test is '
        + 'refused (409 retention_ab_test_locked), a Completed one too (409 retention_ab_test_not_draft). The delete is sent once: '
        + 'if its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: read the test, do not repeat.';

    static override examples = ['<%= config.bin %> retention-messaging ab-tests delete AB_TEST_ID --app UUID'];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsDelete);

        await this.adapty.retentionMessaging.abTests.delete(flags.app, args.ab_test_id).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the delete. Read the test with `adapty retention-messaging ab-tests get '
                + `${args.ab_test_id} --app ${flags.app}\`: retention_ab_test_not_found means that it is deleted.`);
        });

        const deletion = { deleted: true as const, id: args.ab_test_id };

        this.render(deletion, renderDeletion('Deleted A/B test'));

        return deletion;
    }
}
