import { randomUUID } from 'node:crypto';

import { Flags } from '@oclif/core';

import { advisorVariants, isLiveStatus, planApply, validateApplyInput } from '../../../../sdk/asa/index.js';
import { ApiError } from '../../../../sdk/core/errors.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import {
    AsaCommand,
    cardVersion,
    confirmAsaWrite,
    idempotencyKeyFlag,
    recommendationIdArg,
    refreshedAtFlag,
} from '../../../base/asa/index.js';
import { CliError, exitCode } from '../../../errors.js';
import { yesFlag } from '../../../input/confirm.js';
import { canonicalUuidParser } from '../../../input/uuid.js';
import { applyCommand } from '../../../views/asa/budget-advisor/commands.js';
import {
    applyReport,
    applySummary,
    applyWarnings,
    describeApplyRefusal,
    UNFINISHED_CHANGED,
    withChangedNote,
    withServerFailureNote,
} from '../../../views/asa/budget-advisor/writes.js';

import type {
    AdvisorApplyPreview,
    AdvisorApplyResult,
    AdvisorDetail,
    ApplyInput,
    ApplyPlan,
    ApplyRefusal,
} from '../../../../sdk/asa/index.js';
import type { ApplyAsked } from '../../../views/asa/budget-advisor/writes.js';

/** What a program reading --json needs to act on a refusal: the version the card has now, the apply to finish. */
const refusalData = (refusal: ApplyRefusal): Record<string, unknown> | undefined => {
    if ('current' in refusal) {
        return { refreshed_at: refusal.current };
    }

    return 'unfinished' in refusal ? { unfinished_action_id: refusal.unfinished.action.action_id } : undefined;
};

/**
 * A refusal found on the card: the server's code and exit 4, as if the server had answered it, also for a card that
 * is not in the state confirmed. A missing variant is input, exit 2.
 */
const refusalError = (detail: AdvisorDetail, refusal: ApplyRefusal, asked: ApplyAsked): CliError => {
    const message = describeApplyRefusal(detail, refusal, asked);

    if (refusal.code === 'variant_required') {
        return new CliError(message, exitCode.usage);
    }

    const data = refusalData(refusal);

    return new CliError(message, exitCode.api, refusal.code, { json: data === undefined ? undefined : { data } });
};

export default class AsaBudgetAdvisorApply extends AsaCommand {
    static override args = { ...recommendationIdArg };

    static override description = [
        'Apply a budget advisor recommendation (add or move): the new daily budget is written to Apple Ads at once. By '
        + 'default the recommended variant; --variant picks another offered one, --daily-budget sets your own amount (for '
        + 'a move, the new budget of the campaign that gives); --insurance or --season-return also creates the advisor '
        + 'rules for a raise.',
        'The command reads the recommendation and asks the service what the apply would set (the budgets of both '
        + 'campaigns of a move, the rules and their names), prints that and the request body, and asks. --yes confirms '
        + 'only a command that names the whole change, as the preview prints it: --refreshed-at (the version of the card '
        + 'the person saw), the amount (--variant or --daily-budget), and --resume when it finishes an unfinished apply. A '
        + 'recommendation issued again since, an unfinished apply that the command does not name, or a named one that is '
        + 'no longer unfinished stops the command before anything is sent and shows what it would do now. Closed, '
        + 'advice-only, cross-currency and managed recommendations stop it too (exit 4, the server\'s code).',
        'Each apply is sent with an idempotency key, printed to stderr with the command that repeats it. After a lost '
        + 'answer (exit 5) repeat that command within ten minutes: the server answers it from the first call. If the card '
        + 'changed since (the lost call left an apply unfinished), the command stops and prints the one that goes on, '
        + 'with the same key and body. A half-done move (207) is finished by the --resume command its warning prints.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> asa budget-advisor apply UUID',
        '<%= config.bin %> asa budget-advisor apply UUID --variant step_40 --insurance',
        '<%= config.bin %> asa budget-advisor apply UUID --variant step_20 --refreshed-at 2026-12-09T09:31:12.345678Z --yes',
        '<%= config.bin %> asa budget-advisor apply UUID --daily-budget 135.50',
        '<%= config.bin %> asa budget-advisor apply UUID --variant step_20 --refreshed-at 2026-12-09T09:31:12.345678Z --resume ACTION_UUID --yes',
    ];

    static override flags = {
        ...yesFlag,
        ...idempotencyKeyFlag,
        ...refreshedAtFlag,
        'daily-budget': Flags.string({
            description: 'Your own new daily budget in the campaign currency, at most two decimals (for a move, the new '
                + 'budget of the campaign that gives): a raise stays above the current budget and at most doubles it; a '
                + 'campaign that gives keeps at least half',
            exclusive: ['variant'],
        }),
        'insurance': Flags.boolean({
            description: 'With a raise only: also create the insurance rules: on day 7 the budget goes back when the '
                + 'campaign pays back poorly, and a ladder raises it while it keeps hitting the budget (none after a raise '
                + 'of +40% or more)',
            exclusive: ['season-return'],
        }),
        'resume': Flags.string({
            description: 'Finish this unfinished apply (its action_id, as the preview prints it) at its own budget. The '
                + 'server finishes it with the rule set that apply asked for, as the preview shows it',
            parse: canonicalUuidParser('Invalid action ID format. Run `adapty asa budget-advisor get` to see the unfinished apply.'),
        }),
        'season-return': Flags.boolean({
            description: 'With a raise issued in a season window only: also create a rule that sets the budget back on '
                + 'the last day of that window',
            exclusive: ['insurance'],
        }),
        'variant': Flags.option({
            description: 'An offered variant: step_20 or step_40 for a raise, move for a move; default the recommended one',
            exclusive: ['daily-budget'],
            options: advisorVariants,
        })(),
    };

