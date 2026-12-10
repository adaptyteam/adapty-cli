import { Flags } from '@oclif/core';

import { unsavedStores, validateUpdateProduct } from '../../../sdk/adapty/products/index.js';
import { assertValid } from '../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { CliError, exitCode } from '../../errors.js';
import { appIdFlag } from '../../input/app.js';
import { amountFlag, productIdArg, storeBindingFlags, storeIdInput } from '../../input/product.js';
import { renderRecord } from '../../views/record.js';

import type { Product, UpdateProductInput } from '../../../sdk/adapty/index.js';

/** "The title was saved.", "The title and the store IDs were saved." */
const savedSentence = (input: UpdateProductInput, storeIdsGiven: boolean): string => {
    const saved = [
        ...(input.title === undefined ? [] : ['title']),
        ...(input.accessLevelId === undefined ? [] : ['access level']),
        ...(storeIdsGiven ? ['store IDs'] : []),
    ];

    if (saved.length === 0) {
        return 'Nothing else was asked for.';
    }

    const plural = saved.length > 1 || storeIdsGiven;
    const list = saved.length === 1 ? saved[0] : `${saved.slice(0, -1).join(', ')} and ${saved.at(-1)}`;

    return `The ${list} ${plural ? 'were' : 'was'} saved.`;
};

export default class ProductsUpdate extends AdaptyCommand {
    static override summary = 'Update a product (title, access level, USD price, store IDs)';

    static override description
        = 'Reads the product and writes it back whole: what you leave out keeps its stored value. The USD price can be '
            + 'set once, while the product has none; a set price stays, and --price-usd then exits 4 after saving the other fields. '
            + 'A store flag adds the binding of its store or replaces the whole stored one (an Android product ID with no base plan '
            + 'ID means no base plan); no flag removes a binding. The answer shows the new store IDs; `products get` can show the '
            + 'old ones for a few seconds.';

    static override examples = [
        '<%= config.bin %> products update --app UUID 550e8400-... --title "Monthly" --access-level-id UUID',
        '<%= config.bin %> products update --app UUID 550e8400-... --price-usd 9.99',
        '<%= config.bin %> products update --app UUID 550e8400-... --android-product-id premium --android-base-plan-id monthly',
    ];

    static override args = { ...productIdArg };

    static override flags = {
        ...appIdFlag,
        'access-level-id': Flags.string({ description: 'Access level ID (UUID)' }),
        'price-usd': amountFlag({ description: 'USD price, set once: a push to the stores needs it' }),
        'title': Flags.string({ description: 'Product title' }),
        ...storeBindingFlags,
    };

    async run(): Promise<Product> {
        const { args, flags } = await this.parse(ProductsUpdate);

        const input: UpdateProductInput = {
            ...storeIdInput(flags),
            accessLevelId: flags['access-level-id'],
            priceUsd: flags['price-usd'],
            title: flags.title,
        };

        assertValid(validateUpdateProduct(input));

        const product = await this.adapty.products.update(flags.app, args.product_id, input);

        const priceKept = input.priceUsd !== undefined && product.price_usd !== input.priceUsd;
        const unsaved = unsavedStores(input, product);

        // A server that does not take store fields ignores them and answers 200 all the same
        if (unsaved.length > 0) {
            throw new CliError(
                `The server did not save the store IDs of: ${unsaved.join(', ')}. `
                + 'Its Developer API may not take store IDs in a product update yet.'
                + (priceKept ? ' --price-usd was not applied either.' : ''),
                exitCode.api,
                'store_ids_not_applied',
                { json: { saved: true } },
            );
        }

        // The server keeps a set price and answers 200 all the same
        if (priceKept) {
            const kept = product.price_usd === null
                ? 'The server did not set the USD price'
                : `The product already has a USD price of ${product.price_usd}`;

            const storeIdsGiven = Object.values(storeIdInput(flags)).some(value => value !== undefined);
            const saved = input.title !== undefined || input.accessLevelId !== undefined || storeIdsGiven;

            throw new CliError(
                `${kept}: --price-usd was not applied. ${savedSentence(input, storeIdsGiven)}`,
                exitCode.api,
                'price_usd_not_applied',
                { json: { saved } },
            );
        }

        this.log('Product updated!');
        this.render(product, renderRecord);

        return product;
    }
}
