import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { pageParams, paginationFlags } from '../../input/pagination.js';
import { renderPage } from '../../views/list.js';

import type { Flow, Paginated } from '../../../sdk/adapty/index.js';

export default class FlowsList extends AdaptyCommand {
    static override description = 'List flows for an app';
    static override examples = ['<%= config.bin %> flows list --app 550e8400-...'];
    static override flags = {
        ...appIdFlag,
        ...paginationFlags,
    };

    async run(): Promise<Paginated<Flow>> {
        const { flags } = await this.parse(FlowsList);
        const page = await this.adapty.flows.list(flags.app, pageParams(flags));

        this.render(page, renderPage);

        return page;
    }
}
