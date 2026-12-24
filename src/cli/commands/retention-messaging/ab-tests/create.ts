import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { variantsFlag } from '../../../input/retention-ab-tests.js';
import { audienceParser } from '../../../input/retention-audiences.js';
import { modeFlag } from '../../../input/retention-messaging.js';
import { renderRetentionAbTest } from '../../../views/retention-ab-tests.js';
import { VARIANTS_RULE } from '../../../views/retention-messaging.js';

import type { RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingAbTestsCreate extends AdaptyCommand {
    static override summary = 'Create a Draft A/B test of the messages of a retention audience';

    static override description = [
        'A Draft changes nothing that subscribers see, so the command does not ask; `ab-tests start` does. An audience has at most '
        + 'one Draft or Live test. With no --name the test gets the name of the audience.',
        VARIANTS_RULE,
        'The create is sent once. If its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: read `ab-tests list`, do '
        + 'not repeat.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging ab-tests create --app UUID --mode production --audience UUID --variants \'[{"message_id":"A"},{"message_id":"B"}]\'',
        '<%= config.bin %> retention-messaging ab-tests create --app UUID --mode production --audience UUID --name "Offer or nothing" --variants \'[{"message_id":"A","weight":80},{"message_id":null,"weight":20}]\'',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the audience'),
        audience: Flags.string({ description: 'The audience to test (ID)', parse: audienceParser, required: true }),
        name: Flags.string({ description: 'Name of the test' }),
        variants: variantsFlag({ required: true }),
    };

    async run(): Promise<RetentionAbTestAnswer> {
        const { flags } = await this.parse(RetentionMessagingAbTestsCreate);

        const answer = await this.adapty.retentionMessaging.abTests.create(flags.app, {
            audienceId: flags.audience,
            mode: flags.mode,
            name: flags.name,
            variants: flags.variants,
        }).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the create. Look for a Draft test of the audience with `adapty '
                + `retention-messaging ab-tests list --app ${flags.app} --mode ${flags.mode} --status draft\`.`);
        });

        this.render(answer, value => `A/B test created!\n${renderRetentionAbTest(value.data)}`);

        return answer;
    }
}
