import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient } from '../../../lib/asa-client.js';
import { positiveDecimalFlag } from '../../../lib/asa-flags.js';
import { isValidUuid } from '../../../lib/flags.js';

import type { AsaKeywordAutopilotEligibilityDTO } from '../../../lib/asa-schemas.js';

const COUNTRY_REGEX = /^[a-z]{2}$/i;
const MAX_KEYWORDS = 200;

export default class AsaKeywordAutopilotEligibility extends Command {
    static override description
        = 'Check which Apple Ads keywords can be enrolled into the keyword autopilot, up to 200 per call; reads only and enrolls nothing. An eligible keyword shows its economics source: country (its own Adapty data) or app_average (the app average, reduced by a safety factor; pass the default_cap, or your own number, as --cap at enrollment)';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa keyword-autopilot eligibility --targeting-keyword UUID --targeting-keyword UUID',
        '<%= config.bin %> asa keyword-autopilot eligibility --targeting-keyword UUID --target-cpp 12.50 --country US',
    ];

    static override flags = {
        'country': Flags.string({
            description: 'Two-letter country code, applied to every keyword; needed for a keyword whose campaign has no country; a campaign with several countries is refused (multi_country) whatever you pass',
            parse: input => Promise.resolve(input).then((value) => {
                if (!COUNTRY_REGEX.test(value)) {
                    throw new Error('Country must be a two-letter code, e.g. US.');
                }

                return value.toUpperCase();
            }),
        }),
        'target-cpp': positiveDecimalFlag(
            'Target cost per paying user, applied to every keyword; with it an eligible keyword also gets its default_cap and suggested_start_bid. For a keyword on app_average, default_cap is the recommended value to pass as --cap at enrollment',
        ),
        'targeting-keyword': Flags.string({
            description: `Apple Ads keyword to check (UUID, the internal_id printed by asa keywords list); repeat for 1-${MAX_KEYWORDS} keywords`,
            multiple: true,
            required: true,
        }),
    };

    async run(): Promise<AsaKeywordAutopilotEligibilityDTO> {
        const { flags } = await this.parse(AsaKeywordAutopilotEligibility);
        const ids = flags['targeting-keyword'];

        if (ids.length > MAX_KEYWORDS) {
            this.error(`Pass 1 to ${MAX_KEYWORDS} keywords, got ${ids.length}.`, { exit: 2 });
        }

        if (!ids.every(id => isValidUuid(id))) {
            this.error('Invalid targeting keyword ID format. Run `adapty asa keywords list` to find it.', { exit: 2 });
        }

        const client = await createAsaClient(this);

        const { result } = await asaWrite<AsaKeywordAutopilotEligibilityDTO>(client, 'post', '/keyword-autopilot/keywords/eligibility', {
            body: {
                items: ids.map(id => ({
                    targeting_keyword_internal_id: id,
                    ...(flags['target-cpp'] === undefined ? {} : { target_cpp: flags['target-cpp'] }),
                    ...(flags.country === undefined ? {} : { country: flags.country }),
                })),
            },
        });

        for (const item of result.items) {
            const verdict = item.eligible ? 'eligible' : `not eligible (${item.reason ?? 'no reason'})`;
            const cap = item.default_cap === null ? '' : `; default cap ${item.default_cap}`;
            const bid = typeof item.suggested_start_bid === 'string' ? `; suggested start bid ${item.suggested_start_bid}` : '';

            const source = item.eligible && item.economics_source ? `; economics source ${item.economics_source}` : '';

            const limit = typeof item.company_limit === 'number'
                ? `; company limit ${item.company_limit}, ${item.company_connected ?? 'unknown'} keywords connected`
                : '';

            this.log(`${item.targeting_keyword_internal_id}: ${verdict}${source}${cap}${bid}${limit}`);
        }

        return result;
    }
}
