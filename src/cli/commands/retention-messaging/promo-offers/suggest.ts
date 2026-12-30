import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { productIdArg, suggestFlags } from '../../../input/retention-messaging.js';
import { renderItems } from '../../../views/retention-messaging.js';

import type { PromoOfferSuggestions } from '../../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingPromoOffersSuggest extends AdaptyCommand {
    static override summary = 'Suggest App Store promotional offers for a promo retention message of a product';

    static override description = [
        'The list has the offers of the product and of the other products in its subscription group, and names the product of '
        + 'each offer. --search matches the offer title and the product title.',
        'In the message, give the product the association {type: promo_offer, store_id, product_store_id} with the store_id '
        + 'and the product_store_id of the offer.',
    ].join('\n\n');

    static override examples = ['<%= config.bin %> retention-messaging promo-offers suggest PRODUCT_ID --app UUID'];

    static override args = { ...productIdArg };

    static override flags = { ...appIdFlag, ...suggestFlags };

    async run(): Promise<PromoOfferSuggestions> {
        const { args, flags } = await this.parse(RetentionMessagingPromoOffersSuggest);

        const answer = await this.adapty.retentionMessaging.suggest.promoOffers(flags.app, args.product_id, {
            limit: flags.limit,
            search: flags.search,
        });

        this.render(answer, renderItems);

        return answer;
    }
}
