import { Args } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { productFlag } from '../../../input/product.js';
import { uuidParser } from '../../../input/uuid.js';
import { renderDeletion } from '../../../views/removal.js';
import { deleteEffect } from '../../../views/store-products.js';

import type { Deletion } from '../../../../sdk/adapty/index.js';

export default class ProductsStoreProductsDelete extends AdaptyCommand {
    static override summary = 'Remove a store product from a product';

    static override description = [
        'Takes the vendor_product_id that `store-products list` shows (the id of vendor_products.<store> in '
        + '`products get`). Only the link in Adapty goes: the product in the store stays, and the other store products '
        + 'stay. An ID that the product does not have fails with 404 vendor_product_does_not_exist.',
        'It asks first (exit 6 when nobody can answer, and nothing is sent).',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> products store-products delete --app UUID --product UUID STORE_PRODUCT_ID',
        '<%= config.bin %> products store-products delete --app UUID --product UUID STORE_PRODUCT_ID --yes',
    ];

    static override args = {
        store_product_id: Args.string({
            description: 'Store product ID (UUID): vendor_product_id of `store-products list`',
            parse: uuidParser('Invalid store product ID format.'),
            required: true,
        }),
    };

    static override flags = { ...appIdFlag, ...productFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(ProductsStoreProductsDelete);

        await confirmAction({
            effect: deleteEffect(flags.product, args.store_product_id),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const { app, product } = flags;
        const deletion = await this.adapty.products.storeProducts.delete(app, product, args.store_product_id);

        this.render(deletion, renderDeletion('Removed store product'));

        return deletion;
    }
}
