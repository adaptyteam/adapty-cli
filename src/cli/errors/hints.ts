/**
 * What the user does next after an API error that has its own code. The server text says what went
 * wrong; the hint says what to do about it, under that text and as `hint` in --json. A code that is
 * not here gets the hint of its HTTP status, if any (`statusHint`).
 */
const HINTS: Readonly<Record<string, string>> = {
    flow_archived: 'The flow is archived. Restore it from the archive in the dashboard first.',
    flow_config_conflict: 'List the versions again and retry.',
    flow_publishing: 'Wait until the publish ends.',
    hypothesis_duplicate: 'Run `adapty hypotheses get --app <app> <id>` to see the open one, or pass --force to create another.',
    hypothesis_link_failed: 'Run `adapty hypotheses by-ab-test --app <app> <ab_test_id>` to see what the test already judges, '
        + 'or pick a test on the placement of the hypothesis with `adapty ab-tests list --app <app>`.',
    hypothesis_variant_mismatch: 'Check the arms with `adapty ab-tests get --app <app> <ab_test_id>`: they must be the flow of the '
        + 'hypothesis and its variant. To change the variant, unaccept and accept again with --variant-flow.',
    hypothesis_payload_conflict: 'Leave hypothesis_id out to create a new hypothesis, or resend the payload stored under it.',
    target_app_is_source_app: 'To copy a flow inside its app, run `adapty flows duplicate FLOW_ID --app <app>` with no --to-app.',
};

/** The HTTP status of a failed request, and whether the transport retried it. */
type Failure = { retried: boolean; status: number };

/**
 * What the user does next after the rate limit or a fault of the server: both pass, so the same command can
 * work later. Only a request that the transport retried (a read) gets it: a write sent once gets no status
 * hint, as its repeat can make a copy. Any other status gets no hint.
 */
const statusHint = (failure: Failure | undefined): string | undefined => {
    if (failure?.retried !== true) {
        return undefined;
    }

    if (failure.status === 429) {
        return 'The Adapty server limits the request rate. Wait a minute, then run the command again.';
    }

    return failure.status >= 500 && failure.status <= 599
        ? 'This is a temporary failure of the Adapty server. Try again in a few minutes.'
        : undefined;
};

/** The hint of the server code first (it is more specific), else the hint of the HTTP status. */
const hintFor = (code: string | undefined, failure: Failure | undefined): string | undefined =>
    (code === undefined ? undefined : HINTS[code]) ?? statusHint(failure);

/** The message with its hint on the next line. */
export const withHint = (message: string, code: string | undefined, failure?: Failure): string => {
    const hint = hintFor(code, failure);

    return hint === undefined ? message : `${message}\n${hint}`;
};

/** `{ hint }` for the --json error, or nothing. */
export const hintJson = (code: string | undefined, failure?: Failure): { hint?: string } => {
    const hint = hintFor(code, failure);

    return hint === undefined ? {} : { hint };
};
