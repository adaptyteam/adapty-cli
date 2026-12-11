import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { pageParams, paginationFlags } from '../../input/pagination.js';
import { renderSegmentPage } from '../../views/segments.js';

import type { Paginated, SegmentSummary } from '../../../sdk/adapty/index.js';

export default class SegmentsList extends AdaptyCommand {
    static override description = 'List segments for an app, with how many placements and A/B tests use each one';

    static override examples = [
        '<%= config.bin %> segments list --app 550e8400-...',
        '<%= config.bin %> segments list --app 550e8400-... --page 2 --page-size 50',
    ];

    static override flags = { ...appIdFlag, ...paginationFlags };

    async run(): Promise<Paginated<SegmentSummary>> {
        const { flags } = await this.parse(SegmentsList);
        const page = await this.adapty.segments.list(flags.app, pageParams(flags));

        this.render(page, renderSegmentPage);

        return page;
    }
}
