import { table } from './table.js';

import type { OfferPushError, OfferPushPreview, OfferPushResult, PricePoints } from '../../sdk/adapty/index.js';

const NO_VALUE = '—';

const show = (value: null | number | string | undefined): string =>
    (value === null || value === undefined ? NO_VALUE : String(value));

/** Each region with the store price and App Store price point the push will use, then the store offers that exist. */
export const renderOfferPushPreview = (preview: OfferPushPreview): string => {
    const rows = preview.rows.map(row => [
        row.region_code,
        show(row.territory),
        show(row.currency),
        show(row.price),
        show(row.price_point_id),
        show(row.subscription_price),
    ]);

    const lines = [table([['Region', 'Territory', 'Currency', 'Price', 'Price point', 'Subscription'], ...rows])];

    if (preview.existing_store_offers.length > 0) {
        const offers = preview.existing_store_offers.map(offer => [
            offer.store_offer_id,
            show(offer.region_code),
            show(offer.reference_name),
            show(offer.state),
            offer.same_terms ? 'yes' : 'no',
        ]);

        lines.push('', 'Store offers with this offer id or reference name, or introductory offers in these regions:',
            table([['Offer ID', 'Region', 'Reference name', 'State', 'Same terms'], ...offers]));
    }

    return lines.join('\n');
};

/** One line per problem: the server's code and message, and the region when it names one. */
export const renderOfferPushErrors = (errors: readonly OfferPushError[]): string => errors
    .map(error => `${error.error_code}: ${error.message}${(error.region_code ?? null) === null ? '' : ` (region ${error.region_code})`}`)
    .join('\n');

/** The store counts, each store refusal, and the Adapty offer that the push wrote. */
export const renderOfferPushResult = (result: OfferPushResult): string => {
    const { created, failed, failures, skipped } = result.store_result;

    const refusals = failures.map(failure =>
        `${failure.region_code ?? 'Whole offer'}: ${failure.error_code}: ${failure.message}`);

    const offer = result.offer === null
        ? 'No Adapty offer was written.'
        : `Adapty offer ${result.offer.id} (${result.offer.title}).`;

    return [`Store: ${created} created, ${skipped} skipped, ${failed} failed.`, ...refusals, offer].join('\n');
};

/** Each region with its subscription price, its target and the price points the read found; a range lists them all. */
export const renderPricePoints = (answer: PricePoints): string => {
    const rows = answer.regions.map(region => [
        region.region_code,
        region.territory,
        show(region.currency),
        show(region.subscription_price),
        show(region.target_price),
        show(region.price),
        region.prices.length > 0 ? region.prices.join(', ') : show(region.next_price),
    ]);

    return table([['Region', 'Territory', 'Currency', 'Subscription', 'Target', 'Price', 'Next price / range'], ...rows]);
};
