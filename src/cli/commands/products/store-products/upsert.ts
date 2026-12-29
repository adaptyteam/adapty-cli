import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { readBodyFile } from '../../../input/json.js';
import { productFlag } from '../../../input/product.js';
import {
    DUPLICATE_NOTE,
    FUNNELFOX_BILLING_CHECK,
    renderStoreProduct,
    SAME_ID_NOTE,
    upsertEffect,
} from '../../../views/store-products.js';

import type { StoreProduct } from '../../../../sdk/adapty/index.js';

export default class ProductsStoreProductsUpsert extends AdaptyCommand {
    static override summary = 'Link a store product to a product, or replace the one of its store';

    static override description = [
        'The --file body is one store product as the dashboard takes it, with store: for example {"store":"app_store",'
        + '"app_store_id":"com.example.pro"}, {"store":"play_store","play_store_id":"pro","base_plan_id":"monthly"}, '
        + '{"store":"stripe","product_id":"prod_1","price_id":"price_1"}, '
        + '{"store":"funnelfox-billing","product_id":"<FunnelFox product ID>","price_id":"<FunnelFox price ID>"} '
        + '(price_id is required). An item of `store-products list` is a valid body, except an old funnelfox-billing '
        + 'store product listed with price_id null: the server refuses it (a price ID is required since 25.12), so put '
        + 'the price ID in first. An item of `stores catalog` gives the IDs of a body. It goes to the server as it is, and '
        + 'the answer is the saved store product.',
        'A store with no store product gets it. A store whose store product has other IDs gets the new one in place of '
        + 'the old one, and the plans of the old one leave the product; a paywall or flow that sells the App Store '
        + 'monthly plan of the old one makes the server refuse it with monthly_plan_used_in_paywalls.',
        SAME_ID_NOTE,
        DUPLICATE_NOTE,
        FUNNELFOX_BILLING_CHECK,
        'It asks first (exit 6 when nobody can answer, and nothing is sent).',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> products store-products upsert --app UUID --product UUID --file ios.json',
        '<%= config.bin %> products store-products upsert --app UUID --product UUID --file play.json --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...productFlag,
        file: Flags.string({ description: 'Path to the JSON body: one store product, with store; or - for stdin', required: true }),
        ...yesFlag,
    };

    async run(): Promise<StoreProduct> {
        const { flags } = await this.parse(ProductsStoreProductsUpsert);
        const body = await readBodyFile(flags.file);

        await confirmAction({
            effect: upsertEffect(flags.product, body.store),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const storeProduct = await this.adapty.products.storeProducts.upsert(flags.app, flags.product, body);

        this.render(storeProduct, renderStoreProduct);

        return storeProduct;
    }
}
