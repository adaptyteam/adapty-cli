import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../../base/adapty/index.js';
import { exitCode } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { readBodyFile } from '../../../input/json.js';
import { amountFlag, productFlag } from '../../../input/product.js';
import { renderOfferPushErrors, renderPricePoints } from '../../../views/product-offers.js';

import type { PricePoints, PricePointsRequest } from '../../../../sdk/adapty/index.js';

/** `error_code` is the code of the first region error (exit 4); the answer is printed whole either way. */
export type PricePointsResult = PricePoints & { error_code?: string };

const BODY_FLAGS = ['region', 'price', 'min-price', 'max-price', 'relative-price', 'billing-plan'];

type BodyFlags = {
    'billing-plan'?: string | undefined;
    'max-price'?: number | undefined;
    'min-price'?: number | undefined;
    'price'?: number | undefined;
    'region'?: string[] | undefined;
    'relative-price'?: number | undefined;
};

/** The flags in the server's body shape, one row per region; every rule on the body is the server's. */
const bodyOf = (flags: BodyFlags): PricePointsRequest => {
    const rows = (flags.region ?? []).map(region_code => ({
        region_code,
        ...(flags.price === undefined ? {} : { app_store_price: flags.price }),
        ...(flags['min-price'] === undefined ? {} : { min_price: flags['min-price'] }),
        ...(flags['max-price'] === undefined ? {} : { max_price: flags['max-price'] }),
    }));

    return {
        ...(rows.length > 0 ? { rows } : {}),
        ...(flags['relative-price'] === undefined ? {} : { relative_price: flags['relative-price'] }),
        ...(flags['billing-plan'] === undefined ? {} : { billing_plan_type: flags['billing-plan'] }),
    };
};

export default class ProductOffersPricePoints extends AdaptyCommand {
    static override summary = 'Read the App Store price points of a subscription for the prices of an offer push';

    static override description = [
        'An App Store offer push takes only an exact price point of each territory. This read gives, for each region, the '
        + 'highest price point at or below a target price, or every price point from --min-price to --max-price, and writes '
        + 'nothing. Its rows are push rows (region_code, app_store_currency, app_store_price): put them into the rows of the '
        + '`product-offers push` file as they are and preview the push once.',
        '--relative-price 0.5 takes half of the current subscription price of each territory as its target; with no '
        + '--region it prices every territory where the subscription has a price. --price is the target of each --region, in '
        + 'its App Store currency. --billing-plan monthly reads the prices of Apple\'s monthly plan with a 12-month '
        + 'commitment, which --relative-price then takes. --file is the request body instead of the flags, sent as given: '
        + 'rows (region_code, optional app_store_currency, and app_store_price or min_price and max_price), relative_price, '
        + 'billing_plan_type. A body the server does not take is its request validation error, exit 4.',
        'A region the push would refuse gets the push error code and no row: invalid_region_code, duplicate_region, '
        + 'billing_plan_not_available, subscription_has_no_price_in_region, currency_mismatch, and '
        + 'no_price_point_at_or_below (the target is below the lowest price point; the region still shows the lowest one as '
        + 'its next price), price_range_too_wide (the range has more than 100 price points: narrow it). A range with no price '
        + 'point in it gives the region empty prices. A request takes at most 200 regions. The answer is printed whole, then a region error exits 4 with the first code. The read does not '
        + 'check the offer price against the subscription price for the periods the offer pays for: the push preview does. '
        + 'A read stopped by a time limit is a 424 app_store_read_error: run the same command again.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> product-offers price-points --app 550e8400-... --product 660e8400-... --relative-price 0.5 --json',
        '<%= config.bin %> product-offers price-points --app 550e8400-... --product 660e8400-... --region DE --region FR --price 4.99',
        '<%= config.bin %> product-offers price-points --app 550e8400-... --product 660e8400-... --region JP --min-price 500 --max-price 900',
    ];

    static override flags = {
        ...appIdFlag,
        ...productFlag,
        'billing-plan': Flags.option({ description: 'Billing plan whose subscription prices to read', options: ['monthly'] as const })(),
        'file': Flags.string({
            description: 'Path to the JSON request body, or - for stdin',
            exclusive: BODY_FLAGS,
        }),
        'max-price': amountFlag({ dependsOn: ['region', 'min-price'], description: 'Highest price of the range' }),
        'min-price': amountFlag({ dependsOn: ['region', 'max-price'], description: 'Lowest price of the range' }),
        'price': amountFlag({ dependsOn: ['region'], description: 'Target price of each region, in its App Store currency' }),
        'region': Flags.string({ description: 'Region code, e.g. DE; repeat for more regions', multiple: true }),
        'relative-price': amountFlag({ description: 'Target as a share of the subscription price, e.g. 0.5 for half price' }),
    };

    async run(): Promise<PricePointsResult> {
        const { flags } = await this.parse(ProductOffersPricePoints);
        const body = flags.file === undefined ? bodyOf(flags) : await readBodyFile(flags.file);

        const answer = await this.adapty.productOffers.pricePoints(flags.app, flags.product, body);

        this.log(renderPricePoints(answer));

        const [firstError] = answer.errors;

        if (firstError === undefined) {
            return answer;
        }

        // The answer is the result, also under --json; the exit code says that some regions have no price point.
        process.stderr.write(`${renderOfferPushErrors(answer.errors)}\n`);

        process.exitCode = exitCode.api;

        return { ...answer, error_code: firstError.error_code };
    }
}
