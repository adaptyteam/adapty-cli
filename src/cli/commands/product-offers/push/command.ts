import { Flags } from '@oclif/core';

import { offerPushStores } from '../../../../sdk/adapty/index.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { CliError, exitCode } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { readBodyFile } from '../../../input/json.js';
import { productFlag } from '../../../input/product.js';
import { renderOfferPushErrors, renderOfferPushPreview, renderOfferPushResult } from '../../../views/product-offers.js';

import type { OfferPushInput, OfferPushPreview, OfferPushResult } from '../../../../sdk/adapty/index.js';

/**
 * `reason` says why nothing was pushed; null when the push ran. The push answer is under `offer` and `store_result`;
 * `error_code` is the code of the first store refusal, when the store refused a part of the push (exit 4).
 */
export type PushOfferResult = Partial<OfferPushResult> & {
    error_code?: string;
    preview: OfferPushPreview;
    pushed: boolean;
    reason: null | 'dry_run';
};

const STORE_NAMES: Record<string, string> = { app_store: 'the App Store', play_store: 'Google Play' };

const previewErrors = (preview: OfferPushPreview): CliError =>
    new CliError(
        `Nothing was pushed, the preview has errors:\n${renderOfferPushErrors(preview.errors)}`,
        exitCode.api,
        preview.errors[0]?.error_code,
        { json: { error_code: preview.errors[0]?.error_code, errors: preview.errors } },
    );

const text = (value: unknown): string => (typeof value === 'string' ? value : '?');

const effectOf = (input: OfferPushInput, productId: string, regions: number): string => {
    const store = STORE_NAMES[input.store] ?? input.store;

    const google = input.store === 'play_store'
        ? ' The push activates the Google Play offer at once; Google Play cannot delete an active offer, only deactivate it.'
        : '';

    const id = typeof input.body.store_offer_id === 'string' ? ` "${input.body.store_offer_id}"` : '';

    return `Pushes the ${text(input.body.offer_type)} offer${id} to ${store} for product `
        + `${productId} (${regions} ${regions === 1 ? 'region' : 'regions'}) and writes its Adapty offer. Buyers can get it `
        + `when the store shows it.${google}`;
};

export default class ProductOffersPush extends AdaptyCommand {
    static override summary = 'Create an offer in the App Store or Google Play and its Adapty offer';

