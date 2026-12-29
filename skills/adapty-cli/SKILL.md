---
name: adapty-cli
description: Use when setting up or managing Adapty in-app subscriptions, paywalls, placements, or migrations via CLI, when reading an app's analytics (revenue, MRR, conversions, funnel, retention, LTV, cohorts) with `adapty analytics`, when reading how the users of a flow answered its quiz questions with `adapty flows answers`, when reading Attribution analytics (spend, installs, ROAS, cohort revenue, predictions) with `adapty attribution`, when managing Refund Saver (the switch, store refund preferences, readiness, requests, metrics) with `adapty refund-saver`, or when connecting an app to the App Store or Google Play (store keys, notification URLs, key checks, test notifications) with `adapty stores`.
---

# Adapty CLI Skill

## Installation

```sh
npm install -g adapty
```

Or run without installing:

```sh
npx adapty@latest
```

---

Two modes: **Setup** (new users, quiz-driven) and **Manage** (existing users, direct commands).

## Mode: Setup (New to Adapty)

The setup flow has 3 phases: **Quiz → Create → Guide**. Collect ALL information first, then create everything, then tell the user what to do next.

### Phase 1: Quiz

Before creating anything, detect the platform and then run an interactive quiz to collect all data.

**CRITICAL: You MUST use the AskUserQuestion tool for EVERY quiz question.** Do NOT print questions as regular text output. Each question must be a separate AskUserQuestion tool call so the user gets an interactive input prompt. After each answer, proceed to the next AskUserQuestion. This is non-negotiable.

**Step 1: Detect platform** — silently glob the codebase:

| Platform       | Glob pattern                                            |
| -------------- | ------------------------------------------------------- |
| iOS/Swift      | `**/*.swift`, `**/Package.swift`, `*.xcodeproj`         |
| Android/Kotlin | `**/*.kt`, `**/build.gradle.kts`                        |
| Flutter        | `**/pubspec.yaml` (look for `flutter:` key)             |
| React Native   | `**/react-native.config.js`, `**/app.json` with RN deps |
| Unity          | `**/ProjectSettings/ProjectSettings.asset`              |
| Capacitor      | `**/capacitor.config.ts`, `**/capacitor.config.json`    |
| KMP            | `**/build.gradle.kts` with `kotlin("multiplatform")`    |

**Step 2: Ask questions** — use AskUserQuestion tool calls. Bundle related sub-questions into a single AskUserQuestion to minimize round-trips (e.g. app name + platforms + bundle ID = one question). Suggest defaults so the user can just confirm or pick a number. Aim for 2-3 total AskUserQuestion calls, not one per field.

Bundle into 2-3 AskUserQuestion calls:

**AskUserQuestion 1: App + Products** — bundle app info and product selection:
> App name: [suggest from package.json, Info.plist, or AndroidManifest]
> Bundle ID: [suggest from detected config files]
> Platforms: 1. iOS only / 2. Android only / 3. Both
>
> Products: 1. Monthly (`monthly`) / 2. Annual (`annual`) / 3. Monthly + Annual / 4. Weekly (`weekly`) / 5. Lifetime (`lifetime`) / 6. Custom
>
> Valid `--period` values: `weekly`, `monthly`, `two_months`, `trimonthly`, `semiannual`, `annual`, `lifetime`, `consumable` (a one-time purchase that can be bought again, such as coins). Do NOT use `month`, `year`, `yearly`, or any other aliases — use these exact API values.
> Product name prefix: [suggest based on app name, e.g. "Premium"]

After this answer, you have enough to generate store product IDs. Pre-fill them using the convention `<bundle_id>.<prefix>.<period>` and include in the next question.

**AskUserQuestion 2: Store IDs + Placements + Paywall approach** — confirm generated IDs and collect remaining info:
> **Store product IDs** — these MUST match the IDs you create (or will create) in App Store Connect / Google Play Console.
> Confirm or edit the suggested IDs:
> - iOS: `com.example.app.premium.monthly` / `com.example.app.premium.annual`
> - Android product ID: `premium_monthly` / base plan: `monthly-base` (if Android)
>
> If your iOS and Android IDs differ, enter them separately (e.g. "iOS: com.app.monthly, Android: monthly_sub / base plan: monthly-bp").
> If you haven't created store products yet, these suggestions work — just use the same IDs when you set them up in App Store Connect / Google Play Console later.
>
> Placements: 1. Onboarding (`onboarding`) / 2. Settings (`settings`) / 3. Feature gate (`feature_gate`) / 4. All of the above / 5. Custom
>
> Paywall UI: 1. Paywall Builder (visual editor, no UI code) / 2. Custom (your own UI)

