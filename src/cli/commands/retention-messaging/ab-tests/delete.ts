import { RetentionWriteCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { renderDeletion } from '../../../views/removal.js';
import { readTheTest } from '../../../views/retention-ab-tests.js';
import { AB_TEST_WRITE_RULE } from '../../../views/retention-messaging.js';

import type { Deletion } from '../../../../sdk/adapty/index.js';

export default class RetentionMessagingAbTestsDelete extends RetentionWriteCommand {
    static override summary = 'Delete a Draft A/B test of a retention audience';

    static override description = 'Only a Draft can be deleted, and subscribers see no change, so the command does not ask. A Live test is '
        + 'refused (409 retention_ab_test_locked), a Completed one too (409 retention_ab_test_not_draft). '
        + AB_TEST_WRITE_RULE;

    static override examples = ['<%= config.bin %> retention-messaging ab-tests delete AB_TEST_ID --app UUID'];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsDelete);
        const { abTests } = this.adapty.retentionMessaging;

        return this.writeOnce({
            lost: readTheTest('delete', flags.app, args.ab_test_id, ': retention_ab_test_not_found means that it is deleted'),
            async send() {
                await abTests.delete(flags.app, args.ab_test_id);

                return { deleted: true as const, id: args.ab_test_id };
            },
            view: renderDeletion('Deleted A/B test'),
        });
    }
}
