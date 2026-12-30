import { Flags } from '@oclif/core';

import { catalogPeriods, pushStores } from '../../../sdk/adapty/index.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { parseHidingValues } from '../../input/secret.js';
import { renderCatalog } from '../../views/store-catalog.js';

import type { StoreCatalog } from '../../../sdk/adapty/index.js';

export default class StoresCatalog extends AdaptyCommand {
    static override summary = 'List the products of a store, to link one to a product';

    static override description = [
        'The products of the App Store, Google Play or FunnelFox Billing as the dashboard product form lists them to link: '
        + 'the App Store and Google Play in-app products for --period lifetime, nonsubscriptions, uncategorised and '
        + 'consumable, and their subscriptions for the other periods (a Google Play subscription once for each base plan); '
        + 'for FunnelFox Billing, the prices of the production organization that renew by the period (lifetime: paid '
        + 'once), one item for each product of a price. List with the period of the product you link. Every item comes '
        + 'in one page, read from the store at each call; nothing is written.',
        'vendor_product_id ("Linked here") is the store product of this app that links the item already, a deleted '
        + 'product of the app too. For FunnelFox Billing: in_sandbox false means the sandbox organization lacks it, and '
        + 'Adapty copies it there when you link it; linked_in_other_app true means another app connected to the same '
        + 'FunnelFox Billing organization links it (a deleted product too). Do not link that one: one purchase would be '
        + 'recorded in both apps, and the server refuses it with funnelfox_billing_price_linked_in_other_app. Which app '
        + 'links it is not told.',
        'To connect an item, link it to an Adapty product with `products store-products upsert --file`, the body '
        + '{"store":"app_store","app_store_id":"<store_product_id>","subscription_group_id":"<subscription_group_id>"}, '
        + '{"store":"play_store","play_store_id":"<store_product_id>","base_plan_id":"<base_plan_id>"} or '
        + '{"store":"funnelfox-billing","product_id":"<store_product_id>","price_id":"<price_id>"}. To create a new '
        + 'FunnelFox Billing price, use `products push --store funnelfox-billing`.',
        'The App Store needs the App Store Connect API key and Google Play the service account key (400 '
        + 'missing_store_credentials; 400 app_store_connect_unauthorized when Apple rejects the key). FunnelFox Billing '
        + 'needs the app connected (404 funnelfox_billing_not_connected: connect it in the dashboard, App settings → '
        + 'FunnelFox Billing); when FunnelFox Billing is busy or does not answer: 429 funnelfox_billing_busy, 502 '
        + 'funnelfox_billing_unavailable or funnelfox_billing_access_denied. Needs view rights.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> stores catalog --app UUID --store funnelfox-billing --period monthly',
        '<%= config.bin %> stores catalog --app UUID --store app_store --period annual --json',
        '<%= config.bin %> stores catalog --app UUID --store play_store --period consumable',
    ];

    static override flags = {
        ...appIdFlag,
        period: Flags.option({ description: 'Period of the Adapty product to link', options: catalogPeriods, required: true })(),
        store: Flags.option({ description: 'Store to list', options: pushStores, required: true })(),
    };

    async run(): Promise<StoreCatalog> {
        const { flags } = await parseHidingValues(() => this.parse(StoresCatalog));
        const catalog = await this.adapty.stores.catalog(flags.app, flags.store, flags.period);

        this.render(catalog, renderCatalog(flags.app, flags.store, flags.period));

        return catalog;
    }
}
