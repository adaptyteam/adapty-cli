import { randomUUID } from 'node:crypto';

import { Flags } from '@oclif/core';

import { advisorDismissReasons, DISMISS_COMMENT_MAX, planDismiss, validateDismissInput } from '../../../../sdk/asa/index.js';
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
import { dismissCommand } from '../../../views/asa/budget-advisor/commands.js';
import { describeDismissRefusal, dismissReport, dismissSummary } from '../../../views/asa/budget-advisor/writes.js';

import type { AdvisorRecommendation, DismissInput } from '../../../../sdk/asa/index.js';

export default class AsaBudgetAdvisorDismiss extends AsaCommand {
    static override args = { ...recommendationIdArg };

    static override description = [
        'Dismiss a budget advisor recommendation with a reason: it changes no budget, and the same advice is not shown '
        + 'again for 14 days. Open advice and a half-done move (partial) can be dismissed; a dismissed half-done move '
        + 'keeps the cut already made.',
        'Asks like every asa write; --yes confirms only with --refreshed-at, the version of the card the person saw. The '
        + 'idempotency key is printed to stderr with the command that repeats it after a lost answer.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason no_budget',
        '<%= config.bin %> asa budget-advisor dismiss UUID --reason other --comment "Seasonal app, raising in March"',
    ];

    static override flags = {
        ...yesFlag,
        ...idempotencyKeyFlag,
        ...refreshedAtFlag,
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

        const input: DismissInput = {
            comment: flags.comment,
            reason: flags.reason,
            refreshedAt: cardVersion(flags['refreshed-at']),
            repeat: flags['idempotency-key'] !== undefined,
        };

        assertValid(validateDismissInput(input));

        const { recommendation } = await this.asa.budgetAdvisor.get(id);
        const decision = planDismiss(recommendation, input);

        if ('refusal' in decision) {
            const { refusal } = decision;
            const changed = 'current' in refusal ? { data: { refreshed_at: refusal.current } } : undefined;

            const message = describeDismissRefusal(recommendation, refusal, input);

            throw new CliError(message, exitCode.api, refusal.code, { json: changed });
        }

        const { body } = decision;
        const ownKey = flags['idempotency-key'];
        const key = ownKey ?? randomUUID();
        // The caller's own key stays in the confirming command: the confirmed call must be the one a repeat names
        const named = { comment: flags.comment, key: ownKey };

        await confirmAsaWrite({
            interactive: this.interactive,
            preview: {
                body,
                confirmCommand: dismissCommand(id, flags.reason, body.refreshed_at, { ...named, yes: true }),
                method: 'POST',
                path: `/budget-advisor/recommendations/${id}/dismiss/`,
                summary: dismissSummary(recommendation, flags.reason),
            },
            pinned: input.refreshedAt !== undefined,
            signal: this.signal,
            yes: flags.yes,
        });

        // Not logToStderr, which oclif silences under --json: a caller that loses the answer needs this command
        process.stderr.write(`Sending with the idempotency key ${key}. If the answer is lost, repeat within ten minutes:\n  `
            + `${dismissCommand(id, flags.reason, body.refreshed_at, { ...named, key, yes: true })}\n`);

        const { answer, replayed } = await this.asa.budgetAdvisor.dismiss(id, body, key);

        this.render(answer, result => dismissReport(result, flags.reason, replayed));

        return answer;
    }
}
