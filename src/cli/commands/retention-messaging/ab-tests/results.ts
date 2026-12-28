import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { retentionAbTestIdArg } from '../../../input/retention-ab-tests.js';
import { renderRetentionAbTestResults } from '../../../views/retention-ab-tests.js';

import type { RetentionAbTestResults } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsResults extends AdaptyCommand {
    static override summary = 'Show the results of an A/B test of a retention audience, one row for each variant';

    static override description = 'Over every product, or over one App Store product (--store-product-id). p2bb is the probability in percent that '
        + 'the Save rate of the variant is the highest; the leader is the one variant with the highest, or none. saved_revenue is '
        + 'in USD. capped_at says that the results of an old test stop at that time. In sandbox only subscriptions and shown carry '
        + 'meaning. A subscription counts in the variant that it got first.';

    static override examples = [
        '<%= config.bin %> retention-messaging ab-tests results AB_TEST_ID --app UUID',
        '<%= config.bin %> retention-messaging ab-tests results AB_TEST_ID --app UUID --store-product-id com.example.annual --json',
    ];

    static override args = { ...retentionAbTestIdArg };

    static override flags = {
        ...appIdFlag,
        'store-product-id': Flags.string({
            description: 'Only this App Store product: its product ID in the store (store_id in the other answers), not the Adapty UUID',
        }),
    };

    async run(): Promise<RetentionAbTestResults> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsResults);
        const { abTests } = this.adapty.retentionMessaging;
        const results = await abTests.results(flags.app, args.ab_test_id, flags['store-product-id']);

        if (!this.jsonEnabled()) {
            const { data: test } = await abTests.get(flags.app, args.ab_test_id);

            this.log(renderRetentionAbTestResults(results, test));
        }

        return results;
    }
}
