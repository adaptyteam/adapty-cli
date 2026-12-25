import { Flags } from '@oclif/core';

import { validateRetentionAbTestChange } from '../../../../sdk/adapty/retention-messaging/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { RetentionWriteCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { retentionAbTestIdArg, variantsFlag } from '../../../input/retention-ab-tests.js';
import { readTheTest, renderRetentionAbTest } from '../../../views/retention-ab-tests.js';
import { AB_TEST_WRITE_RULE, VARIANTS_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsUpdate extends RetentionWriteCommand {
    static override summary = 'Change the name or the variants of a Draft A/B test of a retention audience';

    static override description = [
        'What you do not name stays; --variants replaces all the variants. Only a Draft changes, so the command does not ask: a Live '
        + 'test is refused (409 retention_ab_test_locked), a Completed one too (409 retention_ab_test_not_draft).',
        VARIANTS_RULE,
        AB_TEST_WRITE_RULE,
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging ab-tests update AB_TEST_ID --app UUID --variants \'[{"message_id":"A","weight":70},{"message_id":"B","weight":30}]\'',
    ];

    static override args = { ...retentionAbTestIdArg };

    static override flags = {
        ...appIdFlag,
        name: Flags.string({ description: 'New name of the test' }),
        variants: variantsFlag(),
    };

    async run(): Promise<RetentionAbTestAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsUpdate);
        const change = { name: flags.name, variants: flags.variants };

        assertValid(validateRetentionAbTestChange(change));

        return this.writeOnce({
            lost: readTheTest('update', flags.app, args.ab_test_id),
            send: () => this.adapty.retentionMessaging.abTests.update(flags.app, args.ab_test_id, change),
            view: answer => `A/B test updated!\n${renderRetentionAbTest(answer.data)}`,
        });
    }
}
