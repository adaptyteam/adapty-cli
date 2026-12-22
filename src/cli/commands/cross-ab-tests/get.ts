import { AdaptyCommand } from '../../base/adapty/index.js';
import { crossAbTestIdArg } from '../../input/ab-tests.js';
import { appIdFlag } from '../../input/app.js';
import { renderCrossAbTest } from '../../views/cross-ab-tests/record.js';

import type { CrossAbTestDetail } from '../../../sdk/adapty/index.js';

export default class CrossAbTestsGet extends AdaptyCommand {
    static override args = { ...crossAbTestIdArg };
    static override description = 'Get a crossplacement A/B test: what each variant shows on each placement. '
        + 'Takes the ab_test_id of a cross_ab_test or flow_cross_ab_test entry of placements get';

    static override examples = ['<%= config.bin %> cross-ab-tests get --app UUID TEST_ID'];
    static override flags = { ...appIdFlag };

    async run(): Promise<CrossAbTestDetail> {
        const { args, flags } = await this.parse(CrossAbTestsGet);
        const test = await this.adapty.crossAbTests.get(flags.app, args.ab_test_id);

        this.render(test, renderCrossAbTest);

        return test;
    }
}
