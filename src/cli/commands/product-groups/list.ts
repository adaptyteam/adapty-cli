import { Flags } from '@oclif/core';

import { pushStores } from '../../../sdk/adapty/index.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { pageParams, paginationFlags } from '../../input/pagination.js';
import { renderPage } from '../../views/list.js';

import type { Paginated, ProductGroup } from '../../../sdk/adapty/index.js';

export default class ProductGroupsList extends AdaptyCommand {
    static override summary = 'List the App Store subscription groups, the Google Play subscriptions or the FunnelFox Billing products of an app';

    static override description = 'App Store: the subscription groups (group_id is the --group-id of `products push`). '
        + 'Google Play: the subscriptions (group_id is the store product ID of a subscription push). FunnelFox Billing: the '
        + 'products of the production organization, also those with no price yet (group_id is the --store-product-id of a '
        + '`products push --store funnelfox-billing` at a new price; group_name is the description of the product, or its '
        + 'ID). FunnelFox Billing needs the app connected in the dashboard (404 funnelfox_billing_not_connected); all its '
        + 'products come in one page. Its prices are in `stores catalog --store funnelfox-billing`.';

    static override examples = [
        '<%= config.bin %> product-groups list --app 550e8400-... --store app_store',
        '<%= config.bin %> product-groups list --app 550e8400-... --store play_store --page 2 --page-size 50',
        '<%= config.bin %> product-groups list --app 550e8400-... --store funnelfox-billing',
    ];

    static override flags = {
        ...appIdFlag,
        ...paginationFlags,
        store: Flags.option({ description: 'Store to list', options: pushStores, required: true })(),
    };

    async run(): Promise<Paginated<ProductGroup>> {
        const { flags } = await this.parse(ProductGroupsList);
        const page = await this.adapty.productGroups.list(flags.app, flags.store, pageParams(flags));

        this.render(page, renderPage);

        return page;
    }
}