    static override description = [
        'Give the request as a JSON file (--file): offer_type (promotional, win_back, or introductory on the App Store), '
        + 'store_offer_id, title, reference_name (App Store), offer_id (an Adapty offer to add this store to), the terms of '
        + 'the store and rows, one store price per region in the row shape of `product-prices set` (region_code, '
        + 'app_store_currency, app_store_price, play_store_currency, play_store_price; no price for a free offer). '
        + 'app_store: offer_mode (free_trial, pay_as_you_go, pay_up_front), duration (one period; for pay_up_front the '
        + 'whole offer; three_days to one_year, e.g. one_month), number_of_periods (above 1 only for pay as you go), '
        + 'billing_plan_type (optional: monthly for Apple\'s monthly plan with a 12-month commitment of a 1-year '
        + 'subscription; left out or null is the plan paid up front; another value is a request validation error, exit 4; '
        + 'set up the monthly plan in App Store Connect first; Apple never sells it in the United States or Singapore; the '
        + 'offer applies only where a paywall or flow puts it on the monthly plan row of the product) and, for win_back '
        + 'only, win_back {paid_subscription_duration_in_months, time_since_last_subscribed_in_months {minimum, maximum; '
        + 'Apple takes a minimum below the maximum and a maximum from 2 to 24}, '
        + 'wait_between_offers_in_months (optional), priority (high, normal), start_date, end_date (optional), YYYY-MM-DD}. '
        + 'play_store: phases (one or two: type free, price or relative_discount; duration as ISO 8601 such as P1M; '
        + 'recurrence_count; relative_discount 0.5 is 50% off; a price phase takes the play_store_price of each row), '
        + 'eligibility (new_customer, upgrade, developer_determined), tags (optional). On Google Play, an offer for new '
        + 'subscribers is offer_type promotional with play_store.eligibility new_customer. '
        + 'A row holds only the price and currency of the pushed store: a row taken from the price preview of '
        + '`product-prices set` loses the other store\'s price and currency first (the preview error '
        + 'terms_of_the_other_store, exit 4). The file holds only the request body, offer_type in it, and goes to the '
        + 'server as given; the app, the product and the store come only from --app, --product and --store, and there is '
        + 'no --type flag. A key the '
        + 'request does not take (app_id, product_id or store among them) is the server\'s request validation error, '
        + 'exit 4. Each App Store promotional offer needs a reference_name not used '
        + 'before, also not by a deleted offer: Apple keeps it reserved and refuses the push. A win-back end_date is the '
        + 'first day on which the offer is no longer available. An introductory offer has no store_offer_id, '
        + 'reference_name or offer_id; a free trial with no rows goes to every territory where the subscription has a '
        + 'price.',
        'It always previews first: the store price and App Store price point of each region, the store offers with this id '
        + 'or reference name, and the errors. A preview with errors pushes nothing and exits 4 with the first error code. '
        + 'Then it asks (--yes; exit 6 when nobody can answer) and pushes, also when the store already has the equal offer, '
        + 'so the store counts show what was created and skipped. A store refusal in the answer exits 4 with the first '
        + 'failure code, after the answer is printed. Each push has a time limit on the server, so deadline_exceeded (not '
        + 'started in time) or store_timeout (no store answer in time) can come from any push: introductory, promotional, '
        + 'win-back or Google Play. It comes as a failure row (an introductory territory, a Google Play activate, or a '
        + 'create that reached its timeout), after which offer null does not mean that the store took nothing, or as a '
        + '424 refusal with nothing written (a read, or a write that cannot start). In both cases run the same command '
        + 'again with the same file, the same store_offer_id and reference_name, never new ones; it skips an equal '
        + 'offer, activates a Google Play draft and creates only what is missing.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> product-offers push --app 550e8400-... --product 660e8400-... --store app_store --file offer.json --dry-run',
        '<%= config.bin %> product-offers push --app 550e8400-... --product 660e8400-... --store app_store --file intro.json --yes',
        '<%= config.bin %> product-offers push --app 550e8400-... --product 660e8400-... --store play_store --file offer.json --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...productFlag,
        ...yesFlag,
        'dry-run': Flags.boolean({ description: 'Print the preview and push nothing' }),
        'file': Flags.string({ description: 'Path to the JSON request body (offer_type in it), or - for stdin', required: true }),
        'store': Flags.option({ description: 'Store to push to', options: offerPushStores, required: true })(),
    };

    async run(): Promise<PushOfferResult> {
        const { flags } = await this.parse(ProductOffersPush);
        const { app: appId, product: productId } = flags;
        const input: OfferPushInput = { body: await readBodyFile(flags.file), store: flags.store };

        const preview = await this.adapty.productOffers.pushPreview(appId, productId, input);

        if (preview.errors.length > 0) {
            throw previewErrors(preview);
        }

        this.log(renderOfferPushPreview(preview));

        if (flags['dry-run']) {
            this.log('Nothing pushed (--dry-run).');

            return { preview, pushed: false, reason: 'dry_run' };
        }

        await confirmAction({
            effect: effectOf(input, productId, preview.rows.length),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const result = await this.adapty.productOffers.push(appId, productId, input);

        this.log(renderOfferPushResult(result));

        if (result.store_result.failed === 0) {
            return { ...result, preview, pushed: true, reason: null };
        }

        // The push ran, so its answer is the result, also under --json; the exit code says the store refused a part.
        const code = result.store_result.failures[0]?.error_code ?? 'offer_push_failed';

        process.stderr.write(`The store refused a part of the push (${code}).\n`);

        process.exitCode = exitCode.api;

        return { ...result, error_code: code, preview, pushed: true, reason: null };
    }
}