### Phase 2: Create

After collecting all answers, confirm the plan with the user in a summary table, then create everything sequentially. Do NOT ask questions during creation — use collected data.

**IMPORTANT: Products and paywalls cannot be fully edited after creation** (the period is permanent; a store product changes only with `adapty products store-products upsert|delete`, which asks first and can take plans out of the product). This is why Phase 1 confirmation is critical.

Execution order (each step uses output from previous):
1. `adapty auth login` (if not already authenticated, check with `adapty auth whoami`)
   EU account: `adapty auth login --region eu` or `ADAPTY_REGION=eu`; after a damaged login file, run `adapty auth login --region us` or `--region eu` with the region of the account (with no region, the login stops at the damaged file too); if you do not know it, ask the user. A script with `ADAPTY_TOKEN` also sets `ADAPTY_REGION`: without it the command takes the region of the saved login, which can belong to another account.
2. `adapty apps create --title "..." --platform ... --apple-bundle-id/--google-bundle-id ...` → save output: `id` (use as `--app`), `sdk_key` (use in SDK), plus the default access level `id` and `sdk_id` printed after creation
3. For each product: `adapty products create --app <APP_ID> --title "..." --period ... --access-level-id <DEFAULT_AL_ID> --ios-product-id/--android-product-id ... [--android-base-plan-id ...]` → save product IDs. Android subscriptions (not `lifetime` or `consumable`) require `--android-base-plan-id`. Web products bind Stripe/Paddle/FunnelFox Billing instead: `--stripe-product-id`+`--stripe-price-id`, `--paddle-product-id`+`--paddle-price-id` or `--funnelfox-billing-product-id`+`--funnelfox-billing-price-id` (each pair required together). FunnelFox Billing: check `adapty stores status` first (`funnelfox_billing.connected`; when false, the user connects it in the dashboard, App settings → FunnelFox Billing); take an existing pair from `adapty stores catalog --store funnelfox-billing --period <period>` (never one with `linked_in_other_app: true`), or create the product with `--price-usd` and no binding, then `adapty products push --store funnelfox-billing --store-product-id <product> --price-id <new price ID>`.
4. `adapty paywalls create --app <APP_ID> --title "..." --products '[{"product_id":"<ID1>"},{"product_id":"<ID2>"}]'` → save paywall ID
5. For each placement: `adapty placements create --app <APP_ID> --title "..." --developer-id ... --audiences '[{"content_type":"paywall","segment_ids":[],"paywall_id":"<PAYWALL_ID>","priority":0}]'`
   - `--paywall-id <PAYWALL_ID>` is still accepted as legacy shorthand but emits a stderr deprecation warning. Prefer `--audiences` for the canonical default-audience shape.

Print progress as you go (e.g. "Created app ✓", "Created product 'Monthly' ✓").
If a step fails, stop and ask the user how to proceed — don't retry blindly.

### Phase 3: Guide (Interactive Loop)

After all entities are created, print a brief summary with key values:

```
Dashboard:              https://app.adapty.io
Your SDK key:           <sdk_key from apps create>
Placement developer IDs: <list of developer_ids>
Access level SDK ID:    <sdk_id from access level, e.g. "premium">
```

Then use AskUserQuestion to ask what they want to do next. **Repeat this after each sub-guide until the user says they're done.** Build the options dynamically based on their setup answers:

> What do you want to do next?
> 1. Integrate SDK into the codebase
> 2. Configure app/products on Apple side *(only if iOS)*
> 3. Configure app/products on Google side *(only if Android)*
> 4. Design paywall in Paywall Builder *(only if they chose Paywall Builder)*
> 5. I'm done for now

**Option 1: SDK Integration** — print the quickstart link for their platform + paywall approach, plus the key values above. Use Context7 MCP for latest SDK code examples:
```
resolve-library-id: "adaptyteam/adapty-docs"
query-docs: topic="<platform> <feature>"
```

Paywall Builder quickstarts:
- iOS: `https://adapty.io/docs/ios-quickstart-paywalls.md`
- Android: `https://adapty.io/docs/android-quickstart-paywalls.md`
- Flutter: `https://adapty.io/docs/flutter-quickstart-paywalls.md`
- React Native: `https://adapty.io/docs/react-native-quickstart-paywalls.md`

Custom paywall quickstarts:
- iOS: `https://adapty.io/docs/ios-quickstart-manual.md`
- Android: `https://adapty.io/docs/android-quickstart-manual.md`
- Flutter: `https://adapty.io/docs/flutter-quickstart-manual.md`
- React Native: `https://adapty.io/docs/react-native-quickstart-manual.md`

