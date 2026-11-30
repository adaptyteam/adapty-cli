import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient } from '../../../lib/asa-client.js';
import { asaPaginationFlags } from '../../../lib/asa-flags.js';
import { paginationParams } from '../../../lib/flags.js';
import { printList, printResponse } from '../../../lib/output.js';

import type {
    AsaAppRefDTO,
    AsaKeywordCategory,
    AsaKeywordSuggestionDTO,
    AsaKeywordSuggestionsDTO,
    AsaPreparationProgress,
} from '../../../lib/asa-schemas.js';

const TYPES = ['brand', 'generic', 'competitor'] as const;

type RecommendationType = (typeof TYPES)[number];

const KEYWORDS_PATH = '/keyword-suggestions/keywords';
const COMPETITOR_KEYWORDS_PATH = '/keyword-suggestions/competitors/keywords';

const CATEGORIES: Record<Exclude<RecommendationType, 'competitor'>, AsaKeywordCategory> = {
    brand: 'my_brand',
    generic: 'generic',
};

export default class AsaKeywordsRecommend extends Command {
    static override description
        = 'Keyword suggestions for one of your apps in one country, scored by relevance: its brand terms, generic terms '
            + 'and the brand terms of its competitors (the ones selected in the dashboard, or picked automatically)';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa keywords recommend --adam-id 1668337467 --country US',
        '<%= config.bin %> asa keywords recommend --adam-id 1668337467 --country US --type generic --page-size 300',
        '<%= config.bin %> asa keywords recommend --adam-id 1668337467 --country GB --type competitor',
    ];

    static override flags = {
        'adam-id': Flags.integer({
            description: 'Apple App Store ID (adam_id) of your app, from `asa apps list`',
            required: true,
        }),
        'country': Flags.string({ description: 'ISO country code (e.g. US), one per call', required: true }),
        'type': Flags.string({
            description: 'Only brand terms, only generic terms, or competitor brand terms; default every row of the app',
            options: [...TYPES],
        }),
        ...asaPaginationFlags,
    };

    async run(): Promise<AsaKeywordSuggestionsDTO> {
        const { flags } = await this.parse(AsaKeywordsRecommend);

        const country = flags.country.trim().toUpperCase();

        if (!/^[A-Z]{2}$/.test(country)) {
            this.error('--country takes one two-letter ISO code, e.g. --country US.', { exit: 2 });
        }

        const type = flags.type as RecommendationType | undefined;
        const filters: Record<string, unknown> = { adam_id: flags['adam-id'], country };

        if (type === 'brand' || type === 'generic') {
            filters.categories = [CATEGORIES[type]];
        }

        const client = await createAsaClient(this);

        const { result } = await asaWrite<AsaKeywordSuggestionsDTO>(
            client,
            'post',
            type === 'competitor' ? COMPETITOR_KEYWORDS_PATH : KEYWORDS_PATH,
            { body: { filters }, params: paginationParams(flags) },
        );

        this.printSuggestions(result);

        return result;
    }

    private printSuggestions(result: AsaKeywordSuggestionsDTO): void {
        printResponse({ preparation: result.preparation.status }, this.log.bind(this));

        const hint = this.preparationHint(result.preparation.status);

        if (hint !== undefined) {
            this.log(hint);
        }

        printResponse({ ...result.summary }, this.log.bind(this));

        if (result.competitors !== undefined) {
            this.log('');

            if (result.competitors.length === 0) {
                this.log('No competitors found for this app yet.');
            } else {
                this.log('Competitors:');

                printList(
                    result.competitors.map(competitor => ({
                        adam_id: competitor.adam_id,
                        name: competitor.name,
                        status: competitor.status,
                    })),
                    this.log.bind(this),
                );
            }
        }

        this.log('');

        if (result.keywords.length === 0) {
            this.log('No keywords on this page.');

            return;
        }

        printList(
            result.keywords.map(keyword => this.keywordRow(keyword)),
            this.log.bind(this),
            result.meta?.pagination,
        );
    }

    private keywordRow(keyword: AsaKeywordSuggestionDTO): Record<string, unknown> {
        return {
            text: keyword.text,
            category: keyword.category,
            relevance: keyword.relevance,
            popularity: keyword.popularity,
            organic_rank: keyword.organic_rank,
            existing_status: keyword.existing_status,
            competitors: keyword.competitors.map(competitor => this.appLabel(competitor)),
        };
    }

    private appLabel(app: AsaAppRefDTO): string {
        return app.name ?? String(app.adam_id);
    }

    private preparationHint(status: AsaPreparationProgress): string | undefined {
        if (status === 'in_progress' || status === 'not_started') {
            return 'Still preparing — rows are incomplete or not scored yet; read again in 30–60 seconds.';
        }

        if (status === 'failed') {
            return 'Part of the preparation failed — a later call retries it, not sooner than 15 minutes.';
        }

        return undefined;
    }
}