    async run(): Promise<AdvisorApplyResult> {
        const { args, flags } = await this.parse(AsaBudgetAdvisorApply);
        const id = args.recommendation_id;
        const rules = { insurance: flags.insurance, seasonReturn: flags['season-return'] };
        const ownKey = flags['idempotency-key'];
        const refreshedAt = cardVersion(flags['refreshed-at']);

        // --yes confirms only a command that names the version and the amount, or the unfinished apply that fixes it:
        // --yes alone would take what the card says when it is read. Anything less is refused below with the preview
        const amountNamed = [flags['daily-budget'], flags.variant, flags.resume].some(value => value !== undefined);
        const pinned = refreshedAt !== undefined && amountNamed;

        const input: ApplyInput = {
            ...rules,
            confirmed: flags.yes && pinned,
            dailyBudget: flags['daily-budget'],
            refreshedAt,
            repeat: ownKey !== undefined,
            resume: flags.resume,
            variant: flags.variant,
        };

        assertValid(validateApplyInput(input));

        const detail = await this.asa.budgetAdvisor.get(id);
        const decision = planApply(detail, input);

        if ('refusal' in decision) {
            throw refusalError(detail, decision.refusal, { ...input, key: ownKey });
        }

        const { plan } = decision;
        const version = plan.body.refreshed_at;
        const key = ownKey ?? randomUUID();
        // The apply the body names, not the one the card shows: a repeat on a closed card still sends the first call's,
        // and the command it prints must send the same body again under the key
        const named = { ...rules, resume: plan.body.expected_unfinished_action_id ?? undefined, yes: true };

        // --yes on a command that names the whole change confirms what an earlier preview showed: no question, no
        // preview
        if (!(flags.yes && pinned)) {
            const shown = await this.preview(id, detail, plan, input);

            await confirmAsaWrite({
                interactive: this.interactive,
                pinned,
                preview: {
                    body: plan.body,
                    // The caller's own key stays: the confirmed call must be the one a later repeat names
                    confirmCommand: applyCommand(id, plan.amount, version, { ...named, key: ownKey }),
                    method: 'POST',
                    path: `/budget-advisor/recommendations/${id}/apply/`,
                    summary: applySummary(detail.recommendation, plan, shown),
                },
                signal: this.signal,
                yes: flags.yes,
            });
        }

        if (!flags.yes) {
            await this.recheck(id, input, plan, ownKey);
        }

        // Not logToStderr, which oclif silences under --json: a caller that loses the answer needs this command
        process.stderr.write(`Sending with the idempotency key ${key}. If no answer comes back at all, repeat within ten minutes:\n  `
            + `${applyCommand(id, plan.amount, version, { ...named, key })}\n`);

        const { answer, replayed } = await this.asa.budgetAdvisor.apply(id, plan.body, key).catch((error: unknown) => {
            // 400 is Apple's refusal of the first write (or a campaign without a budget yet): nothing was changed
            if (error instanceof ApiError && error.status === 400) {
                throw new ApiError({
                    code: error.code,
                    details: error.details,
                    message: `Refused: ${error.message}. Nothing was changed and the recommendation stays open.`,
                    retryAfterMs: error.retryAfterMs,
                    status: error.status,
                });
            }

            if (error instanceof ApiError && error.code === UNFINISHED_CHANGED) {
                throw withChangedNote(error, id);
            }

            throw error instanceof ApiError && error.status >= 500 ? withServerFailureNote(error, id, 'apply') : error;
        });

        this.render(answer, result => applyReport(result, replayed));

        for (const warning of applyWarnings(answer)) {
            this.warn(warning);
        }

        return answer;
    }

    /**
     * What the apply would set, as the server works it out for this body: the person confirms the server's amounts and
     * rules, never the CLI's own sums. A repeat on a card closed since has nothing to preview: the server answers it
     * from the earlier call. A body the apply would refuse is refused here, with the server's code (exit 4).
     */
    private async preview(
        id: string,
        detail: AdvisorDetail,
        plan: ApplyPlan,
        input: ApplyInput,
    ): Promise<AdvisorApplyPreview | undefined> {
        if (input.repeat && !isLiveStatus(detail.recommendation.status)) {
            return undefined;
        }

        return this.asa.budgetAdvisor.preview(id, plan.body).catch((error: unknown) => {
            throw error instanceof ApiError && error.code === UNFINISHED_CHANGED ? withChangedNote(error, id) : error;
        });
    }

    /**
     * The person answered a question, maybe minutes after the read: the card must still be the one shown, as when the
     * confirming command runs. The window left is the one between this read and the request; only the server can close
     * it, by checking which apply a request finishes when it takes the advice.
     */
    private async recheck(id: string, input: ApplyInput, plan: ApplyPlan, ownKey: string | undefined): Promise<void> {
        const shown: ApplyInput = {
            ...input,
            confirmed: true,
            dailyBudget: 'daily_budget' in plan.amount ? plan.amount.daily_budget : undefined,
            refreshedAt: plan.body.refreshed_at,
            resume: plan.continues?.action_id,
            variant: 'variant_id' in plan.amount ? plan.amount.variant_id : undefined,
        };

        const again = await this.asa.budgetAdvisor.get(id);
        const decision = planApply(again, shown);

        if ('refusal' in decision) {
            throw refusalError(again, decision.refusal, { ...shown, key: ownKey });
        }
    }
}
