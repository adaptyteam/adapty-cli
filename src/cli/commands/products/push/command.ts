import { Flags } from '@oclif/core';

import { pushStores } from '../../../../sdk/adapty/index.js';
import { validatePushProduct } from '../../../../sdk/adapty/products/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { productIdArg } from '../../../input/product.js';

import { readImageDataUri } from './lib/image.js';

import type { Product, PushProductInput, PushStore } from '../../../../sdk/adapty/index.js';

const familySharingNote = (store: PushStore, familySharable: boolean | undefined): string => {
    if (store !== 'app_store') {
        return '';
    }

    return familySharable === true
        ? ' Family Sharing: on. Apple does not let you turn it off later.'
        : ' Family Sharing: off.';
};

/** The question: what the push creates in the store, and for FunnelFox Billing where and what it replaces. */
const pushEffect = (productId: string, input: PushProductInput): string => {
    if (input.store === 'funnelfox-billing') {
        return `Pushes product ${productId} to funnelfox-billing: creates the price "${input.priceId ?? ''}" of the FunnelFox `
            + `Billing product "${input.storeProductId}" at the USD price of the product, in the production organization, then `
            + 'in the sandbox one (a product the organization lacks is created in both), and links it to the product in place '
            + 'of its funnelfox-billing store product.';
    }

    return `Pushes product ${productId} to ${input.store} as "${input.storeProductId}": `
        + `it creates the product in the real store account.${familySharingNote(input.store, input.familySharable)}`;
};

export default class ProductsPush extends AdaptyCommand {
    static override args = { ...productIdArg };

    static override description = [
        'Push an existing product to App Store Connect, Google Play or FunnelFox Billing: it creates the store product in '
        + 'the real store account. The product needs a USD price (`--price-usd` of `products create` or `products update`) '
        + 'and the store credentials of the app. The push is synchronous. App Store errors after Apple has created the '
        + 'product are not reported: read `products get` and look at store_status. On the App Store, Family Sharing stays '
        + 'off unless `--family-sharable` is given; Apple does not let you turn it off later. It asks first. '
        + 'The store product ID must be new to the app in this store (on Google Play: with this base plan). '
        + 'The push is sent once. After a network error or a 5xx, read `products get`: the store product ID in '
        + 'vendor_products.<store> means the push went through; push again only when it is missing.',
        'FunnelFox Billing (the app connected in the dashboard, App settings → FunnelFox Billing; see `stores status`): '
        + '--store-product-id is the FunnelFox Billing product, an existing one (`product-groups list --store '
        + 'funnelfox-billing`) or a new one, and --price-id, required, is the ID of the new price. The push creates the price '
        + 'at the USD price of the product, renewed by its period (weekly to annual) or paid once (lifetime), in the '
        + 'production organization and then in the sandbox one; a product the organization lacks is created in both, '
        + 'described by the title of the product. Then it links the product to it (store_status approved), in place of its '
        + 'funnelfox-billing store product. When the sandbox step fails, nothing is linked and the price stays in '
        + 'production: link it with `products store-products upsert`, which copies it into the sandbox organization. A '
        + 'price ID that either organization has is refused (funnelfox_billing_price_id_taken), and so is a price that '
        + 'another app of the organization links. To link a price that exists, use `stores catalog` and `products '
        + 'store-products upsert` instead.',
        'A flag of another store is refused before anything is sent (exit 2): --price-id with the App Store or Google Play, '
        + 'the App Store and Google Play flags with FunnelFox Billing.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> products push 660e8400-... --app 550e8400-... --store app_store --store-product-id premium_monthly --group-id 1234 --screenshot review.png',
        '<%= config.bin %> products push 660e8400-... --app 550e8400-... --store app_store --store-product-id premium_lifetime --screenshot review.png --family-sharable',
        '<%= config.bin %> products push 660e8400-... --app 550e8400-... --store play_store --store-product-id premium --android-base-plan-id monthly --yes',
        '<%= config.bin %> products push 660e8400-... --app 550e8400-... --store funnelfox-billing --store-product-id premium --price-id premium_monthly',
    ];

    static override flags = {
        ...appIdFlag,
        ...yesFlag,
        'android-base-plan-id': Flags.string({ description: 'Google Play base plan ID (subscriptions only)', helpGroup: 'GOOGLE PLAY' }),
        'family-sharable': Flags.boolean({
            description: 'Turn on Family Sharing for the App Store product (off when not given). Apple does not let you turn it off later. Not for consumables',
            helpGroup: 'APP STORE',
        }),
        'group-id': Flags.string({ description: 'Subscription group ID, see `product-groups list` (subscriptions only)', helpGroup: 'APP STORE' }),
        'price-id': Flags.string({
            description: 'ID of the new price, required for FunnelFox Billing: letters, digits, - and _, at most 256',
            helpGroup: 'FUNNELFOX BILLING',
        }),
        'screenshot': Flags.string({ description: 'Review screenshot, required for the App Store push: a PNG or JPEG file of an App Store device size', helpGroup: 'APP STORE' }),
        'store': Flags.option({ description: 'Store to push to', options: pushStores, required: true })(),
        'store-product-id': Flags.string({
            description: 'Product ID in the store (FunnelFox Billing: the product, an existing one or a new one)',
            required: true,
        }),
    };

    async run(): Promise<Product> {
        const { args, flags } = await this.parse(ProductsPush);

        const flagInput: PushProductInput = {
            familySharable: flags['family-sharable'] ? true : undefined,
            groupId: flags['group-id'],
            androidBasePlanId: flags['android-base-plan-id'],
            priceId: flags['price-id'],
            screenshot: flags.screenshot,
            store: flags.store,
            storeProductId: flags['store-product-id'],
        };

        // Checked with the path in place of the image, so a screenshot for Google Play is refused unread
        assertValid(validatePushProduct(flagInput));

        const input: PushProductInput = {
            ...flagInput,
            screenshot: flags.screenshot === undefined ? undefined : await readImageDataUri(flags.screenshot, 'screenshot'),
        };

        await confirmAction({
            effect: pushEffect(args.product_id, flagInput),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const product = await this.adapty.products.push(flags.app, args.product_id, input);

        this.log(`Pushed to ${flags.store}. Store status: ${product.vendor_products[flags.store]?.store_status ?? 'unknown'}`);

        return product;
    }
}
