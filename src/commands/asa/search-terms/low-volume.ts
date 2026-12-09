import { Command, Flags } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';
import { asaPaginationFlags, parseDate, periodParams } from '../../../lib/asa-flags.js';
import { paginationParams } from '../../../lib/flags.js';
import { printList } from '../../../lib/output.js';

import type { AsaLowVolumeSearchTermDTO } from '../../../lib/asa-schemas.js';
import type { PaginatedResponse } from '../../../lib/flags.js';

const TARGETING_STATUSES = ['keyword', 'negative', 'new'];

const ORDER_BY_FIELDS = [
    'avg_cpt',
    'impressions',
    'local_spend',
    'low_volume_impressions_pct',
    'search_term',
    'tap_install_cpi',
    'tap_install_rate',
    'tap_installs',
    'taps',
    'ttr',
    'weeks',
];

export default class AsaSearchTermsLowVolume extends Command {
    static override description
        = 'List the low volume search terms of one app, the terms Apple hides in the regular search terms report, with '
            + 'their metrics and a mark: already a keyword, blocked by negatives, or new';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa search-terms low-volume --adam-id 1668337467',
        '<%= config.bin %> asa search-terms low-volume --adam-id 1668337467 --targeting-status new --order-by local_spend --page-size 50',
        '<%= config.bin %> asa search-terms low-volume --adam-id 1668337467 --country US --date-from 2026-07-01 --date-to 2026-07-28',
    ];

    static override flags = {
        ...asaPaginationFlags,
        'adam-id': Flags.integer({ description: 'Apple App Store ID (adam_id) of the app, from `asa apps list`', min: 1, required: true }),
        'country': Flags.string({ description: 'ISO country code (e.g. US); repeatable, keep only these countries', multiple: true }),
        'date-from': Flags.string({
            description: 'Start of the period (YYYY-MM-DD, UTC), defaults to 27 days before today; a period spans at most 28 days',
            parse: parseDate,
        }),
        'date-to': Flags.string({ description: 'End of the period (YYYY-MM-DD, UTC), defaults to today', parse: parseDate }),
        'min-impressions': Flags.integer({ description: 'Keep only rows with at least this many impressions', min: 0 }),
        'order': Flags.string({ description: 'Sort direction, defaults to desc', options: ['asc', 'desc'] }),
        'order-by': Flags.string({
            description: 'Field to sort by, defaults to impressions; rows with no value in it go last',
            options: ORDER_BY_FIELDS,
        }),
        'search': Flags.string({ description: 'Case-insensitive substring of the search term' }),
        'targeting-status': Flags.string({
            description:
        'Keep only rows with this mark, repeatable: keyword (a live keyword of the app in that country has the same text), '
        + 'negative (negatives block the term in every live ad group of the app there) or new (neither)',
            multiple: true,
            options: TARGETING_STATUSES,
        }),
    };

    async run(): Promise<PaginatedResponse<AsaLowVolumeSearchTermDTO>> {
        const { flags } = await this.parse(AsaSearchTermsLowVolume);
        const countries = (flags.country ?? []).map(code => code.trim().toUpperCase());

        if (countries.some(code => !/^[A-Z]{2}$/.test(code))) {
            this.error('--country takes two-letter ISO codes, e.g. --country US.', { exit: 2 });
        }

        const client = await createAsaClient(this);

        const result = await client.get<PaginatedResponse<AsaLowVolumeSearchTermDTO>>('/search-terms/low-volume', {
            ...paginationParams(flags),
            ...periodParams(flags),
            adam_id: String(flags['adam-id']),
            country_or_region: countries.length > 0 ? countries : undefined,
            min_impressions: flags['min-impressions'] === undefined ? undefined : String(flags['min-impressions']),
            order: flags.order,
            order_by: flags['order-by'],
            search: flags.search,
            targeting_status: flags['targeting-status'],
        });

        printList(result.data, this.log.bind(this), result.meta.pagination);

        return result;
    }
}
