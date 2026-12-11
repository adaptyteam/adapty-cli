import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { productIdArg } from '../../input/product.js';
import { CACHE_NOTE, renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class ProductsDelete extends AdaptyCommand {
    static override args = { ...productIdArg };

    static override description = 'Delete a product in Adapty; '
        + 'the product in App Store or Google Play stays. There is no restore. A product that a paywall, a flow '
        + '(archived too) or a virtual currency uses is refused; the error names them. It asks first';

    static override examples = [
        '<%= config.bin %> products delete --app UUID PRODUCT_ID',
        '<%= config.bin %> products delete --app UUID PRODUCT_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(ProductsDelete);

        await confirmAction({
            effect: `Delete product ${args.product_id} in Adapty. The product in App Store or Google Play stays: remove it in the store. `
                + `${CACHE_NOTE} A deleted product cannot be restored.`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const deletion = await this.adapty.products.delete(flags.app, args.product_id);

        this.render(deletion, renderDeletion('Deleted product'));

        return deletion;
    }
}
