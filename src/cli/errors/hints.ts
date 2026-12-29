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
    funnelfox_billing_access_denied: 'FunnelFox Billing refused the request of Adapty, not yours: nothing to fix on your side. '
        + 'Run the command again later.',
    funnelfox_billing_busy: 'FunnelFox Billing is over its rate limit. Wait (retry_after_seconds in --json, when FunnelFox Billing '
        + 'gave a wait; else a few minutes), then run the command again.',
    funnelfox_billing_catalog_product_not_found: 'The production organization has no such pair. Take the product ID and the '
        + 'price ID from `adapty stores catalog --app <app> --store funnelfox-billing --period <period>`.',
    funnelfox_billing_key_missing: 'Adapty cannot create products in FunnelFox Billing for this app (`can_create_products` is '
        + 'false in `adapty stores status`): it can neither push a product nor copy a linked one into the sandbox organization. '
        + 'Create the product and its price in FunnelFox Billing, in the production and the sandbox organization, then link it '
        + 'with `adapty products store-products upsert`.',
    funnelfox_billing_not_connected: 'Connect the app to FunnelFox Billing in the Adapty Dashboard: App settings → FunnelFox '
        + 'Billing (with a code sent to your email). The CLI cannot connect it; `adapty stores status --app <app>` shows the '
        + 'connection.',
    funnelfox_billing_period_not_supported: 'The period of a product does not change. Push a product of one of these periods, '
        + 'or create the price in FunnelFox Billing and link it with `adapty products store-products upsert`.',
    funnelfox_billing_price_id_taken: 'Choose another --price-id, or link the existing price with `adapty products store-products '
        + 'upsert` (`adapty stores catalog --store funnelfox-billing` lists it). A push that failed at its sandbox step keeps '
        + 'its price in production: link that one the same way, which copies it into the sandbox organization.',
    funnelfox_billing_price_linked_in_other_app: 'Another app of the same FunnelFox Billing organization links this price, and '
        + 'one purchase would be recorded in both apps. Choose a price that `adapty stores catalog --store funnelfox-billing` '
        + 'shows with linked_in_other_app false, or push a new one with `adapty products push --store funnelfox-billing`.',
    funnelfox_billing_sandbox_price_conflict: 'The sandbox organization has a price with this ID for another product. Change it '
        + 'there in FunnelFox Billing, or choose another price, then run the command again.',
    funnelfox_billing_unavailable: 'FunnelFox Billing did not answer. Run the command again later. After a push, read '
        + '`adapty products get` first: the price ID as base_plan_id of vendor_products.funnelfox-billing means the push '
        + 'went through.',
    hypothesis_duplicate: 'Run `adapty hypotheses get --app <app> <id>` to see the open one, or pass --force to create another.',
    hypothesis_link_failed: 'Run `adapty hypotheses by-ab-test --app <app> <ab_test_id>` to see what the test already judges, '
        + 'or pick a test on the placement of the hypothesis with `adapty ab-tests list --app <app>`.',
    hypothesis_variant_mismatch: 'Check the arms with `adapty ab-tests get --app <app> <ab_test_id>`: they must be the flow of the '
        + 'hypothesis and its variant. To change the variant, unaccept and accept again with --variant-flow.',
    hypothesis_payload_conflict: 'Leave hypothesis_id out to create a new hypothesis, or resend the payload stored under it.',
    missing_product_price: 'Set the USD price of the product first: `adapty products update <product_id> --app <app> '
        + '--price-usd <price>`.',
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
