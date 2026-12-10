import { Args, Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, fetchBudgetAdvisorRecommendation, noteReplay } from '../../../lib/asa-client.js';
import {
    advisorCampaignLabel,
    BUDGET_ADVISOR_DISMISS_REASONS,
    BUDGET_ADVISOR_LIVE_STATUSES,
    idempotencyFlags,
} from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { isValidUuid } from '../../../lib/flags.js';

import type { AsaBudgetAdvisorRecommendationDTO } from '../../../lib/asa-schemas.js';

const COMMENT_MAX = 500;

export default class AsaBudgetAdvisorDismiss extends Command {
    static override args = {
        recommendation_id: Args.string({ description: 'Recommendation ID (UUID from asa budget-advisor list)', required: true }),
    };

    static override description
        = 'Dismiss a budget advisor recommendation with a reason: it changes no budget, and the same advice is not shown again for 14 days';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason no_budget',
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason other --comment "Seasonal app, raising in March"',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        comment: Flags.string({ description: `Free text kept with the dismissal (up to ${COMMENT_MAX} characters)` }),
        reason: Flags.string({
            description: 'Why: disagree (the advice is wrong), no_budget (no money for it), handled_elsewhere (done another way), other',
            options: BUDGET_ADVISOR_DISMISS_REASONS,
            required: true,
        }),
    };

    async run(): Promise<AsaBudgetAdvisorRecommendationDTO> {
        const { args, flags } = await this.parse(AsaBudgetAdvisorDismiss);
        const id = args.recommendation_id;

        if (!isValidUuid(id)) {
            this.error('Invalid recommendation ID format. Run `adapty asa budget-advisor list` to find it.', { exit: 2 });
        }

        if (flags.comment !== undefined && flags.comment.length > COMMENT_MAX) {
            this.error(`The comment is ${flags.comment.length} characters long; at most ${COMMENT_MAX} are kept.`, { exit: 2 });
        }

        const client = await createAsaClient(this);
        const { recommendation } = await fetchBudgetAdvisorRecommendation(client, id);

        if (!BUDGET_ADVISOR_LIVE_STATUSES.includes(recommendation.status)) {
            this.error(`The recommendation is already ${recommendation.status}: there is nothing to dismiss.`, { exit: 1 });
        }

        const body = {
            reason: flags.reason,
            refreshed_at: recommendation.refreshed_at,
            ...(flags.comment === undefined ? {} : { comment: flags.comment }),
        };

        const campaign = advisorCampaignLabel(recommendation.card, recommendation.campaign_external_id);
        const halfDone = recommendation.status === 'partial' ? '; the cut already made stays, nothing is reverted' : '';

        await confirmMutation(
            this,
            {
                body,
                method: 'POST',
                path: `/budget-advisor/recommendations/${id}/dismiss/`,
                summary: `Dismiss the budget advisor ${recommendation.kind} for ${campaign} (${flags.reason}): no budget changes, and the same advice is not shown again for 14 days${halfDone}`,
            },
            flags.yes,
        );

        const { replayed, result } = await asaWrite<AsaBudgetAdvisorRecommendationDTO>(
            client,
            'post',
            `/budget-advisor/recommendations/${id}/dismiss`,
            { body, idempotencyKey: flags['idempotency-key'] },
        );

        noteReplay(replayed, this.log.bind(this));

        if (!replayed) {
            this.log(`Dismissed (${flags.reason}). The same advice is not shown again for 14 days.`);
        }

        if (recommendation.kind === 'add' || recommendation.kind === 'move') {
            this.log(`What the campaigns did without it, on day 3 and day 7: adapty asa budget-advisor get ${id}`);
        }

        return result;
    }
}
