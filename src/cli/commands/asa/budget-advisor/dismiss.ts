import { randomUUID } from 'node:crypto';

import { Flags } from '@oclif/core';

import { advisorDismissReasons, DISMISS_COMMENT_MAX, planDismiss, validateDismissInput } from '../../../../sdk/asa/index.js';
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
import { dismissCommand } from '../../../views/asa/budget-advisor/commands.js';
import {
    describeDismissRefusal,
    dismissReport,
    dismissSummary,
    UNFINISHED_CHANGED,
    withChangedNote,
    withServerFailureNote,
} from '../../../views/asa/budget-advisor/writes.js';

import type { AdvisorDetail, AdvisorRecommendation, DismissInput, DismissRefusal } from '../../../../sdk/asa/index.js';
import type { DismissAsked } from '../../../views/asa/budget-advisor/writes.js';

/** What a program reading --json needs to act on a refusal: the version the card has now, the apply it would end. */
const refusalData = (refusal: DismissRefusal): Record<string, unknown> | undefined => {
    if ('current' in refusal) {
        return { refreshed_at: refusal.current };
    }

    return 'now' in refusal ? { unfinished_action_id: refusal.now.abandons?.action_id ?? null } : undefined;
};

/** A refusal found on the card: the server's code and exit 4, as if the server had answered it. */
const refusalError = (detail: AdvisorDetail, refusal: DismissRefusal, asked: DismissAsked): CliError => {
    const data = refusalData(refusal);

    return new CliError(describeDismissRefusal(detail.recommendation, refusal, asked), exitCode.api, refusal.code, {
        json: data === undefined ? undefined : { data },
    });
};

export default class AsaBudgetAdvisorDismiss extends AsaCommand {
    static override args = { ...recommendationIdArg };

    static override description = [
        'Dismiss a budget advisor recommendation with a reason: it changes no budget, and the same advice is not shown '
        + 'again for 14 days. Open advice and a half-done move (partial) can be dismissed; a dismissed half-done move '
        + 'keeps the cut already made, and its unfinished apply can no longer be finished.',
        'Asks like every asa write; --yes confirms only with --refreshed-at, the version of the card the person saw, and '
        + 'for a half-done move --abandon, the unfinished apply it ends, as the preview prints them. A card issued again '
        + 'since, or an apply left unfinished since that the command does not name, stops the command before anything '
        + 'is sent. The idempotency key is printed to stderr with the command that repeats it after a lost answer.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason no_budget',
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason other --comment "Seasonal app, raising in March"',
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason disagree --refreshed-at 2026-12-09T09:31:12.345678Z '
        + '--abandon ACTION_UUID --yes',
    ];

    static override flags = {
        ...yesFlag,
        ...idempotencyKeyFlag,
        ...refreshedAtFlag,
        abandon: Flags.string({
            description: 'The unfinished apply this dismissal ends (its action_id, as the preview prints it): the budgets '
                + 'it changed stay as they are and it can no longer be finished. Required with --yes on a half-done move',
            parse: canonicalUuidParser('Invalid action ID format. Run `adapty asa budget-advisor get` to see the unfinished apply.'),
        }),
        comment: Flags.string({ description: `Free text kept with the dismissal (up to ${DISMISS_COMMENT_MAX} characters)` }),
        reason: Flags.option({
            description: 'Why: disagree (the advice is wrong), no_budget (no money for it), handled_elsewhere (done another '
                + 'way), other',
            options: advisorDismissReasons,
            required: true,
        })(),
    };

    async run(): Promise<AdvisorRecommendation> {
        const { args, flags } = await this.parse(AsaBudgetAdvisorDismiss);
        const id = args.recommendation_id;
        const ownKey = flags['idempotency-key'];
        const refreshedAt = cardVersion(flags['refreshed-at']);
        // --yes confirms only a command that names the version: anything less is refused below with the preview
        const pinned = refreshedAt !== undefined;

        const input: DismissInput = {
            abandon: flags.abandon,
            comment: flags.comment,
            confirmed: flags.yes && pinned,
            reason: flags.reason,
            refreshedAt,
            repeat: ownKey !== undefined,
        };

        assertValid(validateDismissInput(input));

        const asked: DismissAsked = { ...input, key: ownKey };
        const detail = await this.asa.budgetAdvisor.get(id);
        const decision = planDismiss(detail, input);

        if ('refusal' in decision) {
            throw refusalError(detail, decision.refusal, asked);
        }

        const { abandons, body } = decision;
        const key = ownKey ?? randomUUID();
        // The caller's own key stays in the confirming command: the confirmed call must be the one a repeat names
        // The apply the body names, as for apply: a repeat on a closed card prints the --abandon it sends
        const named = { abandon: body.expected_unfinished_action_id ?? undefined, comment: flags.comment };

        await confirmAsaWrite({
            interactive: this.interactive,
            pinned,
            preview: {
                body,
                confirmCommand: dismissCommand(id, flags.reason, body.refreshed_at, {
                    ...named,
                    key: ownKey,
                    yes: true,
                }),
                method: 'POST',
                path: `/budget-advisor/recommendations/${id}/dismiss/`,
                summary: dismissSummary(detail.recommendation, flags.reason, abandons),
            },
            signal: this.signal,
            yes: flags.yes,
        });

        if (!flags.yes) {
            // The person answered a question, maybe minutes after the read: the card must still be the one shown
            const shown: DismissInput = {
                ...input,
                abandon: abandons?.action_id,
                confirmed: true,
                refreshedAt: body.refreshed_at,
            };

            const again = await this.asa.budgetAdvisor.get(id);
            const recheck = planDismiss(again, shown);

            if ('refusal' in recheck) {
                const confirmedAsked = { ...asked, abandon: shown.abandon, refreshedAt: shown.refreshedAt };

                throw refusalError(again, recheck.refusal, confirmedAsked);
            }
        }

        // Not logToStderr, which oclif silences under --json: a caller that loses the answer needs this command
        process.stderr.write(`Sending with the idempotency key ${key}. If no answer comes back at all, repeat within ten minutes:\n  `
            + `${dismissCommand(id, flags.reason, body.refreshed_at, { ...named, key, yes: true })}\n`);

        const { answer, replayed } = await this.asa.budgetAdvisor.dismiss(id, body, key).catch((error: unknown) => {
            if (error instanceof ApiError && error.code === UNFINISHED_CHANGED) {
                throw withChangedNote(error, id);
            }

            throw error instanceof ApiError && error.status >= 500 ? withServerFailureNote(error, id, 'dismissal') : error;
        });

        this.render(answer, result => dismissReport(result, flags.reason, replayed));

        return answer;
    }
}