**Option 2: Apple side** — print checklist, then run the `adapty stores` steps (see "Stores" below):
- Create subscription products in App Store Connect with IDs: `<list ios_product_ids>`
- `adapty stores status --app <app_id>` shows which settings are set; follow the steps below in their order
- In-App Purchase key: the user downloads the .p8 file in App Store Connect (Users and Access → Integrations → In-App Purchase); write it by path, never print it: `adapty stores app-store set --app <app_id> --in-app-purchase-key-file <path> --in-app-purchase-issuer-id <issuer_id> --in-app-purchase-key-id <key_id>`; the Apple App ID too with `--apple-app-id`. Adapty also saves the key as the promotional offers key when the app has none or one with the same key ID (a promotional offers key with another key ID is kept); the answer names each place in `written`: tell the user each place that was saved or kept → `https://adapty.io/docs/app-store-connection-configuration.md`
- Shared secret: the user copies the App-Specific Shared Secret in App Store Connect (App Information → App-Specific Shared Secret); write it by path, never print it: `adapty stores app-store set --app <app_id> --shared-secret-file <path>`
- Server notifications: `adapty stores status --app <app_id>` gives the URL (`app_store.notifications.url`); the user sets it as both the Production Server URL and the Sandbox Server URL (Version 2) in App Store Connect → App Information → App Store Server Notifications; then `adapty stores app-store test-notification --app <app_id>` and `adapty stores app-store test-result` until `received` → `https://adapty.io/docs/enable-app-store-server-notifications.md`
- App Store Connect API key: the user downloads the .p8 file in App Store Connect (Users and Access → Integrations → App Store Connect API); write it by path, never print it: `adapty stores app-store set --app <app_id> --app-store-connect-key-file <path> --app-store-connect-issuer-id <issuer_id> --app-store-connect-key-id <key_id>`; Adapty saves it as the dashboard does, with no check with Apple
- If `adapty stores --help` fails (an older CLI), try `npx --yes adapty@latest stores --help` once; else say that the CLI does not support it yet and use the Adapty Dashboard → App settings → App Store

**Option 3: Google side** — print checklist, then run the `adapty stores` steps (see "Stores" below):
- Create subscription products in Google Play Console with IDs: `<list android_product_ids>`, base plans: `<list base_plan_ids>`
- Service account key: the user creates the service account and its JSON key in Google Cloud and gives it access in Play Console → `https://adapty.io/docs/google-play-store-connection-configuration.md`; write it by path, never print it: `adapty stores play-store set --app <app_id> --service-account-key-file <path>` (the app needs its Google bundle ID)
- RTDN: the answer names the topic (`play_store.notifications.topic`) and whether Adapty created it (`topic_created`); when it is false, the key is saved: the user gives the service account the Pub/Sub rights, then `adapty stores play-store create-topic --app <app_id>`; the user pastes it in Play Console → Monetization setup → Real-time developer notifications; then `adapty stores play-store test-notification --app <app_id>` and `adapty stores play-store test-result` until `received`. That test proves the delivery from the topic to Adapty; the Play Console test button proves the Play Console setting → `https://adapty.io/docs/enable-real-time-developer-notifications-rtdn.md`
- If `adapty stores --help` fails (an older CLI), try `npx --yes adapty@latest stores --help` once; else say that the CLI does not support it yet and use the Adapty Dashboard → App settings → Google Play

**Option 4: Paywall Builder** — link to dashboard paywalls section and guide: `https://adapty.io/docs/adapty-paywall-builder.md`

After showing any option's guide, **loop back** — ask "What's next?" again with the same AskUserQuestion (minus completed items if user indicates they're done with a step). Stop only when user picks "I'm done."

---

## Mode: Manage (Existing Adapty Users)

For users who already have an Adapty app and want to manage entities, see `references/cli-commands.md` for the full command reference.

Key notes:

- Product, product-offer, paywall, placement, access-level and segment commands require `--app <APP_ID>` (UUID)
- `apps get <app_id>` and `apps update <app_id>` use a positional arg (no `--app` flag)
- For products, product offers, paywalls, placements and access levels, `get`/`update` use a positional resource ID **plus** `--app`
- Lists of these entities and apps support `--page` and `--page-size`; `product-offers list` and `migrations list` do not
- All commands support `--json`
- Use `--title` for apps, products, product offers, paywalls, placements and access levels; `migrations create` uses `--name`
- Use `--apple-bundle-id` / `--google-bundle-id` (not ios/android)

### Migrations

