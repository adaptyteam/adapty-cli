import { AdaptyCommand } from '../../base/adapty/index.js';
import { abTestListFlags, abTestListParams } from '../../input/ab-tests.js';
import { appIdFlag } from '../../input/app.js';
import { renderAbTestPage } from '../../views/ab-tests/record.js';

import type { AbTestSummary, Paginated } from '../../../sdk/adapty/index.js';

export default class AbTestsList extends AdaptyCommand {
    static override description = 'List the A/B tests of an app, flow tests by default (--type paywall for paywall tests). '
        + 'Crossplacement tests are in cross-ab-tests list';

    static override examples = [
        '<%= config.bin %> ab-tests list --app UUID',
        '<%= config.bin %> ab-tests list --app UUID --type paywall --state live',
        '<%= config.bin %> ab-tests list --app UUID --placement UUID --placement UUID --segment UUID',
    ];

    static override flags = { ...appIdFlag, ...abTestListFlags };

    async run(): Promise<Paginated<AbTestSummary>> {
        const { flags } = await this.parse(AbTestsList);
        const page = await this.adapty.abTests.list(flags.app, abTestListParams(flags));

        this.render(page, renderAbTestPage);

        return page;
    }
}
