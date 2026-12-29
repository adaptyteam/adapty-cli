/**
 * What the user does next after an API error that has its own code. The server text says what went
 * wrong; the hint says what to do about it, under that text and as `hint` in --json. A code that is
 * not here gets no hint.
 */
const HINTS: Readonly<Record<string, string>> = {
    audience_list_version_conflict: 'The audience list changed after you read it, and nothing was written. Read it again with '
        + '`adapty retention-messaging audiences list --app <app> --mode <mode>`, check your change against the new list, show it '
        + 'to the user and ask again; then write with the new list version.',
    flow_archived: 'The flow is archived. Bring it back with `adapty flows restore` first.',
    flow_config_conflict: 'Somebody changed the flow after your read, and nothing was written. Read the flow again and retry with '
        + 'the updated_at of that read.',
    flow_publishing: 'Wait until the publish ends.',
    funnelfox_billing_key_missing: 'Create the product in FunnelFox Billing, in production and sandbox, then link it with '
        + '`adapty products store-products upsert`.',
    funnelfox_billing_not_connected: 'Connect the app in the Adapty Dashboard: App settings → FunnelFox Billing.',
    funnelfox_billing_price_linked_in_other_app: 'Pick a price that `adapty stores catalog` shows with linked_in_other_app '
        + 'false, or push a new one.',
    hypothesis_duplicate: 'Run `adapty hypotheses get --app <app> <id>` to see the open one, or pass --force to create another.',
    hypothesis_link_failed: 'Run `adapty hypotheses by-ab-test --app <app> <ab_test_id>` to see what the test already judges, '
        + 'or pick a test on the placement of the hypothesis with `adapty ab-tests list --app <app>`.',
    hypothesis_variant_mismatch: 'Check the arms with `adapty ab-tests get --app <app> <ab_test_id>`: they must be the flow of the '
        + 'hypothesis and its variant. To change the variant, unaccept and accept again with --variant-flow.',
    hypothesis_payload_conflict: 'Leave hypothesis_id out to create a new hypothesis, or resend the payload stored under it.',
    profile_fact_key_not_of_flow: 'Take the question keys of this flow from `adapty flows answers catalog`, or from '
        + '`adapty flows answers get --json` for a question it does not list; never build one.',
    profile_fact_key_not_of_version: 'Take the key from `adapty flows answers catalog` with the same --flow-version-id (or none). '
        + 'If it does not list the question, the key is in `questions[].fact_key` of `adapty flows answers get --json` without --answer. '
        + 'After a publish, an earlier version may still have the question: pass its --flow-version-id.',
    profile_fact_not_groupable: '`adapty flows answers catalog` shows the type of each question and whether it is counted.',
    profile_fact_not_tracked: 'Choose a question that `adapty flows answers catalog` shows as counted, or fix the reason it shows '
        + 'for this one in the draft and publish: only the new version counts it.',
    target_app_is_source_app: 'To copy a flow inside its app, run `adapty flows duplicate FLOW_ID --app <app>` with no --to-app.',
};

const hintFor = (code: string | undefined): string | undefined => (code === undefined ? undefined : HINTS[code]);

/** The message with the hint of its code on the next line. */
export const withHint = (message: string, code: string | undefined): string => {
    const hint = hintFor(code);

    return hint === undefined ? message : `${message}\n${hint}`;
};

/** `{ hint }` for the --json error, or nothing. */
export const hintJson = (code: string | undefined): { hint?: string } => {
    const hint = hintFor(code);

    return hint === undefined ? {} : { hint };
};