For migrations into Adapty, read [Migrations in the command reference](references/cli-commands.md#migrations).
The server supplies the available flows, action IDs and input schemas.

- Create with `--name` for a new app, or `--flow` and `--app` together for an existing app, as offered by `migrations list`
- Pass `-m` explicitly in scripts; otherwise the CLI uses `ADAPTY_MIGRATION`, then the selection saved by `use` or `create`
- Use `create --no-select` to preserve the shared default; `current` shows selection and `unuse` clears saved selection
- Use `status --json` to read the current action's `reads`, `input_schema` and `confirm` before running it
- Review `confirm` before passing `--yes`; migration commands do not show interactive confirmation prompts
- Check `migration.state` after each action or wait; exit 0 does not mean the migration completed

---

## Apple Ads

The `adapty asa` commands ship in this CLI and are listed in the `asa` section of `references/cli-commands.md`;
`asa metrics` is the Apple-reported side of the attribution crosswalk. Money flags use the campaign group currency unless `--currency` is given. The agent guidance for managing Apple Ads
campaigns (write rules, playbooks, and vertical guides) lives in the `apple-ads` skill at
[adaptyteam/apple-ads-cli](https://github.com/adaptyteam/apple-ads-cli). Reads (`asa whoami`, any `list`,
`asa metrics`) are safe to run directly; open `apple-ads` before any `asa` write, because writes spend real money
and cannot be undone. Before analysing an account or changing it, read the conduct rules in
`references/asa-agent-playbook.md`: never pause a whole account, no pause or bid-down on an immature cohort,
claim a Search Match overlap only from `search-terms list --overlap-only` (else "unverified"), and keyword
instances sharing one `cpp_ab_test_id` are variants of one CPP A/B test, not duplicates.

---

## App Analytics

The analytics of one app as the Adapty dashboard shows them (charts such as revenue and MRR, conversions, the
funnel, retention, LTV, cohorts) live in the read-only `adapty analytics` topic. See the `analytics` section of
`references/cli-commands.md`. Discover before querying: `adapty analytics catalog --app <APP_ID>`, then `values`
when filtering, then one data command. Totals come first; `null` means no value, never zero. Never add these
numbers to `attribution` numbers.

---

## Flow Quiz Answers

How the users of a flow answered its quiz questions (choices, toggles, Number Pickers), with what each group of
answers bought, lives in `adapty flows answers catalog|get`; `adapty flows funnel get` takes `--answer` and
`--split-by-answer`. See the `Flow quiz answers` section of `references/cli-commands.md`. Read the catalog first and
take every `fact_key` from it; never build one. A flow collects answers only with `analytics.collectAnswers: true` in
its draft, from the next published version on: ask the user before that draft write and publish. A refusal names
the refused keys in `errors` (`fact_filters.<i>.fact_key`, `group_by_fact`): read those, not only `error_code`.

---

## Attribution Analytics

Cross-network attribution analytics (spend, installs, revenue, ROAS, cohort values, and predictions, as the
Attribution dashboard shows them) live in the read-only `adapty attribution` topic. See the `attribution` section of
`references/cli-commands.md`. Discover before querying: `adapty attribution metrics`, then `dimensions`, then
`values`, then `report`. A `null` value means not computable, never zero.

---

## Refund Saver

Refund Saver of one app (the switch, the refund preference of each store, store readiness, the settings of one
profile, the handled refund requests and the metrics) lives in the `adapty refund-saver` topic; every command takes
`--app`. See the `refund-saver` section of `references/cli-commands.md`. It is a paid add-on that the account owner
manages in Billing in the Adapty dashboard, not with the CLI. The API can refuse `on` with 409: read `error.code` in
`--json`. `on`, `off`, `update` and `profile update` need edit rights in the company that owns the app.

---

## Stores

The store connection of one app lives in the `adapty stores` topic; every command takes `--app`. See the `stores`
section of `references/cli-commands.md`. `adapty stores status` shows which settings are set; it gives no next step, so follow the order of the steps above (App Store: bundle ID, Apple App ID, In-App Purchase key, shared secret (required), notification URL and its test, App Store Connect API key; the In-App Purchase key write fills the promotional offers key too, so a separate promotional offers key only when the app needs another one; Google Play: bundle ID, service account key, topic in Play Console, test). A key comes only
from its file or from stdin (`-`), never from a flag value: pass each key file by path and never print or read out
its content. The writes ask first (`--yes` when nobody can answer, exit 6 without it). A write over a stored key needs
a separate yes to the replacement: the server refuses it and names the stored key; with no terminal the CLI exits 6
with that text; show it to the user, get a yes, then re-run with `--replace --yes`. Every command but `status` and
`catalog` needs edit rights. FunnelFox Billing is connected in the dashboard only (App settings → FunnelFox Billing):
`adapty stores status` shows the connection, `adapty stores catalog --store funnelfox-billing` the prices to link.

---

## Adapty Concepts

- **Product** — subscription or one-time purchase mapped to store product IDs. Has a period, grants an access level. `adapty products delete` deletes it in Adapty only (the store product stays) and asks first.
- **Paywall** — screen showing products. Can use Paywall Builder (visual editor) or remote config (custom JSON). `adapty paywalls archive` asks first; `adapty paywalls restore` brings it back and does not ask. A flow is the same: `adapty flows archive|restore`.
- **Placement** — location in app where paywall appears. Identified by `developer_id`. Holds one or more audiences; each audience routes a segment to a paywall by priority. Default audience (`segment_ids: []`) is the fallback and must have max priority. `adapty placements delete` deletes it for good and asks first: delete one only when no released app version requests it.
- **A/B test** — a regular paywall or flow test: two or more arms with weights that sum to 100, run on one placement for one audience (All users or one segment). `adapty ab-tests list|get|create|update|start|stop|replace|archive --app <APP_ID>`; results: `adapty ab-tests metrics list|get|values|total --app <APP_ID> --type paywall|flow` (read the leader in `total`; P2BB that is not computed is null, never 0: on every arm when the arms are not compared, or only on an arm without viewers; `probability_reason` / `p_value_reason` say why). A draft shows to no user; `start`, `stop`, `replace` and `archive` change what real users see, or cannot be undone, so they ask first (`--yes` to skip; exit 6 when nobody can answer). Only a draft starts; to run a test again, make a copy (`get`, then `create`). `update` of a live or inactive test changes only its title and goal (send the same arms, placement and audience again); a completed or archived test cannot change; `replace` makes a new test with a new id and the same number of variants.
- **Crossplacement A/B test** — one test whose variants run on several placements at once. Read-only here: `adapty cross-ab-tests list|get --app <APP_ID>`. `placements get` shows it as `cross_ab_test` or `flow_cross_ab_test`; its `ab_test_id` is the id for `get`. Create, start, stop and results are in the dashboard.
- **Access Level** — permission gate (e.g. "premium"). Products grant access levels on purchase. Identified by `sdk_id`. `adapty access-levels delete` asks first; a new access level with the same `sdk_id` brings it back.
- **Hypothesis** — a change proposed for one placement (to a flow, a flow screen or an audience), kept in a backlog: proposed, accepted, tested in an A/B test and resolved won, lost or inconclusive, or dismissed. `adapty hypotheses list|get|summary|by-ab-test|create|accept|link|resolve|reresolve|unaccept|dismiss|restore|unlink --app <APP_ID>`. Every row carries `allowed_actions`: read it before an action. A verdict you give with `resolve` or `reresolve` is final, so both ask first (`--yes` to skip; exit 6 when nobody can answer). `create` takes a JSON file; the body is in `references/cli-commands.md`.
- **Segment** — filter rule (e.g. "VIP users"). `adapty segments list|get|create|update|delete --app <APP_ID>` (`delete` asks first and deletes the filters for good); filters are `field:OPERATOR:value[,value...]` (`field:IS NULL` with no value; numbers as plain `age:>:18`; or one JSON object for typed values). Segments from Apple Search Ads campaigns, ad groups or keywords: `adapty asa segments create` (dashboard naming, Apple ids resolved for you). Compose into placement audiences to give different segments different paywalls at the same placement.
- **Audience** — `(segments, content, priority)` tuple inside a placement; the content is a paywall, a flow, or a running A/B test. Auto-materialized from segment composition. CLI exposes audiences as the `--audiences` JSON shape on `placements create`/`update`. `placements get` shows every audience, A/B test audiences too (`content_type` `ab_test` or `flow_ab_test`, with `ab_test_id` and `ab_test_title`; crossplacement tests as read-only `cross_ab_test` / `flow_cross_ab_test`), each with its read-only `placement_audience_id`, the id `hypotheses accept --placement-audience` takes. Write the list of `placements get` back with only the changes you mean to make: a write that removes or replaces an A/B test entry stops that test with no winner; a write that only changes priorities keeps it.

---

## Documentation

- Full docs index: `https://adapty.io/docs/llms.txt`
- Individual pages: `https://adapty.io/docs/<slug>.md`
- SDK code examples: Context7 MCP with `adaptyteam/adapty-docs`
