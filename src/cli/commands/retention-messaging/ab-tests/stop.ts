import { ApiError } from '../../../../sdk/core/errors.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { retentionAbTestIdArg, winnerFlags } from '../../../input/retention-ab-tests.js';
import { renderRetentionAbTest, stoppedTestLine, stopTestEffect } from '../../../views/retention-ab-tests.js';
import { ASK_THE_USER } from '../../../views/retention-messaging.js';

import type { RetentionAbTest, RetentionAbTestAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

const refusal = (code: string, status: number, field: string, message: string): ApiError => new ApiError({
    code,
    details: { errors: { [field]: [message] } },
    message,
    status,
});

/** The refusals that the read already shows: with one of them, the question would state an outcome that cannot be. */
const assertCanStop = (test: RetentionAbTest, winnerVariantId: string | undefined): void => {
    if (test.status !== 'live') {
        throw refusal('retention_ab_test_not_live', 409, 'non_field_errors', `Only a Live test can be stopped: this one is ${test.status}`);
    }

    const variantIds = test.variants.map(variant => variant.variant_id);

    if (winnerVariantId !== undefined && !variantIds.includes(winnerVariantId)) {
        throw refusal('retention_ab_test_winner_invalid', 400, 'winner_variant_id', 'The winner is a variant of this test, by its variant '
            + `ID (not its message ID): ${variantIds.join(', ')}`);
    }
};

export default class RetentionMessagingAbTestsStop extends AdaptyCommand {
    static override summary = 'Stop a Live A/B test of a retention audience, with a winner or with none';

    static override description = [
        'It cannot be undone. Say the outcome yourself: --winner or --no-winner. A winner with a message becomes the only message of '
        + 'the audience at once, with no Apple review. "Without this audience" as the winner pauses the audience at once. With '
        + '--no-winner the audience keeps the first variant. An audience that is paused stays paused.',
        'It reads the test, then asks in both modes, sandbox and production, and the question says which of these will happen (--yes; exit 6 when '
        + 'nobody can answer, exit 1 on no). The stop is sent once. If its answer is lost (exit 5, or 4 on a 5xx), the result is '
        + 'unknown: read the test, do not repeat.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging ab-tests stop AB_TEST_ID --app UUID --winner VARIANT_ID --yes',
        '<%= config.bin %> retention-messaging ab-tests stop AB_TEST_ID --app UUID --no-winner --yes',
    ];

    static override args = { ...retentionAbTestIdArg };

    static override flags = { ...appIdFlag, ...winnerFlags, ...yesFlag };

    async run(): Promise<RetentionAbTestAnswer> {
        const { args, flags } = await this.parse(RetentionMessagingAbTestsStop);
        const { abTests } = this.adapty.retentionMessaging;
        const { data: test } = await abTests.get(flags.app, args.ab_test_id);

        assertCanStop(test, flags.winner);

        await confirmAction({
            effect: `${stopTestEffect(test, flags.winner)}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const answer = await abTests.stop(flags.app, args.ab_test_id, flags.winner).catch((error: unknown) => {
            throw withUnknownResult(error, 'Do not repeat the stop. Read the test with `adapty retention-messaging ab-tests get '
                + `${args.ab_test_id} --app ${flags.app}\` and check its status and its winner: completed means that it stopped.`);
        });

        this.render(answer, value => `${stoppedTestLine(value.data)}\n${renderRetentionAbTest(value.data)}`);

        return answer;
    }
}
