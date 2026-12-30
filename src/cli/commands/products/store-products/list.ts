import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { productFlag } from '../../../input/product.js';
import { renderStoreProductList } from '../../../views/store-products.js';

import type { StoreProductList } from '../../../../sdk/adapty/index.js';

export default class ProductsStoreProductsList extends AdaptyCommand {
    static override summary = 'List the store products of a product';

    static override description = 'Each item is a store product as the dashboard shows it: store, vendor_product_id '
        + '(the ID that `store-products delete` takes) and the fields of its store, such as store_status and the App '
        + 'Store subscription_group_id. An item is a valid `store-products upsert` body as it is, except an old '
        + 'funnelfox-billing store product with price_id null, which the server refuses until the price ID is put in.';

    static override examples = [
        '<%= config.bin %> products store-products list --app UUID --product UUID',
        '<%= config.bin %> products store-products list --app UUID --product UUID --json',
    ];

    static override flags = { ...appIdFlag, ...productFlag };

    async run(): Promise<StoreProductList> {
        const { flags } = await this.parse(ProductsStoreProductsList);
        const list = await this.adapty.products.storeProducts.list(flags.app, flags.product);

        this.render(list, renderStoreProductList(flags.product));

        return list;
    }
}
