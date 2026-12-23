import { AdaptyCommand } from '../../base/adapty/index.js';
import { abTestListFlags, abTestListParams } from '../../input/ab-tests.js';
import { appIdFlag } from '../../input/app.js';
import { renderCrossAbTestPage } from '../../views/cross-ab-tests/record.js';

import type { CrossAbTestSummary, Paginated } from '../../../sdk/adapty/index.js';

export default class CrossAbTestsList extends AdaptyCommand {
    static override description = 'List the crossplacement A/B tests of an app, flow tests by default (--type paywall for paywall tests)';

    static override examples = [
        '<%= config.bin %> cross-ab-tests list --app UUID',
        '<%= config.bin %> cross-ab-tests list --app UUID --type paywall --state live',
        '<%= config.bin %> cross-ab-tests list --app UUID --placement UUID --segment UUID',
    ];

    static override flags = { ...appIdFlag, ...abTestListFlags };

    async run(): Promise<Paginated<CrossAbTestSummary>> {
        const { flags } = await this.parse(CrossAbTestsList);
        const page = await this.adapty.crossAbTests.list(flags.app, abTestListParams(flags));

        this.render(page, renderCrossAbTestPage);

        return page;
    }
}
