# CLI Command Reference

Product, product-offer, paywall, placement, access-level and segment commands require `--app <APP_ID>` (UUID).
Lists of these entities except product offers, and apps, support `--page` (default 1) and `--page-size` (default 20, max 100).
Migrations use their own IDs and have no list pagination; ASA scope and pagination are described below.
All commands support `--json` for machine-readable output.

## Auth

| Command               | Description                        |
|-----------------------|-----------------------------------|
| `auth login`          | OAuth device flow (opens browser) |
| `auth logout`         | Remove stored credentials and migration selection locally |
| `auth revoke`         | Revoke effective token, then remove matching credentials and selection |
| `auth whoami`         | Show authenticated user info      |
| `auth status`         | Show local auth state             |

EU account: `adapty auth login --region eu` or `ADAPTY_REGION=eu`; after a damaged login file, run `adapty auth login --region us` or `--region eu` with the region of the account (with no region, the login stops at the damaged file too); if you do not know it, ask the user. A script with `ADAPTY_TOKEN` also sets `ADAPTY_REGION`: without it the command takes the region of the saved login, which can belong to another account.

## Apps

| Command                | Required flags                                          |
|-----------------------|-------------------------------------------------------|
| `apps list`            | (pagination only)                                      |
| `apps get <app_id>`    | positional arg only (no `--app` flag)                  |
| `apps create`          | `--title`, `--platform` (repeatable: ios/android), `--apple-bundle-id` (if ios), `--google-bundle-id` (if android) |
| `apps update <app_id>` | At least one of: `--title`, `--apple-bundle-id`, `--google-bundle-id` |

## Products

| Command                      | Required flags                                    |
|-----------------------------|--------------------------------------------------|
| `products list`              | `--app`                                           |
| `products get <product_id>`  | `--app`                                           |
| `products create`            | `--app`, `--title`, `--period`, `--access-level-id`; optional `--price-usd` and store bindings (`--ios-product-id` / `--android-product-id` / `--stripe-product-id` / `--paddle-product-id` / `--funnelfox-billing-product-id`). Android subscriptions also need `--android-base-plan-id`; a `lifetime` or `consumable` product has no base plan. Stripe/Paddle/FunnelFox Billing each require the product+price pair together: `--stripe-product-id` + `--stripe-price-id`, `--paddle-product-id` + `--paddle-price-id`, `--funnelfox-billing-product-id` + `--funnelfox-billing-price-id` (in FunnelFox, Products → the product: Details shows the product ID; Edit on a price puts `price_id=<ID>` in the address). To make a product in the stores, create it with `--price-usd` and no binding, then `products push`; a binding means the product already exists in that store. For an app connected to FunnelFox Billing the server checks the FunnelFox Billing pair as `store-products upsert` does (below); a refusal creates nothing, neither the product nor a binding, and names `price_id` |
| `products update <product_id>` | `--app`, and at least one of `--title`, `--access-level-id`, `--price-usd` |
| `products delete <product_id>` | `--app`; `--yes`                                  |
| `products store-products list` | `--app`, `--product` |
| `products store-products upsert` | `--app`, `--product`, `--file` (one store product as JSON, with `store`); `--yes` |
| `products store-products delete <store_product_id>` | `--app`, `--product`; `--yes` |

`products update` reads the product and writes it back whole. `--price-usd` sets the USD price once, while the product has none; a set price stays, and `--price-usd` on such a product exits 4 with the code `price_usd_not_applied` (a title or access level given with it is saved, and the error JSON says `saved: true` then). `products get` shows `price_usd` and the `store_status` of each store product (`draft`, `in_review`, `rejected`, `approved`, `action_required`). `action_required` is the person's step in the store console: in App Store Connect, for example, submit the first subscription with an app version or set the app Privacy Policy URL; in Play Console, activate the base plan.

`products delete` deletes the product in Adapty only: the product in App Store or Google Play stays, and the person removes it in the store. There is no restore. The server refuses a product that a paywall or a flow uses (400 `product_used_in_paywalls`, archived flows too) or that a virtual currency maps (400 `product_used_in_virtual_currencies`); the message names them, and `--json` keeps it in `errors.title`. It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`. `--json` prints `{"id": "<product_id>", "deleted": true}`.

**Immutable on create:** `--period`. The store products change with `products store-products`.

`products store-products` is the store products of an existing product, as the dashboard reads and writes them. `list` prints each store product: `store`, `vendor_product_id` and the fields of its store (`app_store_id`, `subscription_group_id`, `store_status`; `play_store_id`, `base_plan_id`, `fallback_product`; `product_id`, `price_id` for Stripe, Paddle and FunnelFox Billing); an item is a valid upsert body, except an old FunnelFox Billing store product listed with `price_id: null`, which the server refuses (a price ID is required since 25.12): put the price ID in first. `upsert --file` sends one store product as it is (for example `{"store":"app_store","app_store_id":"com.example.pro"}` or `{"store":"play_store","play_store_id":"pro","base_plan_id":"monthly"}` or `{"store":"funnelfox-billing","product_id":"<FunnelFox product ID>","price_id":"<FunnelFox price ID>"}`, where `price_id` is required) and prints the saved store product: a store with no store product gets it; a store product with other IDs (the store product ID, the Google Play base plan ID, the Stripe, Paddle or FunnelFox Billing price ID) is replaced, and its plans leave the product (400 `monthly_plan_used_in_paywalls` when a paywall or flow sells its App Store monthly plan). An upsert with the same IDs rewrites the stored store product: it clears store_status, the App Store subscription_group_id and the Google Play fallback product. FunnelFox Billing, for an app connected to it (`stores status`): a pair new to the product or changed is checked first, and the server can refuse it, linking nothing (errors on `price_id`): the production organization must have that price of that product (400 `funnelfox_billing_catalog_product_not_found`), no product of another app of the organization may link it (400 `funnelfox_billing_price_linked_in_other_app`), and Adapty copies it into the sandbox organization when that lacks it (409 `funnelfox_billing_sandbox_price_conflict`, 400 `funnelfox_billing_key_missing` when Adapty cannot create products there, 400 `funnelfox_billing_refused` with the reason of FunnelFox Billing); FunnelFox Billing busy or not answering: 429 `funnelfox_billing_busy`, 502 `funnelfox_billing_unavailable` or `funnelfox_billing_access_denied`. Take the pair from `stores catalog --store funnelfox-billing` (see Stores). An app with no connection links the IDs as they are, unchecked. `delete` takes the `vendor_product_id` of `list` and prints `{"id": "<store_product_id>", "deleted": true}`; the product in the store stays; an ID the product does not have exits 4 (404 `vendor_product_does_not_exist`). `upsert` and `delete` ask first (exit 6 `confirm_required` with `--json`, a pipe or no terminal): show the person the effect and wait for their yes before you pass `--yes`.

## Push to the stores, groups and prices

| Command                          | Required flags                                                                 |
|----------------------------------|--------------------------------------------------------------------------------|
| `products push <product_id>`     | `--app`, `--store` (`app_store` / `play_store` / `funnelfox-billing`), `--store-product-id`. App Store: `--screenshot <png or jpeg file>` (required), for subscriptions `--group-id`, and optional `--family-sharable`. Google Play subscriptions: `--android-base-plan-id`. FunnelFox Billing: `--price-id` (required) |
| `product-groups list`            | `--app`, `--store` (`app_store` / `play_store` / `funnelfox-billing`); optional `--page`, `--page-size` |
| `product-groups create`          | `--app`, `--store` (`app_store`), `--name`                                     |
| `product-prices list`            | `--app`, `--product`; `--csv` prints the columns of the dashboard price download |
| `product-prices set`             | `--app`, `--product`, and `--file <csv>` or `--country <code>` with `--app-store-price` and/or `--play-store-price` (optional `--app-store-currency`, `--play-store-currency`); `--dry-run`, `--wait` (`--timeout`), `--apply-to-existing-subscribers`, `--yes` |

`products push` creates the product in the real store account and asks first: `--yes`, else exit 6 without a terminal. It needs the USD price of the product (`--price-usd` of `products create` or `products update`) and the store credentials of the app (400 `missing_store_credentials`). App Store errors after Apple has created the product are not reported: read `products get` and look at `store_status`. The store product ID must be new to the app in this store (on Google Play: with this base plan; else 400 `duplicate_vendor_product_store`). The push is sent once: after a network error or a 5xx, read `products get`; the store product ID in `vendor_products.<store>` means the push went through. Family Sharing of an App Store product is off unless `--family-sharable` is given; Apple does not let you turn it off later, consumables do not have it (400 `family_sharing_not_available`), and the flag exits 2 with `--store play_store`. A flag of another store exits 2 before anything is sent: `--price-id` with the App Store or Google Play, the App Store and Google Play flags with FunnelFox Billing. FunnelFox Billing (`--store funnelfox-billing`; the app connected in the dashboard, App settings → FunnelFox Billing, else 404 `funnelfox_billing_not_connected`): `--store-product-id` is the FunnelFox Billing product, an existing one from `product-groups list --store funnelfox-billing` or a new one, and `--price-id` the ID of the new price (letters, digits, `-` and `_`, at most 256). The push creates the price at the USD price of the product, renewed by its period (`weekly` to `annual`) or paid once (`lifetime`; other periods: 400 `funnelfox_billing_period_not_supported`), in the production organization and then in the sandbox one (a product the organization lacks is created in both, described by the product title), then links it (`store_status` `approved`) in place of the product's funnelfox-billing store product. Refusals: 400 `funnelfox_billing_key_missing` (`can_create_products` false in `stores status`: create the price in FunnelFox Billing and link it with `store-products upsert`), 400 `funnelfox_billing_price_id_taken` (either organization has the price ID), 400 `duplicate_vendor_product_store`, 400 `funnelfox_billing_price_linked_in_other_app`, 400 `funnelfox_billing_refused`, 409 `funnelfox_billing_sandbox_price_conflict`, 429 `funnelfox_billing_busy`, 502 `funnelfox_billing_unavailable` / `funnelfox_billing_access_denied`. When the sandbox step fails, nothing is linked and the price stays in production: do not push it again (it would be `funnelfox_billing_price_id_taken`); link it with `store-products upsert`, which copies it into the sandbox. To link a price that exists, use `stores catalog --store funnelfox-billing` and `store-products upsert` instead of a push. `product-groups list --store funnelfox-billing` lists the products of the production organization (also those with no price), all in one page; `group_id` is the `--store-product-id` of a push at a new price. `product-groups create` works for the App Store only (Google Play: 400 `product_group_create_not_supported`; FunnelFox Billing exits 2 before any request); a name that exists is refused by the server (409 `subscription_group_already_exists`, exit 4); the answer has the name only, read the new group's id from `product-groups list`. `product-prices set` always previews first and saves the rounded prices of the preview. Row errors of the preview (`invalid_region_code`, `invalid_price`, `missing_currency`, a missing store credential, ...) exit 4 and save nothing; a preview with no difference prints "No price changes detected" and exits 0; a refused save has the code `product_prices_store_validation_error`. `--wait` polls the store sync within the `--timeout` budget: exit 0 when all saved rows are `synced`; 4 `price_sync_failed` when one is `failed` or `subscribers_migration_failed`; 4 `price_sync_unknown` when a saved row is missing from the list or has any other status (read `product-prices list`); exit 0 with `timed_out: true` when the budget ends with rows still pending. Every failure after the save (also a network error, exit 5, or Ctrl+C, exit 130, during the wait) has `saved: true` and `saved_rows` in the error JSON: do not save again, read `product-prices list`. A `--file` error of the CLI check names the line of the file; a row error of the preview counts the rows sent, which skips the header, blank lines and rows without a requested price. The store task runs about a minute after the save, so a shorter budget cannot see the sync. `--wait` with `--dry-run` exits 2. A product of another app answers 404 `adapty_product_does_not_exist`.

## Product offers

| Command                  | Required flags                                                                 |
|--------------------------|--------------------------------------------------------------------------------|
| `product-offers list`    | `--app`, `--product`                                                           |
| `product-offers get <offer_id>` | `--app` |
| `product-offers create`  | `--app`, `--product`, `--title`, `--type` (`promotional` / `win_back`), at least one of `--ios-offer-id` / `--android-offer-id` |
| `product-offers update <offer_id>` | `--app`, and at least one of `--title`, `--type`, `--ios-offer-id`, `--android-offer-id`, `--clear-ios-offer-id`, `--clear-android-offer-id` |
| `product-offers push`    | `--app`, `--product`, `--store` (`app_store` / `play_store`), `--file <json>` (only the request body, `offer_type` in it; `-` for stdin); no `--type`; optional `--dry-run`, `--yes` |
| `product-offers price-points` | `--app`, `--product`; then `--relative-price <share>` (with or without `--region`), or `--region <code>` (repeat) with `--price <target>` or `--min-price` and `--max-price`; optional `--billing-plan monthly`; or `--file <json>` (the request body) |

`win_back` offers are App Store only: a Google Play id exits 2, also on an `update` to `win_back` that keeps a stored Google Play side (clear it with `--clear-android-offer-id`). `update` reads the offer and sends it back whole: what you leave out is kept, a dashboard edit made in between is overwritten, clearing the last store side exits 2, and introductory offers are read-only. An offer with a store side other than `app_store` / `play_store` exits 2: the write would delete that side, so edit it in the dashboard. A product the app does not have answers 404 `adapty_product_does_not_exist`. There is no delete: offers are deleted in the dashboard. `products get` and `products list` show `offers_count`.

`product-offers push` creates the offer in the real store account (an App Store promotional, win-back or introductory offer, or a Google Play base-plan offer) and writes its Adapty offer. The `--file` body has `offer_type`, `store_offer_id`, `title`, `reference_name` (App Store), optional `offer_id` (an Adapty offer to add this store to), the terms of the store and `rows`, one store price per region in the row shape of `product-prices set` (`region_code`, `app_store_currency`, `app_store_price`, `play_store_currency`, `play_store_price`; no price for a free offer). `app_store` terms: `offer_mode` (`free_trial`, `pay_as_you_go`, `pay_up_front`), `duration` (one period; for `pay_up_front` the whole offer; `three_days` to `one_year`, e.g. `one_month`), `number_of_periods` (above 1 only for pay as you go) and, for a win-back offer only, `win_back`: `paid_subscription_duration_in_months`, `time_since_last_subscribed_in_months` (`minimum`, `maximum`; Apple takes a minimum below the maximum and a maximum from 2 to 24 and refuses the push otherwise), optional `wait_between_offers_in_months`, `priority` (`high` / `normal`), `start_date` and optional `end_date` (`YYYY-MM-DD`). `play_store` terms: `phases` (one or two, each `type` `free` / `price` / `relative_discount`, `duration` as an ISO 8601 period such as `P1M`, `recurrence_count`, and `relative_discount` for that type, `0.5` is 50% off; a `price` phase takes the `play_store_price` of each row), `eligibility` (`new_customer` / `upgrade` / `developer_determined`) and optional `tags`. A row holds only the price and currency of the pushed store: a row taken from the price preview of `product-prices set` loses the other store's price and currency first (the preview error `terms_of_the_other_store`, exit 4). The app, the product and the store come only from `--app`, `--product` and `--store`; the file goes to the server as given, and a key the request does not take (`app_id`, `product_id` or `store` among them) is the server's request validation error, exit 4. Each App Store promotional offer needs a `reference_name` not used before, also not by a deleted offer: Apple keeps the name reserved and refuses the push, and the preview cannot see it. It always previews first: each region with its store price and App Store price point, the store offers with the same offer id or reference name, and the errors. A preview with errors exits 4 with the first error code (`price_is_not_a_price_point`, `offer_price_not_below_subscription_price`, `store_offer_has_other_terms`, ...) and pushes nothing; `--dry-run` prints the preview and pushes nothing. Then it asks: `--yes`, else exit 6 without a terminal. It pushes also when the store already has the equal offer: the answer counts it as `skipped`. The answer has `offer` (the Adapty offer, null when the store refused the offer or a failure row `deadline_exceeded` or `store_timeout` left it unfinished) and `store_result` (`created`, `skipped`, `failed`, `failures` with `region_code`, `error_code`, `message`); the App Store counts territories, Google Play counts the offer as one. `failed` above 0 prints the answer and exits 4 with the code of the first failure, with the answer and `error_code` in the `--json` output. Each push has a time limit on the server and the CLI does not retry: `deadline_exceeded` (not started in time) or `store_timeout` (no store answer in time) can come from any push, introductory, promotional, win-back or Google Play, either as a failure row (an introductory territory, a Google Play activate, or a create that reached its timeout), after which `offer` null does not mean that the store took nothing, or as a 424 refusal with nothing written (a read, or a write that cannot start). In both cases run the same command again with the same file, the same `store_offer_id` and `reference_name`, never new ones: it skips an equal offer, activates a Google Play draft and creates only what is missing. A win-back `end_date` is the first day on which the offer is no longer available. The push activates a Google Play offer at once, and an active Google Play offer cannot be deleted, only deactivated.

`product-offers price-points` prices an App Store offer before the push and writes nothing: the push takes only an exact Apple price point of each territory, so never guess a price and preview again. `--relative-price 0.5` takes half of the current subscription price of each territory as the target and, with no `--region`, prices every territory where the subscription has a price; `--region DE --price 4.99` takes the target in the App Store currency of the region; `--region JP --min-price 500 --max-price 900` lists every price point of the range. Each region gets the highest price point at or below its target (`price`), the next one above (`next_price`) and its `subscription_price`. The answer `rows` (`region_code`, `app_store_currency`, `app_store_price`) are push rows: put them into the push file as they are and preview the push once; the read does not check the offer price against the subscription price for the periods the offer pays for, the push preview does. `--billing-plan monthly` reads the prices of the monthly plan with a 12-month commitment. A region the push would refuse gets the push error code and no row (`invalid_region_code`, `duplicate_region`, `billing_plan_not_available`, `subscription_has_no_price_in_region`, `currency_mismatch`, `no_price_point_at_or_below` when the target is below the lowest price point, or `price_range_too_wide` for a range of more than 100 price points): the answer is printed whole and the command exits 4 with the first code. A read stopped by a time limit is a 424 `app_store_read_error`: run the same command again. `--file` sends a request body (`rows`, `relative_price`, `billing_plan_type`) as given instead of the flags.

`app_store.billing_plan_type` picks the billing plan of an App Store promotional, win-back or introductory offer: `monthly` is Apple's monthly plan with a 12-month commitment of a 1-year subscription; left out or `null` (the default) is the plan paid up front, the same request as before the field existed. Any other value (for example `upfront` or `MONTHLY`) is the server's request validation error, exit 4. Set up the monthly plan in App Store Connect first: the push does not create it, and Apple never sells it in the United States or Singapore. A `monthly` offer applies only where a paywall or flow puts the offer on the monthly plan row of the product. The CLI has no flag for it: the field goes to the preview and the push as given in the file.

An introductory offer (`offer_type` `introductory`, App Store only) has no `store_offer_id`, `reference_name` or `offer_id` (`offer_id` is the preview error `offer_id_not_allowed`); `app_store` has `offer_mode` (`free_trial`, `pay_as_you_go`, `pay_up_front`), `duration` and, for pay as you go, `number_of_periods`. `rows` may be empty only for a free trial: then the offer goes to every territory where the subscription has a price; a paid offer with no rows is `missing_offer_price`. The preview lists the introductory offers that have not ended in the planned territories, with their `region_code`; one with other terms is the preview error `introductory_offer_overlap`, an equal one is skipped. The store counts are territories. A territory not started in time is a failure row `deadline_exceeded`, one with no store answer in time is `store_timeout`, an Apple refusal is `create_introductory_offer_error`; each exits 4, and each failure row prints the server message as given. After `deadline_exceeded` or `store_timeout`, run the same command again with the same file: it creates only the territories that are not in the store yet and counts the others as skipped.

## Paywalls

| Command                              | Required flags                  |
|-------------------------------------|---------------------------------|
| `paywalls list`                      | `--app`; optional `--kind custom\|legacy_builder` (only paywalls of that kind) |
| `paywalls get <paywall_id>`          | `--app`                         |
| `paywalls create`                    | `--app`, `--title`, exactly one of `--products` (JSON list `[{"product_id": ...}]`, with optional `offer_id`, `fallback_offer_id`, `billing_plan_id`) and the deprecated `--product-id` (repeatable; no offer, no billing plan); optional `--remote-configs`, `--use-paywall-builder-v4`, `--screenshot-id`, `--builder-screenshot-id`, `--web-purchase-url` (`null` clears) |
| `paywalls update <paywall_id>`       | `--app`, then either `--file <path\|->` (the body of `paywalls get --json`) or every field flag: `--title`, `--products` (or the deprecated `--product-id`), `--remote-configs`, `--use-paywall-builder-v4`/`--no-use-paywall-builder-v4`, `--screenshot-id`, `--builder-screenshot-id`, `--web-purchase-url`. A missing field is refused (exit 2), never reset; `--file` and a field flag cannot be mixed; a write replaces the whole remote config list |
| `paywalls placements <paywall_id>`   | `--app` — lists placements that currently use this paywall (slim summary; no `audiences`) |
| `paywalls archive <paywall_id>`      | `--app`; `--yes`                |
| `paywalls restore <paywall_id>`      | `--app`; no `--yes`: it does not ask |

**`paywalls list` and `paywalls get` show the read-only `kind`**: `custom` when the paywall uses no legacy Paywall Builder, `legacy_builder` when it is set to use one. `kind` follows the builder setting, not a saved layout, and names no builder version. The server checks the `--kind` value and answers a wrong one with the valid ones. `update --file` sends `kind` as it is in the file and the server ignores it; an update sets the older builder flag to false, so a paywall with only the older builder flag shows `kind: custom` after it. Use `paywalls placements` for the placements that use a paywall now, and `paywalls metrics get` for its traffic in a period.

**Archive and restore.** `paywalls archive` moves a paywall to the archive and prints its id (`--json`: `{"id": "<paywall_id>", "deleted": true}`). The server refuses a paywall that a live placement, a live, draft or completed A/B test or an active flow uses: the error has the server message, and with `--json` it has the A/B tests and placements that use the paywall in `error.data` (`ab_tests`, `placements`). An A/B test entry has `ab_test_id`, `title` and `state`; a placement entry has its ids under `placement` (`placement.placement_id`, `placement.developer_id`). Remove the uses, then ask again. It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`. `paywalls restore` brings the paywall back and does not ask: it makes nothing unavailable. A paywall of an active flow is refused both ways.

## A/B tests

Regular paywall and flow tests, and crossplacement tests (`cross-ab-tests`: one test whose variants run on several placements at once; create, start, stop and results are in the dashboard). `ab-tests list` and `cross-ab-tests list` read one type per call: flow tests by default, `--type paywall` for paywall tests.

| Command                         | Required flags                                                                     |
|--------------------------------|-----------------------------------------------------------------------------------|
| `ab-tests list`                 | `--app`; optional `--type paywall\|flow`, `--state`, `--placement` and `--segment` (each may repeat), `--search` |
| `ab-tests get <ab_test_id>`     | `--app`                                                                            |
| `ab-tests create`               | `--app`, `--title`, `--placement`, exactly one of `--paywalls` / `--flows` (the kind must match the placement: a flow placement takes flow tests); optional `--goal`, `--segment` or `--all-users` (a planned audience; none = none planned) |
| `ab-tests update <ab_test_id>`  | the same as create, all sent again (`--placement` is required). A live or inactive test changes only title and goal: send the same arms, placement and audience again; a completed or archived test cannot change |
| `ab-tests start <ab_test_id>`   | `--app`, `--placement`, exactly one of `--segment` / `--all-users`; `--yes`. Only a draft starts: to run a test again, make a copy (get, then create) |
| `ab-tests stop <ab_test_id>`    | `--app`, exactly one of `--winner` / `--other` / `--no-content` (refused on All users); `--yes` |
| `ab-tests replace <ab_test_id>` | `--app`, `--title`, `--placement`, exactly one of `--paywalls` / `--flows` (the same number of variants as the live test); `--yes`; no audience flag |
| `ab-tests archive <ab_test_id>` | `--app`; `--yes`; an archived test gives an error                                  |
| `cross-ab-tests list`           | crossplacement tests, read-only: `--app`; the optional flags of `ab-tests list`. Each test with its placements and the weights of its variants |
| `cross-ab-tests get <ab_test_id>` | `--app`; what each variant shows on each placement. The id is also the `ab_test_id` of a `cross_ab_test` or `flow_cross_ab_test` audience of `placements get` |
| `ab-tests metrics list`         | `--app`, `--type paywall\|flow` (the stored type of the tests), `--ids <ab_test_id>,<ab_test_id>` (repeatable); a Total line for each test, from the test, then its arms; `--csv` |
| `ab-tests metrics get <ab_test_id>` | `--app`, `--type`; optional `--date-from` and `--date-to` (give both), `--date-type purchase_date\|profile_install_date`, `--granularity`, `--group-by country\|store`, `--filter key=value[,value]` (repeatable), `--timezone`, `--depth N`, `--csv`. A paywall test needs the range and the date type; a flow test with no date gives lifetime |
| `ab-tests metrics total <ab_test_id>` | `--app`, `--type`; each arm over the whole life of the test. Read the leader here |
| `ab-tests metrics values <ab_test_id>` | `--app`, `--type`; the filter keys and values that `metrics get --filter` takes |

**A/B test metrics** — weight, revenue, purchases, views, P2BB, the range and the p-value of each arm. Read-only. `--type` is required and must be the stored type of the test (`ab-tests get` shows it); the server refuses another (exit 4). The detail has no Total line; the list has one for each test.

- **P2BB** is the chance, in percent, that the arm is the best by revenue per viewer. It is empty (`—`; `null` in `--json`, an empty CSV cell) in two ways:
  - **on every arm**, and so is the p-value, when the arms are not compared. Any one of three reasons does it, so do not assume the first: fewer than two arms have viewers (a lone arm, as in a period or a filter where only one arm has rows, or no views on any arm); an arm has more payers than viewers (purchases counted while the view was never logged); or the model gave no number. Revenue per 1,000 viewers and its range are still there;
  - **on one arm only**, when that arm has no viewers: it is left out, its P2BB is empty (never 0) and its range is 0 / 0 / 0, while the other arms are compared among themselves. Such a test has three or more arms, so no arm has a p-value (`more_than_two_arms`).

  In a period all of this holds for each period on its own: an arm of a flow test with no views in that period, or of a paywall test with no views from the start of the window to the end of that period, is empty there, not 0. A P2BB of 0 is a real value, not "not computed". The same P2BB on every arm with viewers, with no purchase on any arm, is no result (nothing to tell apart).
- **Why a value is empty** is a code next to it: `probability_reason` next to `probability`, `p_value_reason` next to `p_value` (only where the answer has `p_value`). It is `null` when the value is there. `--json` and `--csv` (the last two columns) carry the code; the table marks the dash (`— [1]`) and explains each mark under the table. Read the code instead of guessing the reason:
  - P2BB: `no_views` (no arm has viewers), `one_viewed_arm` (only one arm has viewers, on every arm), `arm_without_views` (this arm has no viewers, so it is left out while the other arms are compared among themselves), `payers_exceed_viewers` (this arm has more payers than viewers, so no arm is compared), `other_arm_payers_exceed_viewers` (another arm has), `calculation_failed` (the model failed or gave no number);
  - p-value: `not_compared` (the arms are not compared: see the P2BB code), `more_than_two_arms` (three or more arms and no control arm), `no_conversion_rate` (this arm or the arm it is compared with has no conversion rate), `same_extreme_rate` (both arms converted at 0 % or both at 100 %);
  - any other code is "not computed": the server may add codes, so never fail on one.
- **The P2BB of a period** is a running total from the start of the window for a paywall test (it holds on days with no views), and the value of that period for a flow test. Take the leader only from `total` or `list`, never from a period.
- **The range** is the 99 % range of revenue per 1,000 unique viewers (low / mean / high). Revenue is net of refunds, for paywall and flow tests alike, so the mean can be below 0 (a period of refunds of earlier purchases). The range is always ordered and holds the mean. A payer is a user of the arm with at least 0.01 USD of revenue net of refunds:
  - 50 payers or more: the model's 99 % range, stretched to the mean when the mean falls outside it;
  - 1 to 49 payers: 0, the mean and two times the mean (for a negative mean: two times the mean, the mean and 0);
  - no payers: from 0 to the mean (0 / 0 / 0 with no revenue or no viewers; the mean, the mean and 0 for a negative mean).
- **The p-value** exists only for a flow test with exactly two arms.

```sh
adapty ab-tests metrics total TEST_UUID --app APP_UUID --type flow
adapty ab-tests metrics list --app APP_UUID --type paywall --ids TEST_UUID,TEST_UUID
adapty ab-tests metrics get TEST_UUID --app APP_UUID --type paywall --date-from 2026-09-01 --date-to 2026-10-21 --date-type purchase_date --granularity day
```

**Arms JSON** — `[{"paywall_id": "<id>", "weight": 50, "title": "A"}, ...]`, or the same with `flow_id` for `--flows`; `title` is optional. The server checks that the weights sum to 100 and the content rules, and the CLI shows its text.

**One-way actions** — `start`, `stop`, `replace` and `archive` change what real users see, or cannot be undone. In a terminal the CLI prints the effect and asks `Apply? [y/N]`; any answer but y or yes sends nothing (exit 1). With `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) with the effect in the message, unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`.

**A started test** — only a draft starts. `stop` makes the test completed. `archive` refuses a live test. `replace` needs a live test and gives a new test id.

## Hypotheses

The backlog of changes proposed per placement. A hypothesis is proposed, then accepted, tested in an A/B test and resolved won, lost or inconclusive; or dismissed.

| Command | Required flags |
|---|---|
| `hypotheses list` | `--app`; optional `--state`, `--phase`, `--placement`, `--type`, `--flow`, `--variant-flow`, `--segment`, `--parent` (each may repeat, any value matches), `--order-by` |
| `hypotheses get <hypothesis_id>` | `--app` |
| `hypotheses summary` | `--app`; open hypotheses (proposed and accepted) per placement, by phase |
| `hypotheses by-ab-test <ab_test_id>` | `--app`; an empty list when the test is linked to none, `ab_test_not_found` for an unknown test |
| `hypotheses create` | `--app`, `--file PATH\|-` (one create body, an array, or `{"hypotheses": [...]}`, one placement); optional `--force` |
| `hypotheses accept <hypothesis_id>` | `--app`; optional `--variant-flow`, `--placement-audience` (required for an audience hypothesis; with `--variant-flow` for a flow hypothesis shipped without a test), `--product HYPOTHESIS_PRODUCT_ID=PRODUCT_ID` (repeatable) |
| `hypotheses link <hypothesis_id>` | `--app`, `--ab-test` |
| `hypotheses resolve <hypothesis_id>` | `--app`, `--result won\|lost\|inconclusive`; asks first, `--yes` when piped or `--json` |
| `hypotheses reresolve <hypothesis_id>` | `--app`, `--result`; only over a verdict an A/B test gave; asks first, `--yes` when piped or `--json` |
| `hypotheses dismiss <hypothesis_id>` | `--app`; optional `--reason`, kept as `dismiss_reason` until `restore` |
| `hypotheses unaccept\|restore\|unlink <hypothesis_id>` | `--app` |

**Allowed actions** — every hypothesis carries `allowed_actions`, the actions the server accepts for it now. Read it before an action. An action whose end state the row already has returns the row unchanged, exit 0: `accept` again with the same arguments, `unaccept` or `restore` on a proposed row, `unlink` on an accepted row with no test, `dismiss` on a dismissed row without `--reason` or with the stored one (another reason is a `hypothesis_state_conflict`). Only an action that would change the row and is not in `allowed_actions` fails with `hypothesis_state_conflict` (exit 4); its message lists the actions the row allows. On a legacy row, any action but `dismiss` and `restore` fails with `hypothesis_is_legacy`. `reorder` is the dashboard's and has no command.

**Create** — the body is the server's, in snake_case; it refuses a key it does not know:

```json
{
  "placement_id": "PLACEMENT_UUID",
  "subject": { "type": "flow", "flow_id": "FLOW_UUID" },
  "type": "adapty:flow_design",
  "title": "Plans before the trial screen",
  "rationale": "Most users leave before they see a price",
  "action": "Move the plans screen in front of the trial screen",
  "expected": { "metric": "arpu", "low_pct": 4, "high_pct": 12 }
}
```

`placement_id`, `subject`, `type` and `title` are required. `subject` is `{"type": "flow", "flow_id"}`, `{"type": "flow_screen", "flow_id", "flow_screen_id"}` (both may add `flow_version_id` to pin the version) or `{"type": "audience", "segment_id"}`; the flow must be published and served on the placement, and `flow_screen_id` is a screen id from `adapty flows config get`. `type` is `namespace:name` in lowercase: the `adapty` namespace is a closed list (`adapty:flow_design` for a flow or a screen, `adapty:audience_split` for an audience, product changes of a screen such as `adapty:price_change`, which need `products`; a refused type answers with the allowed ones), any other namespace is your own. Optional:

- `hypothesis_id`: a UUID; the CLI makes one when it is missing.
- `rationale`, `action`, `media_url`: strings.
- `metrics_impact`: an array of `arpu`, `cr_to_purchase`, `ltv`, `cr_to_paid`, `cr_to_trial`, `refund_rate`, `day_1_retention`, each at most once.
- `examples`: an array of strings.
- `expected`: `{metric, low_pct, high_pct, evidence_text}`. `metric` takes the values of `metrics_impact`; `metric`, `low_pct` and `high_pct` come together or not at all, and `low_pct` is not above `high_pct`.
- `products` (a `flow_screen` hypothesis only): items `{duration_type, product_id, originated_from_product_id, trial_duration, country, store_product_id}`, only `duration_type` required; `store_product_id` only on a trial or price change type, or your own namespace. `duration_type` is `weekly`, `monthly`, `two_months`, `trimonthly`, `semiannual`, `annual`, `lifetime`, `consumable`, `nonsubscriptions` or `uncategorised`; `trial_duration` is in days.
- `parent_hypothesis_id`: the hypothesis this one follows up; it must be won, lost, inconclusive or applied.
- `force`: as `--force`, for this item.

An item without `hypothesis_id` gets a new one, printed to stderr before the request: if the answer is lost, put it into the body as `hypothesis_id` and resend; the same payload under the same id returns the stored row (status 200) instead of creating a second one, and a different payload under that id is `hypothesis_payload_conflict`. `--json` prints `{data: [{hypothesis_id, status, data}]}`, status 201 created now, 200 already stored. An error names an item from 1 (`item 2, title: ...`), or no item for a file of one; `errors` in `--json` keeps the server keys, which count from 0 (`hypotheses.1.title`). A position inside an item still counts from 0 (`item 2, products.0.duration_type`). An open hypothesis (proposed or accepted) with the same placement, subject and type is refused (`hypothesis_duplicate`) unless `--force` is given; with `--force`, a rerun of a body without `hypothesis_id` creates one more copy. All items are created together or not at all.

**After create** — A hypothesis cannot be edited after create: dismiss it and create a new one. The variant flow is set when a proposed hypothesis is accepted (`--variant-flow`); left out, the first A/B test linked sets it from its arms. To change it, `unaccept` and accept again: a test linked later must compare the flow with that variant. `restore` brings a dismissed hypothesis back as proposed, without its earlier accept, variant or dismiss reason. `resolve` and `reresolve` give a verdict that no command changes afterwards, so they ask first; pass `--yes` when the output is piped or `--json` is used (without it they exit 6 and send nothing).

**Terms**

- **State and phase**: the state is what was decided (`proposed`, `accepted`, `dismissed`, `won`, `lost`, `inconclusive`). The phase is the same, except that an accepted hypothesis follows its A/B test (`test_draft`, `testing`, `ended`) or is `applied`: accepted with `--placement-audience`, the change already live without a test.
- **Need attention**: an A/B test still in draft, a product the store rejected or wants action on, or a suggested result to confirm. The default order (`position`) lists these first.
- **Legacy**: a hypothesis about a paywall, from before flows; only `dismiss` and `restore` apply.
- **Projected**: a hypothesis of another placement, listed under `--placement` because that placement serves its flow.
- **Stale**: an open flow hypothesis whose flow changed since it was written (`stale`), was deleted, has no published version or left the placement.
- **Suggested result**: the verdict the winner points to when the test had already stopped with a winner before it was linked (a test that stops with a winner while linked resolves the hypothesis itself); `resolve` confirms it.
- **Judged by**: who gave the verdict, the A/B test or the user.

**From hypothesis to A/B test** — accept the flow hypothesis, create the test with `ab-tests create` (on the same placement, its arms the current flow and the variant), then `hypotheses link --ab-test`. When the test stops with a winner, the hypothesis is resolved won or lost; `reresolve` overrides that verdict. Stopping without a winner leaves it accepted in phase `ended`, for `resolve`. A flow hypothesis already shipped without a test is accepted with `--variant-flow` and `--placement-audience`: the audience shows that flow and has exactly the hypothesis segment, or is the All users audience when the hypothesis has none; the hypothesis is `applied`, never linked to a test, and resolved by the user. `--placement-audience` takes the `placement_audience_id` of an audience in `adapty placements get`.

**Disabled** — when hypotheses are not enabled for the account, every command fails with `hypotheses_disabled` (exit 4).

## Placements

| Command                           | Required flags                                    |
|----------------------------------|--------------------------------------------------|
| `placements list`                 | `--app`; optional `--type paywall\|flow\|onboarding` (only placements of that type) |
| `placements get <placement_id>`   | `--app`                                           |
| `placements create`               | `--app`, `--title`, `--developer-id`, exactly one of `--audiences` or `--paywall-id` (deprecated) |
| `placements update <placement_id>` | `--app`, `--title`, `--developer-id`, exactly one of `--audiences` or `--paywall-id` (deprecated) |
| `placements delete <placement_id>` | `--app`; `--yes`                                  |

**Delete.** `placements delete` deletes a placement for good and prints its id (`--json`: `{"id": "<placement_id>", "deleted": true}`). The SDK stops returning it: an app version that requests it by its developer ID gets an error or its fallback, and SDK answers can stay in caches for up to 20 minutes. Delete a placement only after the person says that no released app version requests it. The server refuses a placement with a cross-placement A/B test. It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`.

**`--audiences` JSON shape** — array of entries, each with an explicit `content_type`:
- Paywall: `{content_type: "paywall", segment_ids: string[], paywall_id: string, priority: number}`
- Flow: `{content_type: "flow", segment_ids: string[], flow_id: string, priority: number}` (the flow must be published)
- A/B test: `{content_type: "ab_test" | "flow_ab_test", ab_test_id: string, segment_ids: string[], priority: number}` (`ab_test_title` is read-only: the API ignores it on a write)
- Crossplacement A/B test: `{content_type: "cross_ab_test" | "flow_cross_ab_test", ab_test_id: string, ...}` — read-only: the API ignores these entries on a write and keeps the stored ones
- A placement holds paywall and `ab_test`/`cross_ab_test` entries, or flow and `flow_ab_test`/`flow_cross_ab_test` entries, not both families.
- An entry kind that the CLI does not know is refused with "this CLI does not know this audience kind; update the CLI". Do not delete such an entry to get past the error: a write without a running test's entry stops that test.
- Default audience uses `segment_ids: []` and must have max priority (last evaluated). Exactly one default required.
- `segment_ids` capped at length 0 or 1 (UI/API convention; legacy multi-segment data is read-only).
- `priority` is 0-based, unique per placement.

Example:
```sh
adapty placements update <id> --app <APP> --title "Default" --developer-id default \
  --audiences '[{"content_type":"paywall","segment_ids":["<SEG_VIP>"],"paywall_id":"<PW_VIP>","priority":0},{"content_type":"paywall","segment_ids":[],"paywall_id":"<PW_DEFAULT>","priority":1}]'
```

**A/B tests on a write** — `placements get` shows the audience of a running test as an `ab_test` or `flow_ab_test` entry. Write that entry back unchanged (same `ab_test_id`, same `segment_ids`) to keep the test running. A write that removes or replaces an A/B test entry (also with `--paywall-id`, which replaces all audiences) stops that test with no winner; a write that puts a test id on an audience starts that test there, and a write that moves a test entry to other segments starts it again with a new start time. A write that only changes priorities keeps the test. The CLI does not check this: confirm with the person before such a write. Crossplacement entries are ignored on a write. To start, stop, replace or archive a test, use the `ab-tests` commands above: they ask before the change.

**`--paywall-id` is deprecated.** CLI sends it as `paywall_id` in the request body unchanged; server translates it into a single default audience. CLI emits stderr warnings:
- Always: `--paywall-id is deprecated. Use --audiences instead.`
- On `update` only (additional): `--paywall-id will rewrite all audiences on this placement.` — full replace; segment-specific paywalls are dropped (server-side).

**`placements list` and `placements get` show the placement `type`** (`paywall`, `flow` or `onboarding`). `--json` has `null` for a placement without a type; the table leaves an empty value out.

**`placements get` response shape** — returns `audiences[]` (no top-level `paywall_id`). To get the default paywall, read the `paywall` entry with `segment_ids: []`; the default audience may run an A/B test instead (an `ab_test` entry).

**Workflow — swap a paywall across placements:**
1. `paywalls placements <PAYWALL_ID> --app <APP>` → list affected placements.
2. For each: `placements get <ID> --app <APP> --json` → read full `audiences[]`.
3. Mutate the matching `paywall` entries client-side; keep every other entry (A/B test and crossplacement entries too) unchanged.
4. `placements update <ID> --app <APP> --title ... --developer-id ... --audiences '...'` → write back.

## Flow, paywall and placement metrics

The numbers of the dashboard metrics page of a flow, a paywall and a flow or paywall placement. Read-only; the Developer API gives the
dashboard's tree and the CLI prints it. Every node and every row of a flow or flow placement has the same 27 metrics (`views`, `purchases`,
`trials`, `revenue` and 23 more); a paywall or paywall placement has 21 (the same names, without the flow-only ones; `in_current_state` is a flag). "No data" is `0`, never `null`, and a rate can be above 100, as on the dashboard.

| Command | Required flags / notes |
|---------|------------------------|
| `flows metrics list` | `--app`, `--ids <flow_id>,<flow_id>` (repeatable); one lifetime row for each flow; `--csv` |
| `flows metrics get <flow_id>` | `--app`, `--date-from` and `--date-to` (give both), `--date-type purchase_date\|profile_install_date` (no default); `--based-on placement\|audience` (no default), `--granularity day\|week\|month\|quarter\|year`, `--filter key=value[,value]` (repeatable), `--timezone`, `--depth N`, `--csv` |
| `flows metrics values <flow_id>` | `--app`; the filter keys and values that `get --filter` takes |
| `paywalls metrics list` | `--app`, `--ids <paywall_id>,<paywall_id>` (repeatable); one lifetime row for each paywall; `--csv` |
| `paywalls metrics get <paywall_id>` | `--app`, `--date-from` and `--date-to` (the server needs a range), `--date-type purchase_date\|profile_install_date` (no default); `--based-on placement\|audience` (no default), `--group-by product\|store\|country`, `--granularity day\|week\|month\|quarter\|year`, `--filter key=value[,value]` (repeatable), `--timezone`, `--depth N`, `--csv` |
| `paywalls metrics values <paywall_id>` | `--app`; the filter keys and values that `get --filter` takes |
| `placements metrics list` | `--app`, `--type flow\|paywall`, `--ids <placement_id>,<placement_id>` (repeatable); one lifetime row for each placement; `--csv` |
| `placements metrics get <placement_id>` | `--app`, `--type flow\|paywall`; the flags of `flows metrics get` (flow: `--date-from`, `--date-to` and `--date-type` only together; paywall: a range and `--date-type` are needed), with `--based-on audience\|flow\|placement` for a flow placement or `audience\|paywall` for a paywall placement (required), and `--group-by country\|store` (flow) or `product\|store\|country` (paywall) |
| `placements metrics values <placement_id>` | `--app`, `--type flow\|paywall` |

```sh
adapty placements list --app APP_UUID --type flow
adapty flows metrics values FLOW_UUID --app APP_UUID
adapty flows metrics get FLOW_UUID --app APP_UUID --date-from 2026-09-01 --date-to 2026-10-21 --based-on placement --filter country=US
adapty placements metrics get PLACEMENT_UUID --app APP_UUID --type flow --based-on flow --group-by store --json
adapty paywalls metrics get PAYWALL_UUID --app APP_UUID --date-from 2026-09-01 --date-to 2026-10-21 --date-type purchase_date --based-on placement
adapty placements metrics get PLACEMENT_UUID --app APP_UUID --type paywall --date-from 2026-09-01 --date-to 2026-10-21 --date-type purchase_date --based-on audience
```

- **Output.** `get` prints a `Total` line (views, purchases, trials, revenue), then the first level of the tree under
  it; `--depth N` shows N levels, and the points of a period (`--granularity`) come right under their node.
  `--json` prints the whole answer unchanged; `--csv` prints one row for each node of the whole tree
  (`path,level,title`, then the numeric metrics; the `level` cell is `root` on the first row and empty for a node of a paywall tree, which has no `level`). `--csv` and `--json` cannot be used together.
- **Filters.** Read `values` first: the top value of each group is the key, the leaves are its values.
  `--filter country=US,DE` (or the same key twice) keeps any of them; `\,` is a comma inside a value; different
  keys combine.
- **The server owns the value lists.** A wrong `--based-on`, `--date-type`, `--granularity`, `--group-by` or
  `--type` comes back as exit 4 with the valid values; the CLI does not check them.
- **`--type`.** The placement commands need the placement type, as `placements list` shows it, and refuse a
  placement of another type.
- **`--based-on`.** Every `get` command needs it: there is no default. Without it the CLI exits 2 and sends no request.
- **Dates.** A flow or a paywall needs `--date-type` (no default; without it the CLI exits 2); a flow also needs
  `--date-from` and `--date-to`, a paywall and a paywall placement need them too (the server's 400 without them, exit 4).
  A flow placement takes the range and `--date-type` only together; neither gives lifetime. One without the other is
  the server's 400 (exit 4).
- **Not yours.** A flow, paywall or placement of another app answers 404 (exit 4), also inside a `list`.
- **A/B arms in a placement** (`placements metrics get`, in `--json` only: the table and `--csv` show none of it). An empty value is `null`, never 0, and the code next to it says why (`null` while the value is a number; a code not named here means "not computed"):
  - a **flow placement** has, on every variation (also the variations of a test inside a flow cross A/B test), `weight`, the range (`low_boundary`, `average_per_1000`, `upper_boundary`), `probability` (P2BB) with `probability_reason` and `p_value` with `p_value_reason`. The codes and the rules are those of **A/B test metrics** above. A flow shown alone (no A/B test, `weight` `null`) has a `null` P2BB, a `null` `p_value` and both reasons `null`: it is compared with nothing;
  - a **paywall placement** has them only on a variant of a cross A/B test (the `items` of a `content_type: "cross_ab_test"` node): `weight`, the range, `probability` with `probability_reason`, and `predicted_probability` (the P2BB the revenue prediction gives the variant) with `predicted_probability_reason`. An arm of a regular paywall A/B test has only its `weight`: no P2BB;
  - `predicted_probability_reason`: `nothing_to_compare` (no arm of the test has a P2BB), `trials_active` (more than 20 % of the trials of the test are still active), `no_purchases` (no purchases to predict from), `unavailable` (the prediction could not be computed), `not_certain` (the prediction is not certain enough to show), `arm_without_purchases` (the prediction of the test is certain and this variant has no purchases in it).
- **Time zone.** `get` takes `--timezone` (an IANA name such as `Europe/Berlin`) for the period points.
- **Never published.** A flow whose `published_flow_version_id` is `null` (`flows get`) has no data: `flows metrics get`
  and `flows metrics list` keep the numbers (zeros) and add "No data: the flow was never published." (`note:
  "never_published"` on the answer or on the row of that flow in `--json`; on stderr with `--csv`). A flow that cannot
  be read gets no note.
  The revenue of one flow is `analytics chart --chart revenue --filter flow_id=<flow_id>`; a flow with no purchases
  gives 0 for the period.

## Flow screen funnel

On which screen the users of a flow leave it: the funnel of one flow version, as the Funnel tab of the dashboard shows
it. Read-only; one funnel is one flow version, never all versions.

| Command | Required flags / notes |
|---------|------------------------|
| `flows funnel get <flow_id>` | `--app`, `--date-from`, `--date-to`, `--date-type purchase_date\|profile_install_date` (all required, no default); `--flow-version-id` (a version ID; the published version when omitted), `--filter key=value[,value]` (repeatable), `--answer <fact_key>=<value>[,<value>]` (repeatable), `--split-by-answer <fact_key>`, `--timezone`, `--csv` (not with `--split-by-answer`) |
| `flows funnel values <flow_id>` | `--app`; the filter keys and values that `get --filter` takes (`platform`, `subscription_state` and the keys the app has data for) |

```sh
adapty flows funnel values FLOW_UUID --app APP_UUID
adapty flows funnel get FLOW_UUID --app APP_UUID --date-from 2026-09-01 --date-to 2026-10-21 --date-type purchase_date --json
adapty flows funnel get FLOW_UUID --app APP_UUID --date-from 2026-09-01 --date-to 2026-10-21 --date-type profile_install_date --filter platform=iOS
```

- **Output.** `get` prints the summary (entered, completed, drop rate, revenue), then a row for each step (reached,
  completed, drop rate, revenue) and the screens under a step that has more than one. `—` is a value that does not
  apply (the revenue of an onboarding screen, a rate with nothing to divide); it is not 0. `--json` prints the whole
  answer unchanged (`data` with `summary`, `steps[].screens[]` and `version_screens[]`, `meta: null`); `--csv` prints
  the CSV that the dashboard downloads (the total row first), written by the server. `--csv` and
  `--json` cannot be used together.
- **Dates.** `--date-type purchase_date` counts the users whose flow session started in the period;
  `profile_install_date` counts the profiles installed in the period. Without `--date-type`, `--date-from` or
  `--date-to` the CLI exits 2 and sends no request. `--timezone` (an IANA name) sets the time zone of the days.
- **Version.** Without `--flow-version-id` the answer is the published version, and says which (`version`,
  `flow_version_id`). `flows versions list` gives the version IDs.
- **Errors.** A flow with no published version (and no `--flow-version-id`) is a 400; an unknown flow, a flow of
  another app and a version of another flow are a 404. Each exits 4 with the route's text.
- **By answer.** `--answer` keeps the users whose answers match and `--split-by-answer` shows the funnel once more for
  each answer to one choice or toggle question; see [Flow quiz answers](#flow-quiz-answers). With the split, the
  table is what each segment bought (users, CR purchases, CR trials, ARPU, revenue; `All users` first) and, per step,
  the users of each segment who reached it and its drop rate there (two columns per segment, so a question with many
  answers makes a wide table: read `--json`); `--json` adds `group_by_fact`, `group_by_question`, `fact_segments[]` (each with `value`, `title`,
  `summary`, `steps`, `outcome`) and `outcome`. `--csv` is the whole funnel only, so it does not go with `--split-by-answer`.

## Flow quiz answers

How the users of a flow answered its quiz questions (single choice, multi choice, toggle, Number Picker), as the
Answers tab of the dashboard shows it: per question who reached it, answered it, left the default or skipped it, and per
answer its users, share and conversions. Read-only; one report is one flow version. The full agent guide, with how a
flow starts collecting answers, is `docs/agent/flow-answers.md` in the adapty-cli repository.

| Command | Required flags / notes |
|---------|------------------------|
| `flows answers catalog <flow_id>` | `--app`; optional `--flow-version-id` (the published version when omitted). The questions of the version: `fact_key`, type, title, screen, options, whether each is counted (`tracked`, `untracked_reason`) |
| `flows answers get <flow_id>` | `--app`, `--date-from`, `--date-to`, `--date-type purchase_date\|profile_install_date` (all required, no default); `--flow-version-id`, `--filter key=value[,value]` (repeatable; the keys of `flows funnel values`), `--answer <fact_key>=<value>[,<value>]` (repeatable), `--timezone` |

```sh
adapty flows answers catalog FLOW_UUID --app APP_UUID --json
adapty flows answers get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date
adapty flows answers get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date --answer 'flow_answer:FLOW_UUID:goal=lose_weight'
adapty flows funnel get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date --split-by-answer 'flow_answer:FLOW_UUID:plan'
```

- **Catalog first.** A question is named by its `fact_key` (`flow_answer:<flow_id>:<question_id>`). Take it from
  `flows answers catalog --json` of the same version (the same `--flow-version-id`, or none); never build one. A
  question that the catalog does not list has it in `questions[].fact_key` of `flows answers get --json` without
  `--answer`. The values `--answer` takes: an option `id` of the catalog, `true` / `false` for a toggle (On / Off in the
  tables), a number as text (`34`, `12.5`) for a Number Picker.
- **`--answer`.** `--answer <fact_key>=<value>[,<value>]` keeps the users whose latest answer in the version is any of
  the values (OR); several `--answer` flags must all match (AND); the same key twice keeps all its values. Up to 10
  questions. It narrows the whole report, and also the filtered question's own card. With `--answer` the report adds
  `baseline` (the same figures for all users), shown as `Share (all)` beside each answer.
- **Output.** `get` prints the users who entered, then for each question its counts (saw the screen, or saw the
  question when `reach_basis` is `question`; answered, left the default, skipped, response rate), what its respondents bought, and a table of its answers (users, share, CR
  purchases, CR trials, ARPU, revenue). A multi choice user counts in each chosen answer, so the shares can add up to
  more than 100%. `--json` is the answer unchanged, with every field; there is no `--csv`. `—` (null in `--json`) is a rate with nothing to divide, never 0.
- **Collecting.** A flow collects answers only with `analytics.collectAnswers: true` in the draft's `shared_config`,
  and only from the next published version on (`flows draft get --json`, edit, `flows draft update`, `flows publish`;
  ask the user first). Every choice, toggle and Number Picker question then counts, unless its `analytics.track` is
  `false`: on the selectable group (`layouts[].config.screens[].selectableGroups[].analytics`) or on the Number
  Picker's `props.analytics` (`wheel-range-picker`); `analytics.title` names the question in the catalog. Keep a
  question's settings the same in every layout. Steps and the reasons a question is not counted:
  `docs/agent/flow-answers.md`.
- **Not counted.** A question with `tracked: false` sends no answers; `untracked_reason` says why
  (`flow_collection_off`: the flow does not collect answers; `disabled_by_author`: the question is switched off;
  `ineligible_duplicate_ids`, `ineligible_empty_ids`, `ineligible_other`: its ids cannot be counted; the meanings are in
  the agent guide). `has_catalog: false`: the version has no catalog; `collect_answers` tells nothing then,
  and `get` still lists its answered questions.
- **Refusals** (exit 4). The server refuses a key that is not a counted question of the version, and a split by a
  number question; the text names the flag, the key and the next step. With two or more refused keys the code is
  `base_error`: read `errors` in `--json` (`fact_filters.<i>.fact_key` is the i-th distinct key of the `--answer` flags,
  from 0; `group_by_fact` the split), never only `error_code`. Each code: "Refusals" in the agent guide.
- **Rate limits.** 25 calls per 10 seconds per app, one counter for `flows answers catalog` and `get`, another for
  `flows funnel get` and `values`; a throttled call exits 4 (`throttled`). Run the calls one
  after another, with no retry loop: wait the seconds the text names, then run the command once more.

## Flow version history

The versions of a flow, as the version history of the flow builder shows them: the draft (the current version while
it is not published), the live version and the versions before them (`previous`). A flow has one draft or none.

| Command | Required flags / notes |
|---------|------------------------|
| `flows versions list <flow_id>` | `--app`; optional `--search` (part of a title, any case; an unnamed version is "Version N") |
| `flows versions get <flow_id> <version_id>` | `--app`; optional `--output <file>` (writes the version as JSON; an existing file only with a yes or `--yes`) |
| `flows versions preview <flow_id> <version_id>` | `--app`; prints the link that opens the version on a test device |
| `flows versions rename <flow_id> <version_id>` | `--app`, `--name` (`""` gives the "Version N" title again) |
| `flows versions restore <flow_id> <version_id>` | `--app`; when the flow has a draft: a yes at the terminal, or `--yes` with `--expected-updated-at` |
| `flows duplicate <flow_id>` | `--app`; optional `--version <version_id>` (the current version when omitted); optional `--to-app <app_id>` (another app of the same company, not with `--version`): a new unpublished flow there, with the checklist |

```sh
adapty flows versions list FLOW_UUID --app APP_UUID --json
adapty flows versions get FLOW_UUID VERSION_UUID --app APP_UUID --output version.json
adapty flows versions restore FLOW_UUID VERSION_UUID --app APP_UUID --yes --expected-updated-at 1794219300000
adapty flows duplicate FLOW_UUID --app APP_UUID --version VERSION_UUID
adapty flows duplicate FLOW_UUID --app SOURCE_APP_UUID --to-app TARGET_APP_UUID --json
```

- **Rows.** `list` gives every version in one answer (no pages), newest first: `title`, `state` (`draft`, `live`, `previous`), `publication_status`,
  `published_at`, `created_at`, `updated_at` (milliseconds: the token of a restore), `last_edited_by`. The table
  dates the draft by `created_at` and a live or previous version by `published_at`, else `created_at`; only the
  draft is marked "Publishing…" or "Publish failed". Before the first publish the table says "History will appear
  after the first publish." with the draft under it; `--json` gives the rows as they are.
- **View.** `get` changes nothing. `--json` and `--output` have the whole version: the configs, every layout, the
  remote configs, the paywalls and `preview_url`.
- **Restore.** It never publishes: the publish stays the user's decision. With no draft it makes a new draft and asks
  nothing. With a draft it replaces the draft (the same id and name, the content of the version), so it asks first,
  naming the draft, its last change and its editor. Ask the user before you pass `--yes`, and offer `flows duplicate`
  of the draft first: a replaced draft does not come back. With `--yes` and a draft, `--expected-updated-at` is
  required (exit 6 without it): take the `updated_at` of your last read of the flow (`list --json`, `flows draft get
  --json` and `flows config get --json` give the same one). With `--json` or no terminal and no `--yes` it exits 6
  `confirm_required`, sends nothing, and the message gives the `--yes --expected-updated-at <ms>` to re-run with. A
  version that is not in the list is sent with nothing to ask: the server answers `flow_version_not_found`.
- **Duplicate.** A new flow "<name>_copy" with one unpublished draft; the source flow does not change. It works
  while the source publishes.
- **Copy to another app.** `flows duplicate --to-app` makes a new unpublished flow with the source name in another app
  of the same company, from the current version (`--version` is refused with it); the source flow does not change. `--json` gives `flow_id`, `name`,
  `target_app_id` and `checklist` (items with `kind` and `message`: `products_removed`, `font_replaced`,
  `font_not_in_source_app`, `font_import_failed`, `fonts_to_bundle`): show each item to the user before a publish.
  The copy registers the custom fonts of the flow in the target app or reuses the ones there (`fonts list --app <target
  app>` shows them); a font named by a `font_replaced`, `font_not_in_source_app` or `font_import_failed` item uses the
  system font in the copy: upload that font to the target app or select another one.
  Each call makes one more flow. After a network error (exit 5) the copy can exist: check
  `flows list --app <target app>` before you run it again.
  Errors: `target_app_not_available` (no access to the app, or an app of another company), `target_app_is_source_app`
  (use `flows duplicate` with no `--to-app`; the `hint` says so).
- **Dashboard words.** "Duplicate as draft" is `restore`; "Duplicate as new flow" and "Duplicate flow" are
  `duplicate`; "Duplicate to another app" is `duplicate --to-app`.
- **Errors** (exit 4, the server text, then the next step): `flow_config_conflict` (somebody changed the flow
  after your read: read it again and retry with that `updated_at`), `flow_publishing` (wait until the publish ends),
  `flow_archived` (bring the flow back with `flows restore` first; list and view still work), `flow_draft_exists`,
  `flow_version_already_draft`, `flow_version_products_deleted`, `flow_version_not_found`, `flow_not_found`. In
  `--json` the error has `error_code` and, for the first three and `target_app_is_source_app`, `hint`.

## Flow config validate

| Command | Required flags |
|---------|----------------|
| `flows config validate <flow_id>` | `--app`, `--config <json>` or `--config-file <path>` (`-` for stdin) |

```sh
adapty flows config validate FLOW_UUID --app APP_UUID --config-file config.json --json
```

It checks whether a config can be published and saves nothing. The answer is `valid`, `issues` and `warnings`; the
command exits 1 when `valid` is false.

- **`issues`** holds only the errors that block publishing (`severity` `error`), so it is empty exactly when `valid`
  is true. Fix them before `flows config update` and `flows publish`.
- **`warnings`** (`severity` `warning`) never change `valid`. First the transformer's warnings, for a rejected config
  as for an accepted one (for a rejected config, those on the parts it read before it stopped), then the values the
  Flow Builder schema does not allow (`schema_*` codes). Each entry has `message` and, when the transformer reports
  them, `code` and `path`. Two codes are about element props the Builder schema does not declare:
  - `dropped_unknown_prop`: a prop the element does not have and that draws nothing, often a typo (the message names
    a close known prop when there is one). The published config leaves it out.
  - `deprecated_prop_still_drawn`: a prop the schema does not declare that the device still draws for now. The Flow
    Builder keeps it in the flow as it is, so removing the key may change the published look: ask the user before you
    remove it.

## Flow draft and layouts

A flow can have several layouts (Phone, Tablet, custom widths, also split into iOS and Android). `flows config get`
and `update` read and write the shared content and the default layout only. The draft commands read and write every
layout.

| Command | Required flags / notes |
|---------|------------------------|
| `flows draft get <flow_id>` | `--app`; the table of layouts; `--json` the whole draft (the file that `update` takes) |
| `flows draft update <flow_id>` | `--app`, `--file <path>` (or `-` for stdin); asks first, `--yes` to skip the question |
| `flows layouts list <flow_id>` | `--app`; the same table; `--json` the layouts of the draft read |
| `flows layouts add <flow_id>` | `--app`, `--device phone\|tablet\|custom`; optional `--platform universal\|ios\|android` (default `universal`), `--size small\|large` (phone or tablet), `--min-width <n>` (required with `custom`, not allowed otherwise), `--name` (default: the Flow Builder name, such as `Tablet`, `iOS Tablet`, `Phone Large`), `--copy-of <layout_id>` (default: the default layout) |
| `flows layouts delete <flow_id> <layout_id>` | `--app`; asks first, `--yes` to skip the question |

```sh
adapty flows draft get FLOW_UUID --app APP_UUID --json > draft.json
adapty flows draft update FLOW_UUID --app APP_UUID --file draft.json --yes
adapty flows layouts add FLOW_UUID --app APP_UUID --device tablet
adapty flows layouts add FLOW_UUID --app APP_UUID --device custom --min-width 600 --platform ios --name "iPad mini"
adapty flows layouts delete FLOW_UUID LAYOUT_UUID --app APP_UUID --yes
```

- **Read.** `--json` has `flow_version_id`, `version`, `state` (`draft`, or `live` when the flow has no draft),
  `updated_at` (the token of the next write), `shared_config` (each key, null when unset), `layouts` (the default
  first; each with `flow_version_layout_id`, `is_default`, `breakpoint` {`name`, `platform`, `device`, `minWidth`,
  `size`, and any other key, which is kept} or null on a one-layout flow of the old builder, `config` with `screens`
  and `_meta`, and a read-only `updated_at`) and `remote_configs`.
- **Write the whole draft.** Edit the `draft get --json` output and send it with `draft update --file`: the CLI sends
  its `updated_at` as `expected_updated_at` and drops the read-only keys. Each stored layout stays in `layouts` or goes
  into `deleted_layout_ids`; the server refuses a write that leaves one out (`flow_draft_layouts_missing`). The
  `remote_configs` of the file replace the stored list: a remote config that the file leaves out is deleted. A new layout
  has no `flow_version_layout_id` and has `is_default`, `breakpoint` and either `config` or `copy_of` (the id of a
  layout of the same write, whose screens it gets). To rename a layout, change only `breakpoint.name`.
- **Questions.** `draft update` and `layouts delete` ask first; with `--json` or no terminal and no `--yes` they exit
  6 `confirm_required` and send nothing. Ask the user before you pass `--yes`: a deleted layout does not come back.
  `layouts add` does not ask.
- **Quiz answers.** `shared_config.analytics.collectAnswers` and the per-question `analytics` keys turn the collection
  of answers on and off: see [Flow quiz answers](#flow-quiz-answers).
- **A flow with no draft.** The first write makes a draft from the live version, and every layout gets a new id:
  `layout_id_map` in the answer maps each id that you sent to the new one. Nothing is published.
- **Conflicts.** A change of the draft after your read (the Flow Builder, a `flows config update`, another draft
  write) gives `flow_config_conflict` (exit 4) and writes nothing. Read the draft again and apply your change again;
  `layouts add` and `delete` read the draft again when you run them again. The CLI never sends a write twice.
- **Errors** (exit 4; the text names each layout as `Layout <index> "<name>" (<id>)` and the `Code:` line gives the
  code; in `--json` the code is `error_code` and the fields are in `errors`). The whole draft: `flow_draft_layouts_missing`,
  `flow_draft_layout_id_repeated`, `flow_draft_layout_kept_and_deleted`, `flow_draft_shared_config_keys_required`,
  `flow_draft_shared_config_key_unknown`. One layout: `flow_draft_layout_unknown` (the draft has no layout with that id:
  the id is wrong; read the draft again and use its `flow_version_layout_id` values), `flow_layout_name_blank`,
  `flow_draft_layout_screens_required`, `flow_draft_layout_meta_required`, `flow_draft_layout_is_default_required`, `flow_draft_layout_breakpoint_in_config`,
  `flow_draft_layout_copy_of_not_allowed`, `flow_layout_copy_source_invalid`. The rules across layouts:
  `flow_layouts_limit_exceeded`, `flow_default_layout_count`, `flow_layout_breakpoint_missing`,
  `flow_layout_category_not_unique`, `flow_layout_min_width_not_unique`, `flow_layout_screen_sets_differ`,
  `flow_layout_referenced_by_grid`. The request: `flow_draft_too_large` (413), `flow_has_no_version` (404: write the
  single config first with `flows config update`), `flow_config_conflict` (409), `flow_publishing`, `flow_archived`,
  `flow_not_found`. A layout id that the draft does
  not have (`layouts delete`, `--copy-of`) and a wrong flag are refused with exit 2 before the write.

## Flow archive

| Command | Required flags |
|---|---|
| `flows archive <flow_id>` | `--app`; `--yes` |
| `flows restore <flow_id>` | `--app`; no `--yes`: it does not ask |

```bash
adapty flows archive --app APP_UUID FLOW_UUID --yes
adapty flows restore --app APP_UUID FLOW_UUID --json
```

`flows archive` moves a flow to the archive and prints it with `status`. The server refuses a flow that a live, draft or completed A/B test uses: the error has the server message, and with `--json` it has those tests in `error.data.ab_tests` (each with `ab_test_id`, `title` and `state`). It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`. `flows restore` brings an archived flow back and does not ask: it makes nothing unavailable. A flow that was published before keeps its published version; a flow never published is a draft again. A flow that is not archived comes back as it is.

## Segments

| Command                           | Required flags                           |
|----------------------------------|------------------------------------------|
| `segments list`                   | `--app`                                  |
| `segments get <segment_id>`       | `--app`                                  |
| `segments create`                 | `--app`, `--title`, `--filter` (repeatable) |
| `segments update <segment_id>`    | `--app`, `--title`, `--filter` (repeatable) |
| `segments delete <segment_id>`    | `--app`; `--yes`                         |

`--filter` is `field:OPERATOR:value[,value...]` (e.g. `ip_country:IN:US`, `install_date:>=:2026-01-01`, `age:>:18`),
`field:IS NULL` / `field:IS NOT NULL` with no value, or one JSON object `'{"field_name":"age","operator":">","value_list":[18]}'`
for typed or nested values. Operators: `IN`, `NOT IN`, `IS NULL`, `IS NOT NULL`, `>`, `>=`, `<`, `<=`, `BETWEEN`. Numeric
fields (`age`, `total_revenue_usd`, `@float` custom attributes) take the plain number; the server converts it and
validates field names, operators and value types. `update` replaces the whole segment: pass every filter to keep.
`get`/`create`/`update` return `{id, title, description, filters[], profile_count, refresh_in_progress, created_at,
updated_at}`; `list` stays `{id, title, description}`. Segments from Apple Search Ads campaigns, ad groups or
keywords: `adapty asa segments create` (see `docs/agent/asa-management.md`), which resolves the Apple ids and uses
the dashboard's `[ASA] ...` naming.

`segments delete` deletes the segment and its audiences, and its filters for good: there is no restore. The server refuses a segment in use, with one code for each use: `segment_used_in_active_placements`, `segment_used_in_active_ab_tests`, `segment_used_in_retention_audiences` (400); an unknown segment is 404 `segment_does_not_exist`. It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`. `--json` prints `{"id": "<segment_id>", "deleted": true}`.

## Access Levels

| Command                                    | Required flags           |
|-------------------------------------------|-------------------------|
| `access-levels list`                       | `--app`                  |
| `access-levels get <access_level_id>`      | `--app`                  |
| `access-levels create`                     | `--app`, `--sdk-id`, `--title` |
| `access-levels update <access_level_id>`   | `--app`, `--title`       |
| `access-levels delete <access_level_id>`   | `--app`; `--yes`         |

`access-levels delete` deletes the access level; to bring it back, create an access level with the same SDK ID. The server refuses the default level, the level with SDK ID `premium` and a level that a product uses, all with 400 `remove_default_paid_access_level_error` and a message that says which. It asks first, like the one-way A/B test actions: in a terminal `Apply? [y/N]`; with `--json`, a pipe or no terminal it sends nothing and exits 6 (`confirm_required`) unless `--yes` is given. Show the person the effect and wait for their yes before you pass `--yes`. `--json` prints `{"id": "<access_level_id>", "deleted": true}`.

## Fallbacks

| Command          | Required flags                                                                 |
|------------------|--------------------------------------------------------------------------------|
| `fallbacks get`  | `--app`, `--platform` (ios/android), `--sdk-version` (X.Y.Z); writes the fallback file to stdout or `--output <file>`, see `--help` |

## Migrations

Manage migrations into Adapty: catalog, transactions and store events. The server provides the
available flows, steps, actions and input schemas. Choose values from the current response.

| Command | Flags |
|---------|-------|
| `migrations create` | `--name <app name>` (main flow), or `--flow <flow> --app <app_id>`; `--no-select` |
| `migrations list` | — |
| `migrations use <id>` | Verify access and save the selection for the current token |
| `migrations current` | Show the effective local selection and source; no network |
| `migrations unuse` | Clear saved selection without authentication; no network |
| `migrations status` | `-m`, `--wait`, `--timeout <duration>` (needs `--wait`, default 120s, range 1–600s) |
| `migrations steps` | `-m` |
| `migrations show [<resource>]` | `-m`; no argument lists what can be read |
| `migrations run <action_id>` | `-m`, `--input <json>` \| `--input-file <path\|->`, `--yes`, `--open` \| `--no-browser` |
| `migrations close` | `--outcome finish\|cancel`, `--yes` (required), `-m` |

**Scope and creation.** `create --name` starts a catalog migration into a new app. For an existing
app, choose a flow and its app from `list.available`, then pass `--flow` and `--app` together.
These modes are mutually exclusive. Creation starts the flow, returns its ID in `migration.id`
and saves it as current unless `--no-select` is supplied. A local save failure warns on stderr
but preserves the successful creation response; do not retry creation to repair local state.
For `status`, `steps`, `show`, `run` and `close`, pass `-m <id>` explicitly. The CLI also accepts
`ADAPTY_MIGRATION` or saved context, with priority `-m` > non-empty environment > saved selection.

**Saved selection.** `use` verifies access before saving the returned ID. `current --json` returns
`{ "currentMigrationId": "...", "source": "env" }` or source `"context"`; both fields are null
when no selection applies. `unuse` clears saved state even if malformed, but cannot unset
`ADAPTY_MIGRATION` in the parent shell. Selection is shared across terminals, but each operation
captures its target once, including polling and GET/POST pairs. `run` and `close` identify a saved
target on stderr before mutation. Use explicit IDs and `create --no-select` in scripts to avoid
changing or depending on the shared default.

`auth logout` removes saved context even without credentials. `auth revoke` removes it only after
successful server revocation and only for the revoked token; other tokens' context is preserved.
Failed revocation preserves local state. Incomplete local cleanup returns exit 1 with
`auth_cleanup_failed`; if the error says the token was revoked, repair local state without repeating
the revoke request. Shell environment overrides must be unset separately.

**Inspect before acting.** Use `status --json` to read `next_actions` and `available_actions`.
Select an action relevant to the task; optional actions are not a queue to execute. `steps` is a
checklist, not a source of action IDs. `show` without a resource lists readable names; read the
resources named in the chosen action's `reads` before preparing input.

**Input actions.** The input must be a JSON object matching the current `input_schema`. Use one
of `--input`, `--input-file PATH`, or `--input-file -` for stdin. Omitting input sends `{}`.
Review the full `confirm` text before adding `--yes`. Without it, an input action requiring
confirmation exits **6** with that text. There is no interactive prompt; the CLI reads status
but does not send the action request. After an action, inspect the returned state and actions again.

**External actions.** Complete the browser step, then read status again. The CLI reads status
and prints the action details and link without sending an action request. The browser opens by
default in an interactive terminal; pipes and `--json` require `--open`. `--no-browser` suppresses
opening, `BROWSER=none` disables it, and only HTTPS links are supported. External actions reject
`--input` and `--input-file` with exit 2 (`action_input_unsupported`); stdin is rejected before
being read. Upload actions are marked unsupported in `status`; use the dashboard or an offered Cloud Export action.

**Waiting.** `status --wait` returns when the revision changes, the state is no longer `running`,
or the polling budget cannot accommodate another pause. `--timeout` accepts integer seconds or
minutes (`300`, `300s`, `5m`); it does not interrupt in-flight requests or retries. Progress goes
to stderr; Ctrl+C exits **130**. Exit **0** means a successful request, including when the returned
state is `running` or `failed`. Branch on `migration.state`:

- `running`: wait again within the task's overall time budget.
- `action_required`: inspect and choose an offered action.
- `completed` or `canceled`: stop.
- `failed`: inspect issues and offered recovery actions.
- Unknown state: the CLI prints an upgrade hint and returns successfully; `--wait` stops polling.
  Inspect the response and update the CLI before continuing.

**Unknown action kinds.** With no `href`, `run` prints the action details and an upgrade hint,
returns exit **0**, and sends no action request, even with `--yes`. It does not read stdin.
With an `href`, the CLI hands over the link using the external-action rules above.
Under `--json`, it returns the original envelope without adding fields or text.
Known `upload` actions remain unsupported and return exit **2**; use the dashboard or Cloud Export.

**Recovery and closure.** After `revision_conflict`, read status and reconsider the action, input
and confirmation before retrying. Exit **2** can indicate an unavailable action, unsupported upload
or invalid input; inspect the error rather than inferring its cause from the exit code alone.
HTTP **403** returns auth exit **3**, preserving the server's message and diagnostics.
Transport retries reuse an idempotency key within one invocation; a new CLI invocation creates a
new key. After an unclear write result, inspect the migration (or `list` after `create`) before
repeating the write. `close --outcome finish` marks completed; `cancel` abandons the migration.
Both permanently close it and require `--yes`, with no interactive prompt. `list --all` is unsupported.

Wizard Service JSON errors retain `error.detail`, `error.fields` (each with `path` and `message`),
`error.next_step`, `error.request_id`, `error.retryable` and `error.retry_after_seconds` when supplied.
Use these to diagnose the request and plan recovery. Automatic retries still use HTTP status and
the `Retry-After` header; the body fields do not change that policy.

### Migration JSON and examples

| Command with `--json` | Response / relevant fields |
| --- | --- |
| `list` | `{items, available}` |
| `create`, `status`, input `run`, `close` | Full migration response (envelope), including `migration` and actions |
| `steps` | Envelope; checklist in `steps` |
| `show` without a resource | Envelope; readable names in `resources` |
| `show RESOURCE` | Envelope; resource data in `result`, which may be `null` |
| external `run` | Envelope from before the browser step |

Without `--json`, `show RESOURCE` prints only the resource data as JSON, or a message if empty.
Replace `mig_7x2` with an ID from `create` or `list`, `ACTION_ID` with an offered action ID,
and `RESOURCE` with a name from `reads` or `resources`.

```sh
adapty migrations list --json
adapty migrations create --name "Acme Fitness" --json
adapty migrations status -m mig_7x2 --json
adapty migrations show RESOURCE -m mig_7x2 --json
```

Prepare `decisions.json` from the action's current schema. These are alternative ways to submit
the same input; add `--yes` only after reviewing `confirm`:

```sh
adapty migrations run ACTION_ID -m mig_7x2 --input-file ./decisions.json --json
adapty migrations run ACTION_ID -m mig_7x2 --input-file - --json < ./decisions.json
```

For a selected external action, complete the linked step before waiting or checking status:

```sh
adapty migrations run ACTION_ID -m mig_7x2 --no-browser
adapty migrations status -m mig_7x2 --wait --timeout 5m --json
```

Optional JSON filters require the separate `jq` utility:

```sh
adapty migrations steps -m mig_7x2 --json | jq '.steps'
adapty migrations show RESOURCE -m mig_7x2 --json | jq '.result'
```

## Flow media

Upload a file for the flow builder and reference the returned URL from a flow config.

| Command | Required flags / notes |
|---------|------------------------|
| `flows media upload <file>` | `--app`; an image: PNG, JPEG, WEBP or SVG. Prints `id`, `name`, `url` and the size (`Size: 640 KB`); an image over 1 MB adds a warning line on stderr (exit 0). `--json` adds `preview_base64`, `size` (bytes) and `warnings`, with no warning line. GIF, HEIC and video files are refused before a send (exit 2) |
| `flows media upload-video <file>` | `--app`; a video: mp4 or webm. Prints `video_url` (the HLS playlist, for `videoUrl`), `preview_url` (for `previewUrl`), `width` and `height` (`--json` adds `preview_base64`). A GIF, another extension or a file above the size cap is refused before a send (exit 2); the server checks the duration and the resolution and its text names the limit (exit 4) |

```sh
adapty flows media upload ./hero.png --app APP_UUID
adapty flows media upload-video ./intro.mp4 --app APP_UUID --json
```

- **Video value.** In a flow config a video is `{videoUrl, previewUrl, width, height}`, from `video_url`, `preview_url`, `width` and `height`.

## Fonts

Custom fonts of an app, for flows. A family holds faces; a face is one weight and style of a `.ttf` or `.otf` file.

| Command | Required flags / notes |
|---------|------------------------|
| `fonts list` | `--app`. Every family with its faces: weight, italic, iOS and Android names, default face, `metadata_status` (`detected`, `confirmed`: the pair is known; `needs_review`, `legacy_unconfirmed`: not known), file format |
| `fonts get <family_id>` | `--app` |
| `fonts upload <file>...` | `--app`; `--choice replace\|keep` for a collision; `--replace-face-id <face_id>[,<face_id>]` with `--choice replace` and one file: replace exactly the faces a refusal showed. The family is the one whose name (any case) is the family name inside the file, else a new one |
| `fonts add <family_id> <file>...` | `--app`; `--choice replace\|keep`; `--replace-face-id` as in `upload`. The faces join that family whatever the file says |
| `fonts rename <family_id> <name>` | `--app`. Another family may not have the exact name; a case variant is allowed |
| `fonts usage <family_id>` | `--app`. Flows (drafts too) and paywalls of the family; paywalls per face, `null` when unknown. A flow is listed when its config names the family by id: a flow that names it only by name is not listed |
| `fonts faces update <face_id>` | `--app`; `--weight` with `--italic true\|false` (the pair is then confirmed), `--ios-name`, `--android-name` (lowercase letter, then lowercase letters, digits or `_`; set on every face of the same file) |
| `fonts faces default <face_id>` | `--app` |
| `fonts faces move <face_id>` | `--app`, `--to <family_id>`. The default face does not move; a known pair does not move into a family that has it |
| `fonts faces replace <face_id> <file>` | `--app`; `--weight` with `--italic` for a face whose pair is not known and a variable file. Same face id, default mark and Android name; the iOS name follows the file; the old file is not kept and cannot be restored, so it asks first: `--yes` to replace without asking (with `--json`, a pipe or no terminal: exit 6 `confirm_required` without it, nothing sent) |

```sh
adapty fonts upload --app APP_UUID Brand-Regular.otf Brand-Bold.otf Brand-Italic.otf --json
adapty fonts upload --app APP_UUID Brand-Bold.otf --choice replace
adapty fonts upload --app APP_UUID Brand-Bold.otf --choice replace --replace-face-id FACE_UUID
adapty fonts faces update FACE_UUID --app APP_UUID --ios-name BrandSans-Bold
```

- **Package report.** `upload` and `add` send one file per request and report each file (`files[]` in `--json`): `created`, `added`, `partly_added` (`kept_faces` are the pairs the family already had), `replaced`, `kept` (the file was skipped), `refused` (`error_code`, `message`, `next_step`; a collision adds `conflicts`, every colliding face, `conflict`, the first, and `choices`; `font_family_name_ambiguous`, a family name that several families match in any case, adds `families`, each `family_id` and `family_name`: add the file to one with `fonts add`, or rename one), `failed` and `not_sent` (a network or auth failure stopped the package). Exit 4 when a file was refused, after the whole report; 5 on a network failure; 3 on an auth failure; 0 when every file was stored.
- **Collision.** A refusal lists every stored face with the same weight and italic or the same iOS name. Use the retry in `next_step` with `--choice replace` and `--replace-face-id` to replace exactly the faces shown, or `--choice keep` to skip the file. For one file, give the IDs as a comma-separated list or repeat the flag. The bound replace goes in one request. If all named faces still exist but different faces now collide, the server returns 409 with the current `conflicts`. A missing face ID gives 404 `font_face_not_found`. If nothing collides, the server can refuse with 400. With `--choice replace` alone the CLI first sends the file without a choice and, on a collision, sends it once more to replace the faces that run found. A variable file whose pairs are all taken is refused with no choice. Replace faces one by one with `fonts faces replace`.
- **Warnings.** A write that leaves a face without an iOS or an Android name is saved; `warnings` names the face.
- **Publish.** A change of a family that flows use lists those flows (`flows_to_publish`; `null` when they could not be read, with `flows_to_publish_error` and a warning; a missing field exits 4): run `adapty flows publish` for each. `flows publish` refreshes the copy of the fonts in the flow config before it publishes; a font named by a name that several families share stops it before any write (exit 2): rename one, or name the family by id.
- **Publish errors.** A malformed config read stops before any write with exit 4 and `malformed_response`. A malformed config save response also stops before publish, but the save may have gone through. Read it with `adapty flows config get --app APP_ID FLOW_ID` before publishing again. A missing flow now exits 4 for HTTP 404. It exited 1 through version 0.32.0.
- **In a flow config.** A text names a font by family (`{"type": "user", "id": <family id or name>}`) and weight (italic in rich text); publish draws the exact pair, else the nearest weight, the lighter one on a tie. The font must also be in the app bundle.

## Retention Messaging

Apple Retention Messaging: the message that Apple shows on the App Store cancel screen. Every command takes `--app`.

| Command | Required flags / notes |
|---------|------------------------|
| `retention-messaging setup-status` | The App Store key, the Apple access, the realtime URL status of each mode and the performance test. Works with no App Store key. The read can save the result of a running performance test |
| `retention-messaging realtime-url get` | The Adapty URL for Apple, one for both modes |
| `retention-messaging realtime-url configure` | `--mode sandbox\|production`; asks (`--yes`). Reads the setup status first; when Apple has the URL of another server in that mode it warns: with no terminal it exits 6 also with `--yes`, unless `--replace-other-url` (give it only after a separate yes of the user) |
| `retention-messaging performance-test start` | Sandbox only; no question. Then read `setup-status` until the test is passed or failed |
| `retention-messaging report` | `--mode`, `--date-from`, `--date-to` (UTC days, both inclusive, at most 6 months back); optional `--group-by message\|product\|country\|date` (repeatable), `--message-id`, `--csv`. The metrics of a period; a read with no effect and no question |
| `retention-messaging messages list` | `--mode`; optional `--search`, `--type default\|promo\|realtime`, `--state in_review\|live\|rejected\|inactive`, `--status ready\|awaiting_review\|source_rejected\|send_failed\|needs_action`, `--active` or `--inactive`, `--ordering`, `--page`, `--page-size`. Six metrics per message, over the last 12 months; the dashboard table counts its selected period, so its numbers can differ. For a period or a breakdown use `retention-messaging report` |
| `retention-messaging messages get <message_id>` | The texts, image, bullet points, products, localizations, audiences and Draft or Live A/B tests |
| `retention-messaging messages create` | `--mode`, `--file` (the message; a bullet point has `image_path`, never `image_index`), optional `--image`, `--show-to everyone\|some\|nobody` with `--segment`, `--template`, `--list-version`; asks in both modes (`--yes`) |
| `retention-messaging messages update <message_id>` | `--name`, `--title`, `--body`, `--alt-text`, `--image`, `--remove-image`, `--file` (the change); asks (`--yes`) |
| `retention-messaging messages set-status <message_id>` | `--action activate\|deactivate`; asks in both modes (`--yes`) |
| `retention-messaging messages retry <message_id>` | Sends again to Apple what failed to send, with the same content; asks in both modes (`--yes`) |
| `retention-messaging messages resubmit <message_id>` | Sends again to Apple what Apple rejected, with the same content: Apple can reject it again; asks in both modes (`--yes`) |
| `retention-messaging messages discard-locale <message_id> <locale>` | Drops the text edit of one language: the live text comes back, a language with no live version is removed; cannot be undone; asks in both modes (`--yes`) |
| `retention-messaging messages discard-images <message_id>` | Brings the live header image and bullet icons back in all languages; text edits stay; cannot be undone; asks in both modes (`--yes`) |
| `retention-messaging products suggest` | `--mode`, `--type`; optional `--message-id` (the message you edit), `--search`, `--limit` |
| `retention-messaging promo-offers suggest <product_id>` | Optional `--search`, `--limit` |
| `retention-messaging plan-switches suggest <product_id>` | Optional `--search`, `--limit`; needs the App Store Connect key |
| `retention-messaging audiences list` | `--mode`. The audiences top first, each with who it is for, its message, pause, warnings and Draft or Live A/B test, and the list version for the next write |
| `retention-messaging audiences create` | `--mode`, `--list-version`, `--title`, `--message`, and `--everyone` or `--segment` / `--template` (repeatable); optional `--paused`; asks in both modes (`--yes`) |
| `retention-messaging audiences update <audience_id>` | `--mode`, `--list-version`; what changes: `--title`, `--message`, `--everyone` or `--segment` / `--template`, `--pause` or `--resume`; asks in both modes (`--yes`) |
| `retention-messaging audiences delete <audience_id>` | `--mode`, `--list-version`; deletes its Draft A/B test too, its message stays; asks in both modes (`--yes`) |
| `retention-messaging audiences order` | `--mode`, `--list-version`, `--audience` for each audience of the list once, top first; asks in both modes (`--yes`) |
| `retention-messaging ab-tests list` | `--mode`; optional `--status draft\|live\|completed`. Newest first, with the leader |
| `retention-messaging ab-tests get <ab_test_id>` | The status, audience, leader, winner and variants with their variant IDs |
| `retention-messaging ab-tests create` | `--mode`, `--audience`, `--variants` (JSON); optional `--name`. A Draft; no question |
| `retention-messaging ab-tests update <ab_test_id>` | `--name`, `--variants` (replaces all of them); a Draft only; no question |
| `retention-messaging ab-tests delete <ab_test_id>` | A Draft only; no question |
| `retention-messaging ab-tests start <ab_test_id>` | Subscribers are split at once and the weights lock; asks in both modes (`--yes`) |
| `retention-messaging ab-tests stop <ab_test_id>` | `--winner <variant_id>` or `--no-winner` (exactly one); cannot be undone; asks in both modes (`--yes`) |
| `retention-messaging ab-tests results <ab_test_id>` | Optional `--store-product-id` (the App Store product ID, not the Adapty UUID). One row for each variant |

- **Reads with an effect.** `messages list` and `messages get` ask Apple for review results, as the dashboard does: they can start to show a message that Apple approved. Tell the user before the first read.
- **Report.** For a question on numbers, run `retention-messaging report` directly, with no setup check and no message list first: it asks Apple nothing and changes no message. `--csv` and `--json` have every row; with no `--group-by`, one total row. An empty rate (`null`) means that no outcome is known yet, not 0. For the rate of several rows, sum their counts first: `retained / (retained + churned)`, `saved_users / matured`. Round only a sum of `saved_revenue`. Outcomes are as of `calculated_at`. The limits are 5 requests in 10 seconds and one running report for an app; the command waits on a 429 by itself. When a report is stopped as too long or too large (exit 4), do not repeat it: take a shorter period or fewer breakdowns.
- **Questions.** `realtime-url configure`, `messages create`, `messages update`, `messages set-status`, `messages retry`, `messages resubmit`, `messages discard-locale`, `messages discard-images`, each write of `audiences`, `ab-tests start` and `ab-tests stop` ask in both modes. With no terminal they exit 6 and print what the action does: show it to the user, wait for a clear yes, then re-run with `--yes`. A yes is for one action on one message.
- **Find what needs action.** `messages list --status needs_action` finds each message with a failed send or a rejection in any language or image, also when the message is ready or inactive. The other four values tell only the state of English (US), its text and its images. `--active` gives the messages that are turned on, also while they are in review or rejected; `--inactive` the ones that are turned off; with neither flag the list has both.
- **Choose the fix.** Read the message first (`messages get`): `status`, `send_failed_reason`, `pending_changes` and each `change_status`. A failed send (`send_failed`): `messages retry` first; when `send_failed_reason` is `apple_limit`, it can fail again until Apple has room for the message. A rejected text or image (`rejected`): the user chooses `messages update` to correct it, `messages resubmit` when the content is right, or `messages discard-locale` or `messages discard-images` to keep the live version. A language that waits for a rejected image (`blocked_by_image`): fix the image, not the text. Read the message again after each action, before the next one.
- **Result of a fix.** The four actions answer with the message as it is now. When there was nothing to fix, nothing changes and the exit is 0: compare the statuses before you tell the user that something changed. None of them turns on an inactive message. After a discard, the edits that stay can go to Apple review again; a new bullet point keeps its icon. `discard-locale en-US` with no live English version is refused (409, exit 4).
- **Images.** Every image is checked before anything is sent: a PNG with no transparency, of the size Apple requires (exit 2 names the file and the rule).
- **Create file.** The create body of the server; a bullet point has `image_path` (relative to the folder of the file) in place of `image_index`:
  `{"name": "Winter", "type": "default", "title": "...", "body": "...", "products": [{"store_id": "annual"}], "bullet_points": [{"image_path": "icon.png", "text": "..."}], "localizations": [{"locale": "de-DE", "title": "...", "body": "...", "bullet_points": [{"text": "..."}]}]}`.
- **Change file.** Only what changes: `name`, `title`, `body`, `alt_text`; `localizations` by `locale` (`title`, `body`, `bullet_texts` by `bullet_id`); `bullet_points` by `bullet_id` (`text`, `alt_text`, `image_path` for a new icon; a new bullet point has no `bullet_id` and needs `image_path`, `text` and `texts` for every localization); `products` by `store_id` (a left-out `association` stays, `null` removes it). Removal only by `remove_localizations`, `remove_bullet_points`, `remove_products`, `remove_image`. The CLI reads the message and sends it back whole: what you do not name stays. A conflict (one object both changed and removed, a field both as a flag and in the file) and an object that the message does not have are refused with exit 2, with nothing sent.
- **Audiences.** They work in an app with audiences on (`audiences list` says when they are off). The first audience from the top that takes the subscriber and has a live message for the product answers; else the default message shows. Who: everyone, or a subscriber in any one of the segments and templates (`free_trial`, `paying`, `new_users:DAYS`; a template becomes a segment of the app). On an update, `--segment` and `--template` replace all the segments: name each one that must stay; only `--everyone` removes them all.
- **List version.** Read `audiences list` first, show the user the change against that list, then write with its version as `--list-version`. On `audience_list_version_conflict` (409, exit 4) nothing was written: read the list again, check the change, ask again. Never take a new version only to make the write pass.
- **Show to.** Ask the user who must see a new promo message or realtime text: `--show-to everyone` (a new audience at the bottom of the list), `some` with `--segment` or `--template` (at the top) or `nobody` (no audience yet). `everyone` and `some` need `--list-version`. With no `--show-to` the message gets an audience for everyone at the bottom. Not in the create file, not for a default message (only `nobody`), and refused with audiences off. With audiences on, `messages set-status --action activate` on an inactive promo message that no audience serves also makes an audience for everyone at the bottom; a realtime text that no audience serves shows to nobody.
- **Realtime text.** `"type": "realtime"` in the create file: a text that Adapty sends through an audience, with an optional image and bullet points and no product association. With audiences on, a promo message needs no default message on its products, and many promo messages can share a product: `products suggest` gives no `used` and no `no_default_message` for promo and realtime. With audiences off, both rules hold and a realtime text is refused.
- **A/B tests of an audience.** `--variants '[{"message_id": "UUID", "weight": 80}, {"message_id": null, "weight": 20}]'`: first the message that the audience serves now; `null` is "Without this audience" (its subscribers go on to the next audience or the default message); a variant with no `message_id` key is refused; weights are whole percents that sum to 100, in all variants or in none. For tests of paywalls and flows, use the `ab-tests` topic.
- **Stop.** Ask the user for the outcome. `--winner` takes a variant ID from `ab-tests get`, not a message ID: that message becomes the only message of the audience at once, with no Apple review; "Without this audience" as the winner pauses the audience. `--no-winner` keeps the first variant. A paused audience stays paused.
- **Locked by a Live test.** `retention_ab_test_locked` (409): a message of a Live test cannot be changed, and its audience cannot change its segments or message or be deleted. Tell the user; stop the test only when they ask for it.
- **Locales.** A `locale` is an App Store Connect locale code, exact case. Most languages are the language code alone (`ru`, `ja`, `it`, `ko`, `pl`, `sv`); a region or a script is part of the code only when App Store Connect lists it (`de-DE`, `pt-BR`, `en-GB`, `zh-Hant`). The full list is Apple's [App Store Connect locale shortcode table](https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes). The CLI holds no list: the server refuses any other code with exit 4, and its error names the code, suggests the code of that language when there is one, and lists the supported codes.
- **Lost answer.** A create or an update is sent once. If its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: never repeat it. After a create, look for the message by name in `messages list` (every page) and read each candidate; after an update, read the message. The four actions that fix a message are sent once too: after a lost answer, read the message. After a write of an audience read `audiences list`, after a write of an A/B test `ab-tests get` (after its create `ab-tests list`).

```sh
adapty retention-messaging setup-status --app APP_UUID
adapty retention-messaging messages create --app APP_UUID --mode sandbox --file message.json --image header.png --yes
adapty retention-messaging messages update MESSAGE_UUID --app APP_UUID --file changes.json --yes
adapty retention-messaging messages list --app APP_UUID --mode production --status needs_action
adapty retention-messaging report --app APP_UUID --mode production --date-from 2026-11-02 --date-to 2026-11-08 --group-by message --group-by product --csv
adapty retention-messaging messages discard-locale MESSAGE_UUID de-DE --app APP_UUID --yes
adapty retention-messaging audiences list --app APP_UUID --mode production
adapty retention-messaging messages create --app APP_UUID --mode production --file promo.json --show-to some --template free_trial --list-version 7 --yes
adapty retention-messaging audiences update AUDIENCE_UUID --app APP_UUID --mode production --list-version 8 --pause --yes
adapty retention-messaging ab-tests stop AB_TEST_UUID --app APP_UUID --winner VARIANT_UUID --yes
```

## Profiles

The profiles of the end users of an app: reads only. Every command takes `--app`. The CLI sends only the flags given: the API masks the personal data, gives its default number of events and its default page, and refuses a value over its limit (exit 4).

| Command | Required flags / notes |
|---------|------------------------|
| `profiles get` | `--profile` or `--customer-user-id` (exactly one); optional `--events-limit`, `--show-personal-data`. The subscription state, the access levels (own, inherited, shared), the custom attributes, the attribution, the integration IDs, the test user flag and the newest events |
| `profiles list` | Optional `--country` (repeat it; ISO 3166-1 alpha-2 codes), `--page`, `--page-size`, `--show-personal-data`. The newest profiles first |
| `profiles search` | `--query`; optional `--show-personal-data`. The one profile whose profile ID, customer user ID, email or store transaction ID is exactly the query, or none |

- **Personal data.** Email, phone number, names, birthday, IDFA, advertising ID and the integration IDs are null unless `--show-personal-data` is given. Ask for them only when the task needs them.
- **Countries.** `ip_country` and `store_country` are ISO 3166-1 alpha-2 codes, the same codes that `--country` takes; an unknown code exits 4. `--country` compares the store country of a profile, or its IP country when it has no store country. With `--country`, the total and the page count of `meta.pagination` are those of all profiles of the app.
- **Not found.** A profile of another app, an unknown or a deleted profile, and an unknown customer user ID all exit 4 with `profile_does_not_exist`.

```sh
adapty profiles search --app APP_UUID --query user@example.com --json
adapty profiles get --app APP_UUID --customer-user-id user-42 --events-limit 10 --json
adapty profiles list --app APP_UUID --country US --page-size 50 --json
```

## Virtual currencies

The currencies of an app, the coins that each purchase of a product gives (the mappings), and the coin ledger. Every command takes `--app`.

| Command | Required flags / notes |
|---------|------------------------|
| `virtual-currencies list` | Optional `--page`, `--page-size`. Code, name and the number of mapped products |
| `virtual-currencies get <virtual_currency_id>` | The currency with each mapping; its `updated_at` is the token of a mapping write |
| `virtual-currencies create` | `--code`, `--name`; optional `--description`, `--file` (the mappings); asks each time (`--yes`): a currency cannot be deleted and its code cannot change |
| `virtual-currencies update <virtual_currency_id>` | At least one of `--name`, `--description`, `--clear-description`; no question. Reads the currency: a field left out keeps its value |
| `virtual-currencies mappings upsert <virtual_currency_id>` | `--file`; asks; `--yes` needs `--expected-updated-at`. Mappings that the file does not name stay |
| `virtual-currencies mappings delete <virtual_currency_id>` | `--product`; asks; `--yes` needs `--expected-updated-at`. The purchases of the product then give no coins and leave no ledger record |
| `virtual-currencies transactions list` | `--date-from`, `--date-to`; optional `--timezone`, `--currency-code`, `--operation`, `--feature`, `--sandbox`/`--no-sandbox`, `--page-size`, `--cursor`. One page, newest first |
| `virtual-currencies profiles transactions list` | `--profile` or `--customer-user-id` (exactly one); optional `--date-from`, `--date-to` and the filters and page flags of `transactions list` |
| `virtual-currencies profiles balances get` | `--profile` or `--customer-user-id` (exactly one). Balance, held, available and the coins that expire |
| `virtual-currencies profiles transactions create` | `--profile` or `--customer-user-id` (exactly one), `--currency-code`, `--direction` (`credit` or `debit`), `--amount`, `--operation`, `--feature`; optional `--reference-id`, `--comment`, `--idempotency-key`; asks each time (`--yes`). A manual credit or debit of one profile in one currency |

- **Mapping file.** A JSON array of full items: `{"product_id": "...", "product_type": "one-time", "credit_per_purchase": 30}` or `{"product_id": "...", "product_type": "subscription", "credit_per_cycle": 20, "expiring": false, "credit_on_trial_start": null}` (null: no coins on a trial). A file that is not a list with at least one object exits 2 with nothing sent.
- **Questions and the token.** `create`, `mappings upsert` and `mappings delete` ask; the mapping writes read the currency first and show each product as new or old → new. With no terminal they exit 6 with that text and the `updated_at` of the read: show the text to the user, wait for a clear yes, then re-run with `--yes --expected-updated-at <updated_at>`. `--yes` without `--expected-updated-at` exits 6 with nothing sent. A currency changed after the read fails with 409 `virtual_currency_conflict` (exit 4): read it again and ask again.
- **Lost answer.** No write is sent twice. After a network error or a 5xx, read the currency before you repeat: a repeat can give 409, 404 or the 400 of a used code although the first write passed.
- **Adjustment.** `profiles transactions create` changes the coins of one profile: read the balances first (`profiles balances get`), show the user the profile and the change (for example `user-42: 40 → 50 GEMS, credit, adjustment`) and run it with `--yes` only after a clear yes; with no terminal and no `--yes` it exits 6 with that text and sends nothing. A credit takes the operation `reward`, `spend_reversal` or `adjustment`; a debit `reward_reversal`, `spend` or `adjustment`. A debit over the spendable balance fails with `insufficient_balance` (exit 4); a code that the app does not have with `unknown_currency` (exit 4). One profile for each call: it is not made for mass corrections.
- **Idempotency key.** Each adjustment is sent with `--idempotency-key`, else a new UUID v4; stderr names the key before the send, and the answer (`idempotency_key` in `--json`) and each failure name it after. For one hour a repeat with the same key gives the first answer and writes nothing, also with other flags; the server does not compare them. After a lost answer (exit 5, or 4 on a 5xx) repeat the same command once with `--idempotency-key <key>`, never with a new key: a new key can write the coins twice. `idempotency_in_flight` (exit 4): wait a few seconds, then repeat with the same key.
- **Pages.** The transaction lists give one page for each call. A page with more rows ends with `More rows:` and the command of the next page (the same flags and `--cursor`); `--json` has `meta.pagination.next_cursor` and `has_more`. A next page needs the same filters and time zone. For totals and trends use the virtual currency charts (`analytics catalog`): a chart leaves out each profile with a sandbox row, the list does not.

```sh
adapty virtual-currencies get CURRENCY_UUID --app APP_UUID --json
adapty virtual-currencies mappings upsert CURRENCY_UUID --app APP_UUID --file mappings.json --yes --expected-updated-at 1794219300000
adapty virtual-currencies profiles balances get --app APP_UUID --customer-user-id user-42
adapty virtual-currencies profiles transactions create --app APP_UUID --customer-user-id user-42 --currency-code GEMS --direction credit --amount 10 --operation adjustment --feature support --yes --json
```

## Feedback

| Command    | Flags |
|------------|-------|
| `feedback` | `--sentiment` (positive/neutral/negative), `--message` (a few sentences); optional `--feature` (skill or feature name; Adapty records `unknown` when omitted), `--context` |

Sends a report to Adapty on how the task went: tell the user when you send one, and leave out secrets and
personal data. No `--app`, so put ids into `--message`. The CLI won't send a report containing something that
looks like an API key, a bearer token, a JWT or an email address; it exits 2 and names the flag to fix.

## Version

| Command   | Flags |
|-----------|-------|
| `version` | none; no token needed |

Prints the installed version (the `adapty --version` line), then asks the public npm registry for the latest
version of `adapty`, with a 3 s time limit. `--json` gives exactly `installed` (string), `latest` (string, or
`null` when the registry did not answer or gave no valid version) and `update_available` (true when `latest` is
newer by semver; false when `latest` is `null`). Always exit 0. On a newer version the human output adds
`A new version of adapty is available: <latest>. Update: npm i -g adapty@latest`; when it could not check (no
answer in time, a failed request, or no valid version in the answer), it prints
`Could not check for a newer version.` on stderr (human output only; stderr stays empty with `--json`). A CLI older than this command has no `version`
command: `adapty version --json` exits 2 with empty stdout.

## Native screenshots

Use a native render to inspect a screen with the iOS and Android SDKs. Each order takes one shared slot.
Nothing is saved to the flow or published. Use the same app and flow for every command.

```sh
adapty flows renders capacity "$FLOW" --app "$APP" --json
adapty flows renders create "$FLOW" --app "$APP" --screen "$SCREEN" --json
# Keep id from create as RENDER. Resume this job even after a timeout.
adapty flows renders get "$FLOW" "$RENDER" --app "$APP" --wait --timeout 60s --output-dir "renders/$SCREEN-1" --json
```

- Check queue.blocked, orders.accepting, platforms and estimate.total_seconds. Null means unknown. Capacity reserves
  no slot. Agent orders wait in their own queue, apart from the Builder.
- 403 flow_native_screenshots_disabled (exit 3): native screenshots are off for this account; nothing to retry.
  create needs edit rights (403 edit_rights_required for a viewer). 503 flow_lab_not_configured or
  flow_native_screenshot_transformer_unavailable on create ordered nothing: you may try again later.
- Use a screen ID from config.screens. By default create reads the current config (draft first).
  Use --config-file PATH or --config-file - for a full unsaved config or the config get envelope, not the file of
  flows draft get.
- The render shows the default layout only, on a 402x874 phone in the light theme: the first viewport, no scrolling.
  Android video is a poster.
- --locale is a two-letter code (en, de, pt), the flow default when omitted. A locale the flow does not have renders
  the default language without a warning.
- Prices, periods and product titles are test data: random USD prices, every product yearly, no trial or offer. Do not
  judge or report them, and do not change products because of them.
- Position is a snapshot at submission. On queued or running, read the same ID again. Never loop on create.
  For several screens, create each order first, then wait for each ID. Limit: 10 orders per minute per account.
  If the POST loses its response or answers another 5xx, the order may exist and has no ID to read: check capacity and
  ask the user before one new order. A 429 ordered nothing: its message says which limit
  (QUEUE_FULL, RATE_LIMITED, USER_RATE_LIMITED, ORDERS_PAUSED and others); wait retry_after_seconds before one new create.
- Stop on completed, cancelled or failed. failed and cancelled exit 4. With --wait, timed_out: true means the budget
  ran out (exit 0): read the same ID again. Inspect each platform's status, SDK version, warnings and error.
  A platform with status technical will not finish. PLATFORM_OFFLINE is an outage: keep the config, order again later.
  Any other code: do not order the same config again more than once, change it or tell the user the code and the render ID.
  --output-dir takes a new or empty folder (exit 2 otherwise) and saves each captured image of a finished render
  as ios.<ext> and android.<ext>. An image that failed to download is listed in missing (exit 4); run get again
  into a new folder. Never order again for a missing image.
  Inspect every saved image. A captured image alone says nothing about layout quality.
  A client can only download the authenticated image through the same API. Do not paste a token into a link.

## Preview

| Command                                    | Required flags |
|-------------------------------------------|----------------|
| `flows config preview <config_file>`       | none           |

Takes a **local** flow config JSON file, normalizes it, and builds a render URL that carries the whole config
in its gzipped fragment. **Treat it as a quick-look escape hatch for small configs:** past roughly **32KB of
pretty-printed JSON** the render page turns slow and unreliable, so trim to the screen you are working on
rather than throwing a whole 600KB flow at it. **No API call and no `--app`.** This command does not take a screenshot — it owns the
fragment format, capture is yours: open the URL with your browser/computer-use tool and screenshot the
`[data-screen-content]` element.

Accepts either a dashboard-api envelope (`{config, remote_configs, ...}`) or a bare builder config; both
normalize to `{flow, remoteConfigs}` (camelCase: that payload is a wire format shared with the render page).
`screens` must be an array — that is what the render page's own payload guard requires, so the CLI rejects
anything it would reject.

Render page location is **env-only**: `ADAPTY_APP_URL` (default `https://app.adapty.io`) sets the host; the
`/flow-preview` route is fixed and there is no flag for it. The same env var also moves `auth login`'s
verification link onto that host, so a local or staging dashboard stays consistent across both commands.

Flags: `--screen` (default: the render page falls back to the flow's first screen), `--device` (default:
`iphone-14`), `--orientation` (`portrait` | `landscape`, default `portrait`).

Output depends on where stdout goes, because the URL is far too long to read:

- **TTY** — opens the URL in the browser and prints a one-line confirmation, not the URL.
- **Piped or redirected** — prints the bare URL and nothing else.
- **`--json`** — `{render_url}`, and never opens a browser.

⚠️ **Never read this command's output.** Piped or `--json`, it emits one very long line — thousands of
characters even for a config the page renders well, ~113,000 for a 668KB flow — because the entire config is
gzipped into the fragment. Running it as a bare command and letting the output land in your transcript burns
context for zero information. Always hand it to the next process instead — and never `echo`, `cat` or
`--json | jq .render_url` it just to look.

`render_url` is `<host>/flow-preview?screen=<id>&device=<id>&orientation=<o>#config=<base64url(gzip(json))>`.
The fragment is gzipped unconditionally and carries **no prefix** — the page compresses too, so there is no
plain shape to mark it apart from. An unknown `device` renders an error message instead of a screen, so pass
one the builder knows.

**Keep the URL out of your context.** Pipe it straight into whatever captures the screenshot — stdin has no
size limit:

```sh
adapty flows config preview flow.json --screen scr_abc | node capture.mjs --out shot.png
```

If the tool insists on a flag, command substitution works too, capped by the shell's ~1MB argument limit (a
config around 6MB, since configs compress roughly 6x):

```sh
node capture.mjs --url "$(adapty flows config preview flow.json --screen scr_abc)" --out shot.png
```

There is no file-based hand-off flag: the config always rides in the URL.

## Apple Search Ads (`asa` topic)

Different service behind the same token. **No `--app`**: every command is scoped to the company the token
belongs to. Requires a connected Apple Ads account plus Ads Manager access — the 14-day trial counts, same
as a paid subscription. Without access every `asa` command answers `402 ads_manager_subscription_required`.
Start with `asa whoami`: its `access_source` says which one granted access (`trial`, `payg`, `legacy`).
The rules for writing to a live ad account, and the campaign playbooks, live in the `apple-ads` skill
([adaptyteam/apple-ads-cli](https://github.com/adaptyteam/apple-ads-cli)): open it before any write.

| Command                              | Required flags / notes                                                     |
|-------------------------------------|----------------------------------------------------------------------------|
| `asa whoami`                         | company, how access was granted, Apple connection state                     |
| `asa connect`                        | prints the Apple authorization link and waits; `--no-wait` returns at once  |
| `asa apps list`                      | (pagination only)                                                           |
| `asa orgs list`                      | ASA organizations; their ID is the `--org` of `campaigns create`; `payment_model: LOC` means campaigns need the five `--invoice-*` flags |
| `asa campaigns list`                 | metadata only, no metrics; rows carry `campaign_type` (`null` when not set); filters below |
| `asa campaigns get <campaign_id>`    | positional UUID                                                             |
| `asa campaigns create`               | `--org`, `--name`, `--adam-id`, `--country` (repeatable), `--daily-budget`; optional `--target-cpa`, `--bidding-strategy`, `--campaign-type` (`Brand`/`Competitor`/`Custom`/`Discovery`/`Generic`/`Max Conversions`, quote the last one); LOC orgs: all five `--invoice-*` flags. A `MAX_CONVERSIONS` campaign also needs `ad-groups create --automated` or it stays `NOT_RUNNING` (`AUTOMATED_KEYWORDS_REQUIRED_AD_GROUP_MISSING`). `--campaign-type` is an Adapty label for the campaign role: it is not sent to Apple and is not `--ad-channel-type`. The budget autopilot takes only `Generic` and `Competitor` campaigns; a campaign without a type is skipped until it has one. |
| `asa campaigns update <campaign_id>` | at least one of `--name`, `--status`, `--country`, `--daily-budget`, `--target-cpa`, `--bidding-strategy`, `--campaign-type` (alone is a valid change), or the five `--invoice-*` flags together (fixes `MISSING_BO_OR_INVOICING_FIELDS`) |
| `asa ad-groups list` / `get <id>`    | metadata only, like campaigns; numbers come from `asa metrics`              |
| `asa ad-groups create`               | `--campaign`, `--name`, `--default-bid`; Apple also needs `--pricing-model` (default CPC) and `--start-time` (default today). `--automated` = the automated group for Max Conversions: no `--start-time`, no `--status PAUSED`, `--default-bid` optional |
| `asa ad-groups update <id>`          | at least one field; the campaign is resolved server-side, never passed      |
| `asa keywords list`                  | metadata only; **filter by `--ad-group`** — the heaviest read, own budget (30/min, 2 concurrent, 60s cap); `--live-only` keeps ACTIVE keywords whose ad group and campaign are ENABLED and nothing deleted; rows carry `effective_status`, `countries` and the parent statuses |
| `asa keywords duplicates`            | `--app`, optional `--country` (repeatable), `--ignore-match-type`; same text, country and level across ad groups / campaigns; groups with `instances` (campaign, ad group, bid); at most 500 groups, `truncated: true` when capped |
| `asa keywords add`                   | `--ad-group` plus `--text` (repeatable) and/or `--from-file`; max 100 per call; `--origin keyword_suggester` — only if every keyword in this call was taken as is from `asa keywords recommend`. If unsure, omit it. |
| `asa keywords update <id> [<id>...]` | one change applied to every id; `--text` only for a single keyword           |
| `asa negative-keywords list`         | `ad_group_id` is empty for campaign-level rows; `--campaign-level-only` keeps only those |
| `asa negative-keywords add`          | exactly one of `--ad-group` / `--campaign`; `--all-ad-groups` needs `--campaign` |
| `asa search-terms list`              | period flags; filter by `--ad-group` / `--campaign` to build the keyword pipeline; `--overlap-only` keeps Search Match / Max Conversions terms that match a live EXACT keyword of the same app in a campaign covering the term country and are not blocked by a negative; rows carry `is_negated`, `exact_keyword_overlap`, `campaign_external_id`, `ad_group_external_id` |
| `asa search-terms low-volume`        | the terms Apple hides in the regular report, read live for one app: required `--adam-id`; period `--date-from` / `--date-to` (default last 28 days, at most 28); filters `--country`, `--targeting-status` (`new` / `keyword` / `negative`), `--search`, `--min-impressions`; `--order-by`, `--order`; one row per term, country and campaign group with spend and a mark; a row belongs to the app, so pick the campaign or ad group yourself before `asa keywords add` / `asa negative-keywords add` |
| `asa change-history list`            | read live from Apple (proxied from the Apple Ads Platform API; 6 months of history, default last 7 days, at most 14 days per call); required `--campaign-group` (one organization per call, loop over `asa orgs list` for several); default entity types are the campaign domain, `Org` / `AdAccount` cannot be mixed with them; Apple-id filters `--campaign` / `--ad-group` / `--entity-id` / `--user` / `--txn`, enums `--entity-type` / `--event-type` / `--user-type`; `--fields` gives flat field-level rows (page size 10; a larger `--page-size` is refused; a page may expand into at most 20 lookups); `modified_by` is an Apple user id, not an email |
| `asa change-history get <detail_id>` | field-level before/after for one `detail_id` of the list; required `--campaign-group` is the `campaign_group_id` of the list row |
| `asa ads list` / `get <id>`          | `serving_state_reasons` explains a non-running ad; list has no `--app` filter |
| `asa ads create`                     | `--ad-group`, `--creative-id`, `--name`; the creative id comes from `asa creatives list` |
| `asa ads update <ad_id>`             | `--name` and/or `--status`; creative and parent are fixed at creation        |
| `asa product-pages list`             | read-only; filter by `--app`                                                |
| `asa creatives list`                 | the Apple `creative_id` an ad is created against; filter by `--app`         |
| `asa product-pages sync`             | `--adam-id` optional; queued, 200 means already running or nothing to sync  |
| `asa automations list` / `get <id>`  | `status` is 1 for active, 0 for stopped                                     |
| `asa automations create`             | `--file rule.json` (or `-` for stdin), which must carry exactly one action and one condition; `--run-now` queues the first run; for an `add-as-keyword-to` action the params come from `--target-ad-group` (repeatable UUID), `--match-type`, `--cpt-bid-type`, `--cpt-bid`, `--negate` / `--no-negate`, `--skip-enable-duplicates` (search-term rules), `--pause-original` (targeting-keyword rules) — see README for the rule.json schema |
| `asa automations update <id>`        | `--stop` / `--start` / `--name` / `--file`; the file must not carry `internal_id`; the same action flags as `create` — passing one reads the rule, rebuilds `actions[0].params` and writes the whole `actions` list back (two calls, overwrites a concurrent dashboard edit), which is also how a rule with the wrong `params` shape is repaired |
| `asa automations run <id>`           | queued, prints a run ID; `--dry-run` evaluates without touching Apple        |
| `asa automations runs <id>`          | past runs, including dry runs                                               |
| `asa keyword-autopilot list`         | enrolled keywords (50 a page, max 200); each row's `internal_id` is the autopilot keyword id; filters `--status`, `--paused-code` (repeatable), `--enabled` / `--no-enabled` (the keywords the autopilot does not manage: unenrolled, awaiting activation, or paused by you in Apple Ads); the Apple bid is as last synced; `target_cpp` and `cap` are the ones in effect at the last check; `final_target_cpp` is the target the keyword moves toward, at most 15% per check, and `target_source` says where it comes from: `client` (your own target for the app and country, `budget-autopilot set-target`) or `enrollment` (the target the keyword was enrolled with); each row carries the app's `mode` |
| `asa keyword-autopilot get <keyword_id>` | one keyword's card: current epoch and recent decisions, the target in effect with `target_source` and the app's `mode` as in `list`; takes the autopilot keyword id |
| `asa keyword-autopilot enroll`       | `--targeting-keyword` (the `internal_id` from `asa keywords list`, not an autopilot id), `--target-cpp` (target cost per paying user in the currency of your Apple Ads account, the keyword's bid currency, nothing converted; not a custom product page); optional `--cr2-prior` and `--cr3-country` (your own install-to-trial and trial-to-paid shares, each above 0 and up to 1; both or neither, both need `--cap`; the keyword then stands on them, `economics_source: client`), `--cap` (required when the keyword is on `app_average` or on your pair, else 422 `enrollment_cap_required_error`; used as given instead of the computed cap; limits raises while the keyword ramps and is tested, a `working` or `provisional` keyword may be bid above it), `--country` (required for a multi-country campaign), `--aggressiveness` (multiplier of the computed cap, no effect with `--cap`); one keyword per call; refused (422) for a Maximize Conversions campaign, one outside App Store search results, a multi-country one and a company at its keyword limit (`enrollment_company_limit_error`); for an ad group or campaign use `bulk-enroll` |
| `asa keyword-autopilot bulk-enroll`  | exactly one of `--ad-group`, `--campaign` (UUID) and `--keywords-file` (JSON list of 1 to 200 `{targeting_keyword_internal_id, cap?, target_cpp?}`; a `cap` is used as given, a keyword without one gets the computed cap only on its own country data and is skipped as `cap_required` on the app average or on the stated pair, one without `target_cpp` gets `--target-cpp`; unknown ids count as `not_found`), `--target-cpp`; optional `--country`, `--aggressiveness` (no `--cap` flag), `--cr2-prior` with `--cr3-country` (both or neither, only with `--keywords-file`, for every listed keyword), `--no-wait`, `--poll-interval`, `--timeout`; connects every eligible keyword as one background operation, the autopilot then changes their bids; places go by the company limit to the keywords with the highest 28-day spend; no cancel; asks first, `--yes` under `--json`; waits and prints the summary by reason; after the timeout prints the operation id and exits 0; same `--idempotency-key` replays |
| `asa keyword-autopilot bulk-status <operation_id>` | one operation: `status` (`queued`, `running`, `succeeded`, `failed`), `considered`, `enrolled`, `ranked_without_spend`, `company_limit`, `connected_total` and the `skipped` count per reason; unfinished after 90 minutes reads as `failed`; 404 `enrollment_operation_not_found_error`; `--json` unchanged |
| `asa keyword-autopilot eligibility`  | `--targeting-keyword` (repeatable, 1 to 200 ids, at most 5 apps per call), optional `--target-cpp` (account currency) and `--country` for every keyword; reads only, no confirmation; one line per keyword with the `reason` when not eligible (new: `maximize_conversions`, `not_search_results`, `multi_country`, `company_limit_reached` with the company limit and the connected count); an eligible keyword shows `economics_source` (`country` or `app_average`); `default_cap` only with a target and an eligible keyword, with `suggested_start_bid` next to it; for `app_average` it is the recommended value to pass as `--cap` (a hint, nothing is written); `eligible: true` is not a guarantee, enrollment also checks write access |
| `asa keyword-autopilot status`       | `enabled`, `apps` (each app's `adam_id` and `mode` `dry_run` / `live` / `off`: the mode is per app and effective, so an app in Off reads `off`, and otherwise while the autopilot is off or Live is closed every app reads `dry_run`; a new app starts in dry run, where nothing is sent to Apple Ads), company `dry_run` / `mode` (`live` when any app is Live), `effective_enabled`, `live_available` |
| `asa keyword-autopilot update`       | `--enable` / `--disable` (the whole autopilot, app modes kept), or `--mode dry_run` / `live` / `off` with `--adam-id <id>` (one app) or `--all-apps` (the apps the autopilot drives and those that already have a mode; an app set up later starts in dry run); `off` leaves the app alone (no bid changes, targets and settings kept), and `dry_run` / `live` on an app in Off turns it back on; no flag, `--mode` without an app, or `--mode` with `--enable` / `--disable`: exit 2; already set that way: says so, exit 0, nothing sent; `--mode live` while Live is unavailable: error, exit 1, nothing sent; Live warns on stderr first; no "not connected" state; in dry run a pause is only logged, the keyword stays under review, and nothing from dry run is replayed after Live |
| `asa keyword-autopilot unenroll <keyword_id>` | takes the keyword off the autopilot; bid and Apple status stay as they are; enrolling it again starts the test over |
| `asa keyword-autopilot decisions`    | action and alert decisions, newest first; `--date-from` / `--date-to` (date or datetime, default the last 7 days), `--keyword`, `--severity`, `--limit` (default 100, max 500), `--offset`; feeds are newest first and the default end is "now" at every call, so page with a fixed `--date-to` (the "More decisions follow" hint prints the one to reuse); a date that is not a real calendar date exits 2 |
| `asa keyword-autopilot report`       | `--date-from` / `--date-to` (`YYYY-MM-DD`, at most 60 days, default the last 7); heavy: 6/min, one at a time per company, cancelled after 50s; refused above the company keyword limit (50000 by default, raised per company on the Adapty side; the window does not change it) or 50000 journal entries (a narrower window helps); `--json` carries the daily rows |
| `asa budget-autopilot status`        | `apps` (each app's `adam_id` and `mode` `dry_run` / `live` / `off`: the mode is per app and effective, so an app in Off reads `off`, and otherwise while the autopilot is off or Live is closed every app reads `dry_run`; a new app starts in dry run), company `dry_run` / `mode` (`live` when any app is Live), `live_available`, last run, managed campaigns, spend guard alerts; `enrolled: false` when the company is not connected |
| `asa budget-autopilot enroll`        | connects the company to the budget autopilot, on, in dry run (nothing is written to Apple Ads); already connected: says so, exit 0, nothing sent; go Live with `update --mode live --adam-id <id>` or `--all-apps` |
| `asa budget-autopilot update`        | `--enable` / `--disable` (the whole autopilot, app modes kept: `--enable` makes the apps already in Live write again), or `--mode dry_run` / `live` / `off` with `--adam-id <id>` (one app) or `--all-apps` (`off` leaves the app alone: its campaigns are not moved nor used as donors or receivers, targets and settings kept; `dry_run` / `live` on an app in Off turns it back on); no flag, `--mode` without an app, or `--mode` with `--enable` / `--disable`: exit 2; not connected (run `asa budget-autopilot enroll` first), or `--mode live` while Live is unavailable: error, exit 1, nothing sent; already set that way: says so, exit 0, nothing sent; before Live it lists the campaigns that go live (on a company that is off, at the later `--enable`); budget moves only between campaigns of apps in the same mode (a Live app with one campaign gets no transfer), and Live app campaigns are locked, Preview ones released |
| `asa budget-autopilot fronts`        | managed and excluded campaigns with budgets and pending changes, each with its app's `mode`; `--campaign-group`, `--adam-id`; not paginated |
| `asa budget-autopilot candidates`    | optional `--adam-id`, `--country`, `--no-campaigns` (rows only; the full answer is ~128 KB for hundreds of campaigns); per app and country: estimated `target_cpp` (null with `target_cpp_reason`) and the client's own `client_target_cpp` (null when not set), observed `cpp`, spend, payers, counts, all in the row's `currency` (the account currency; null means USD, never convert); then campaigns with their own `currency`, `skip_kind` (incl. `skipped_unsupported_setup`) and a mixed roles hint; `target_cpp` is what a paying user brings in over 180 days, `cpp` covers the 28 mature days ending at `data_complete_through` (rules in `docs/agent/asa-management.md`); works before the company is connected, writes nothing; slow (up to 45 s); 6/min, one at a time per company, cut at 50s (`504 cli_read_timeout`); call once |
| `asa budget-autopilot decisions`     | transfers, skips, spend guard pauses, newest first, each with its own `mode`; same window and paging rules as the keyword feed (fixed `--date-to`), default `--limit` 20 (max 200); filters `--severity`, `--decision-kind`, `--execution-status` (repeatable), `--campaign`, `--campaign-group`, `--adam-id` |
| `asa budget-autopilot exclude <campaign_id>` | the autopilot stops managing the campaign; its budget stays, applied changes are not reverted |
| `asa budget-autopilot include <campaign_id>` | lifts the exclusion; the next weekly run decides whether the campaign is managed again |
| `asa budget-autopilot set-target`    | `--adam-id`, `--country`, `--target-cpp` and `--currency` (the account currency, as `candidates` shows it on the row; another currency is refused); sets the client's own target for the app and country: keyword autopilot bids move toward it from each keyword's next check, at most 15% per check, budgets from the next weekly review; works without the budget autopilot while a keyword is enrolled in the keyword autopilot, with neither: 404 `budget_autopilot_not_enrolled_error` |
| `asa budget-autopilot reset-target`  | `--adam-id`, `--country`; keyword autopilot bids go back to each keyword's enrolled target from its next check, budgets to the estimated target from the next weekly review; no body, empty answer |
| `asa budget-advisor summary`         | the advisor's latest daily screen: period, `state`, expected revenue a month as a USD fork from raises and moves, live recommendations counted by kind and status, apps, client targets; 404 `budget_advisor_not_enabled_error` until the Adapty team switches it on |
| `asa budget-advisor list`            | live advice in screen order, not paginated; filters `--kind` (`add` / `move` / `check` / `early`), `--status`, `--confidence` (repeatable), `--adam-id`, `--campaign-group`; budgets and variants in the campaign `currency`, never convert |
| `asa budget-advisor get <recommendation_id>` | one advice: reasons, variants, `managed_by` (apply is refused while not empty), last action, `followup_3d` / `followup_7d`; the human view ends with the apply and dismiss commands pinned to the card's `refreshed_at` |
| `asa budget-advisor apply <recommendation_id>` | writes the budget to Apple Ads at once, asks first; `--yes` only with `--refreshed-at` and the amount (the preview's exit-2 message gives the exact command), and advice issued again since stops it (exit 4, nothing sent); an unfinished apply is finished only with `--resume <action_id>` (its rule set is not shown by the service); at a terminal the card is read again after the `y`; default the recommended variant, or `--variant` / `--daily-budget` (two decimals); `--insurance` / `--season-return` for raises only; exits 4 without sending for closed, advice-only, cross-currency or managed advice; the key and the repeat command go to stderr before the send (repeat within 10 minutes after exit 5); a half-done move (207, receiver `refused` or `unknown`) is finished by the `--resume` command the warning prints, without `--idempotency-key` |
| `asa budget-advisor dismiss <recommendation_id>` | required `--reason` (`disagree` / `no_budget` / `handled_elsewhere` / `other`), optional `--comment` (500 characters); `--yes` only with `--refreshed-at`, and on a half-done move with `--abandon <action_id>` (the unfinished apply it ends for good; the preview's command names it); only `open` or `partial` advice (exit 4 while `applying`); changes no budget, hidden for 14 days |
| `asa budget-advisor journal`         | applies and dismissals, newest first; `--date-from` / `--date-to` (UTC days), `--campaign`, `--action-type`, `--page`, `--page-size` (max 200); `--followups` adds the day-3 and day-7 results (one read per raise or move) |
| `asa metrics`                        | `--entity`, `--date-from`, `--date-to`; `--metric` repeatable, `--group-by`, `--order-by`, `--by-days` (max 16), `--order-by-day`; one server-sorted row per entity — top-N is one call; `meta.units` gives the unit per metric, `meta.warnings` the caveats; cohort windows past `meta.max_valid_day` are `null` |
| `asa metrics overview`               | same, plus `--period-unit` (day/week/month/quarter/year); account totals + per-period series in one call |
| `asa competitors summary`            | `--app-ids` (1–5 Apple App Store IDs, comma-separated); last full month, all countries, no period/country flags; slow on a cold cache |

Filters on list commands — they narrow the query, not the printed page, so always scope a read:

| Filter             | Lists that accept it                                                   |
|--------------------|------------------------------------------------------------------------|
| `--campaign-group` | every list below                                                        |
| `--app`            | campaigns, ad groups, keywords, negative keywords, search terms, product pages, creatives |
| `--campaign`       | ad groups, keywords, negative keywords, search terms, ads               |
| `--ad-group`       | keywords, negative keywords, search terms, ads                          |
| `--status`         | campaigns, ad groups (`ENABLED`/`PAUSED`), keywords (`ACTIVE`/`PAUSED`), ads |
| `--search`         | every list except product pages and creatives                           |
| `--campaign-level-only` | negative keywords: only campaign-level rows (`ad_group_id` is null)  |

Id filters are repeatable and take the UUIDs from the matching list command; an id owned by another company
matches nothing, so the page comes back empty rather than erroring.

Before running any of these:

- **Writes reach Apple directly** and take seconds. Each writing command prints the body it will send and asks
  for confirmation; `--yes` skips the question, and in a pipe or under `--json` the command refuses rather than
  hanging. There is no server-side preview, but every write sends an `Idempotency-Key` header — auto-generated
  per invocation, or pinned with `--idempotency-key <key>` on any mutating command. A repeat with the same key
  and body within 24 hours replays the stored result (the CLI prints "Already applied earlier") instead of
  creating a second entity; the same key with a different body fails with `422 cli_idempotency_key_reuse`, and
  a concurrent duplicate with `409 cli_idempotency_in_progress`. One network error is retried automatically
  with the same key.
- **Budget always means `--daily-budget`.** Apple does not support lifetime budgets; if the user gives a total
  for a period, divide it by the number of days and confirm the daily amount.
- **A campaign serves only when the campaign, its ad groups and its keywords are all enabled** (`ENABLED`;
  keywords `ACTIVE`). Create them `PAUSED` only if the user asks; after setup, list anything still paused and
  offer to enable it.
- **Keyword and negative-keyword calls are batches.** One bad ID fails the whole batch before Apple is
  called; Apple may still reject individual items, and each rejection comes back with its reason.
- **Analytics budgets are tight and per company**: `metrics`/`metrics overview` get 5 calls/min (max 2 per
  10s) and share a 2-concurrent pool with the search-terms list (`429 cli_analytics_busy`); search terms and
  competitors get 30/min; keyword lists 30/min on their own 2-concurrent pool; catalog reads 120/min; writes
  20/min. Every 429 carries the exact wait in `Retry-After`; the CLI waits it out and retries once by itself
  (up to 60s, cool-downs excluded), so a surfaced 429 means the retry failed too. A 429 is a strike only when
  the same command is refused again before its previous `Retry-After` has run out; 20 strikes within 5 minutes
  put the token into a cool-down (`429 cli_cooldown_active`, escalating 5m → 30m → 3h). Retrying during the
  pause does not extend it, but the cure is fixing the request, not hammering. Answer questions with the
  fewest calls — recipes in `asa-agent-playbook.md`.
- **`--page-size` goes up to 1000 on asa commands** — one big page always beats a pagination loop, and
  `meta.pagination.count` answers "how many" without reading the rows.
- **Money flags take a bare amount** (`--daily-budget 50`); `--currency` is optional: omitted, the CLI uses the currency of the campaign group (extra reads of the entity and `asa orgs list`; `keywords update` needs all groups to share one currency), and the server rejects a mismatch with 422 `cli_currency_mismatch`.
- Anything owned by another company reads as missing, so a 404 means "not yours, or not there".

## Refund Saver (`refund-saver` topic)

Refund Saver of one app: the switch, the refund preference of each store, store readiness, the settings of one
profile, the handled refund requests and the metrics. Every command takes `--app`. Refund Saver is a paid
add-on. The account owner manages it in Billing in the Adapty dashboard, not with the CLI. The full agent guide is `docs/agent/refund-saver.md`
in the adapty-cli repository.

| Command                                     | Required flags / notes                                                  |
|---------------------------------------------|-------------------------------------------------------------------------|
| `refund-saver get`                          | `--app`; `enabled` and the preference of each store                     |
| `refund-saver on`                           | `--app`; turns it on in both stores; can be refused with 409 (exit 4); prints the server note (`billing_note`) |
| `refund-saver off`                          | `--app`; turns it off in both stores; `billing_note` is null; does not cancel the Refund Saver add-on |
| `refund-saver update`                       | `--app`; at least one of `--app-store-preference`, `--needs-consent`/`--no-needs-consent`, `--play-store-preference` |
| `refund-saver readiness`                    | `--app`; each store ready or not, and the setup it misses               |
| `refund-saver profile get <profile_id>`     | `--app`; `custom_preference` and `consent` of one profile               |
| `refund-saver profile update <profile_id>`  | `--app`; at least one of `--custom-preference`, `--consent`/`--no-consent` |
| `refund-saver requests`                     | `--app`, `--date-from`, `--date-to`; optional `--store`, `--page`, `--page-size`; newest first |
| `refund-saver metrics`                      | `--app`, `--date-from`, `--date-to`; optional `--store`                 |

```sh
adapty refund-saver on --app APP_UUID --json
adapty refund-saver requests --app APP_UUID --date-from 2026-10-01 --date-to 2026-10-31 --store app_store --json
```

- **Refusals of `on`**: the API can refuse `on` with 409 (exit 4). A refusal changes nothing; read `error.code` in
  `--json`: `refund_saver_addon_inactive` (the Refund Saver add-on is not active for this account; ask the account
  owner to turn it on in Billing in the Adapty dashboard, then retry), `refund_saver_apple_credentials_invalid` (the
  Apple credentials of this account (the App Store Connect API key) do not work; `adapty stores status` shows whether
  that key is set (`adapty stores app-store check` does not test it); write a working key with
  `adapty stores app-store set --app-store-connect-key-file`, then retry),
  `refund_saver_addon_unavailable` (Refund Saver cannot be turned on for this account; do not retry, contact Adapty
  support).
- **Edit rights**: `on`, `off`, `update` and `profile update` need edit rights in the company that owns the app. An
  account that can view the app but not change it gets 403 `edit_rights_required` (exit 3) and nothing changes; do
  not retry until a company owner or admin grants edit rights.
- **`billing_note`**: `on` answers with a note (`billing_note` in `--json`); the CLI prints it. `off`: `billing_note`
  is null.
- **Dates** are UTC days on the date the request was handled; a reversed range is an empty answer.
- **Profile ID** is the Adapty profile ID (UUID), not the customer user ID.

## Stores (`stores` topic)

The store connection of one app: the status with the notification URLs and the FunnelFox Billing connection (no next
step), the store catalog to link from, the App Store and Google Play keys, the key checks and the test notifications.
Every command takes `--app`. No answer holds a key.
The full agent guide is `docs/agent/stores.md` in the adapty-cli repository.

| Command                                     | Required flags / notes                                                  |
|---------------------------------------------|-------------------------------------------------------------------------|
| `stores status`                             | `--app`; each key set or not with its IDs, the valid marks and the notification state with the App Store server notification URL (`app_store.notifications.url`) and the Google Play push URL (`play_store.notifications.url`); the FunnelFox Billing connection (`funnelfox_billing`: `connected`, the organization IDs, `payment_provider_type`, `can_create_products`, `checkout_settings`); start here |
| `stores catalog`                            | `--app`, `--store` (`app_store` / `play_store` / `funnelfox-billing`), `--period` (the period of the product to link: `weekly` … `annual`, `lifetime`, `nonsubscriptions`, `uncategorised`, `consumable`); the products of the store to link, one page, read only; FunnelFox Billing items have `store_product_id`, `price_id`, `product_title`, `price`, `intro`, `in_sandbox`, `linked_in_other_app` and `vendor_product_id` |
| `stores funnelfox-billing checkout-settings set` | `--app`, `--template` (`express` / `wallet-first` / `tiles` / `classic`), exactly one of `--app-return-url <url>` and `--no-app-return-url`; `--yes`; writes both web checkout settings in one request (both required; the CLI never fills one in from the stored ones: read them in `stores status`, `funnelfox_billing.checkout_settings`); works for an app not connected too; a change reaches the production checkout up to a minute later |
| `stores app-store set`                      | `--app`; at least one of `--apple-app-id`, `--in-app-purchase-key-file` (with `--in-app-purchase-issuer-id`, `--in-app-purchase-key-id`), `--shared-secret-file`, `--promotional-offers-key-file` (with `--promotional-offers-key-id`), `--app-store-connect-key-file` (with `--app-store-connect-issuer-id`, `--app-store-connect-key-id`); `--replace`, `--yes`; with no separate key, Adapty also saves the In-App Purchase key as the promotional offers key when the app has none or one with the same key ID; `written` of the answer names each place saved or kept |
| `stores app-store check`                    | `--app`; a result for each App Store key that has a check (none for the App Store Connect API key); writes nothing |
| `stores app-store test-notification`        | `--app`; answers `pending` with `test_notification_token` and `requested_at`, or `not_received` with the `cause` |
| `stores app-store test-result`              | `--app`, `--token`, `--requested-at`; `received`, `pending` or `not_received` with the `cause` |
| `stores play-store set`                     | `--app`, `--service-account-key-file`; `--replace`, `--yes`; the answer names the topic to paste into Play Console and `topic_created` |
| `stores play-store create-topic`            | `--app`; `--yes`; creates the topic and the Adapty push subscription again, after the service account got the Pub/Sub rights |
| `stores play-store check`                   | `--app`; the result of the stored Google key; writes nothing            |
| `stores play-store test-notification`       | `--app`; publishes a test message to the topic; answers `requested_at`  |
| `stores play-store test-result`             | `--app`, `--requested-at`; `received`, `pending` or `not_received`      |

```sh
adapty stores status --app APP_UUID --json
adapty stores catalog --app APP_UUID --store funnelfox-billing --period monthly --json
adapty stores app-store set --app APP_UUID --in-app-purchase-key-file AuthKey_ABC123DEFG.p8 --in-app-purchase-issuer-id ISSUER_UUID --in-app-purchase-key-id ABC123DEFG --yes
adapty stores play-store set --app APP_UUID --service-account-key-file service-account.json --yes
```

- **FunnelFox Billing**: `funnelfox_billing.connected` false in `stores status` means the app has no FunnelFox Billing
  organization; the user connects it in the Adapty Dashboard, App settings → FunnelFox Billing (a code goes to their
  email). Never try to connect it with the CLI. To link an existing price, pick an item of `stores catalog --store
  funnelfox-billing --period <period of the product>` and run `products store-products upsert` with
  `{"store":"funnelfox-billing","product_id":"<store_product_id>","price_id":"<price_id>"}`. Never link an item with
  `linked_in_other_app: true`: another app of the same organization links it, one purchase would be recorded in both
  apps, and the server refuses it (`funnelfox_billing_price_linked_in_other_app`). `in_sandbox: false` is fine: Adapty
  copies it into the sandbox organization on the link. To create a new price, use `products push --store
  funnelfox-billing --price-id <new ID>`.
- **Checkout settings**: `checkout-settings set` sends `--template` and the app return URL together (`--app-return-url`
  or `--no-app-return-url`, which removes the "Back to the app" button). To change one, read the other from
  `stores status` and pass it unchanged. A URL needs `<scheme>://` and not `http`, `javascript` and the like (400
  `base_error` on `app_return_url`). The template applies to a Primer checkout only.

- **Keys come from files**: a key comes only from its file or from stdin (`-`), never from a flag value; a key given
  as a flag value is refused with exit 2 and the error does not print it. An extra argument of a `stores` command,
  also one before the flags, is refused with exit 2 and is not printed. Pass each key file by path and never print
  its content.
- **Confirmation**: the writes ask first; with `--json`, a pipe or the key on stdin (also at a terminal) they
  exit 6 without `--yes`.
- **Replace**: the CLI reads nothing before a write. The server refuses a write over a stored key (409
  `store_key_already_set`) and names the stored key; in a terminal the CLI asks a second time with that text, also
  with `--yes`, and on a yes sends the write again as a replace; with no terminal it exits 6 with that text unless
  `--replace --yes` was given. Get a separate yes to the replacement first: a replaced key cannot be restored.
- **Edit rights**: every command but `status` and `catalog` needs edit rights (403 `edit_rights_required`, exit 3).

## Analytics (`analytics` topic)

The analytics of one app as the Adapty dashboard shows them, from the Developer API with the same token. Read-only;
every command takes `--app`. The full agent guide is `docs/agent/analytics.md` in the adapty-cli repository.

| Command                | Required flags / notes                                                        |
|------------------------|-------------------------------------------------------------------------------|
| `analytics catalog`    | `--app`; the six operations with options, groupings and filter keys, every chart and conversion id, every filter dimension |
| `analytics values`     | `--app`, `--dimension`; the exact values a data command's filter takes |
| `analytics chart`      | `--app`, `--chart`, `--date-from`, `--date-to`; optional `--compare-from`/`--compare-to`, `--group-by`, `--filter dimension=value[,value]`, `--granularity`, `--revenue-basis`, `--timezone`, `--csv` |
| `analytics conversion` | `--app`, `--conversion`, `--date-from`, `--date-to`; optional `--compare-from`/`--compare-to`, `--group-by`, `--filter`, `--granularity`, `--timezone`, `--csv` |
| `analytics funnel`     | `--app`, `--date-from`, `--date-to`; optional `--group-by`, `--filter`, `--timezone`, `--csv` |
| `analytics retention`  | `--app`, `--date-from`, `--date-to`; optional `--group-by`, `--filter`, `--use-trial`, `--timezone`, `--csv` |
| `analytics ltv`        | `--app`, `--date-from`, `--date-to`; optional `--group-by`, `--filter`, `--revenue-basis`, `--period-type`, `--renewal-days`, `--timezone`, `--csv` |
| `analytics cohort`     | `--app`, `--date-from`, `--date-to`; optional `--filter`, `--granularity`, `--revenue-basis`, `--period-type`, `--renewal-days`, `--timezone`, `--csv` |

```sh
adapty analytics chart --app APP_UUID --chart revenue --date-from 2026-07-01 --date-to 2026-09-30 --group-by country --json
```

- **One shape for all six**: `data.value` is the number of the period, `data.segments` starts with the total
  (`is_total` true), and each group's `key` is the raw value the backend gives for that group (a "No Data" group
  can have `null`, `""`, `"None"` or the zero UUID `00000000-0000-0000-0000-000000000000`; a funnel group's `key` is
  its title, such as `Pro annual`, and can repeat: every group stays a row). Tell the total by `is_total`, never by a
  null `key`. No rows: `segments` is
  `[]` and the human view prints `No data for this period.`
- **`0` is a real zero; `null` means no value** (an LTV period not reached, a cohort without a prediction).
- **Filter** with values from `analytics values`, not with group keys: a key is not promised to be a filter
  value. Values are exact (an empty one too); write a comma inside a value as `\,`. For a product
  copy the whole `store_product_id` value, for example `app_store:com.example.monthly` or, with its base plan,
  `play_store:com.example.monthly:base-plan`. A value that matches nothing gives an empty answer, not an error.
- **Group by product** with `store_product_id`, not `product`. The `installs` and `arpu` charts take neither this
  grouping nor this filter.
- **`--revenue-basis` on `chart`** is only for money charts (`takes_revenue_basis` in the catalog), for example `revenue`,
  `mrr`, `arr`, `arppu`, `arpu` and `refund_money`. The API refuses it on every other chart, such as `installs`.
- **Never add `analytics` numbers to `attribution` numbers**: ad-network questions (campaigns, spend, ROAS) belong
  to `attribution`.
- **Compare** only with `chart` and `conversion` (`data.compare`); the other queries cannot keep two periods apart.
- **Outputs**: a short table (default: one row per group, total first, the main numbers and one column per date,
  step or period, money with 2 decimals, `—` for null; the group title, not its key), the API answer (`--json`), or a CSV made from it (`--csv`, one row per group,
  total first; a compared period in `compare.*` columns, the answer's numbers in `data.*` and `meta.*` columns; no
  groups: the header only, and the summary on stderr).
- **Errors**: bad input exits 2 before any request; a server refusal exits 4 with its error code; each analytics
  route has its own rate limits: 25 requests per 10 seconds per app and 360 per minute for all callers
  together. Over a limit, the command exits 4 with the wait (`retry_after_seconds` in `--json`).

## Attribution (`attribution` topic)

Cross-network attribution analytics, the numbers of the Attribution dashboard, from a different service behind the same token.
Read-only. `report` and `values` take `--app` and a day range in the app timezone; the two catalogs take no
app. Without Attribution access `report` and `values` answer `402 attribution_access_required`. The full
agent guide is `docs/agent/attribution.md` in the adapty-cli repository.

| Command                  | Required flags / notes                                                        |
|--------------------------|-------------------------------------------------------------------------------|
| `attribution metrics`    | no flags; the metric catalog: names, `unit`, `d{N}_` patterns, `denominator`, `spend_based`, and `limits` (every report cap as a number) |
| `attribution dimensions` | no flags; what a report can group and filter by; `identity: id` marks campaign, ad set and ad |
| `attribution values`     | `--app`, `--date-from`, `--date-to`, `--dimension`; optional `--revenue-basis`; exact filter values, with campaigns, ad sets and ads as id, latest name and channel |
| `attribution report`     | `--app`, `--date-from`, `--date-to`, `--metrics` (max 25), `--group-by`; `--granularity` required with `--group-by date` and only then; optional `--filter dimension=value[,value]` (repeatable, one per dimension), `--revenue-basis` (default `gross`), `--sort field:desc`; rows plus `totals` in one call |

```sh
adapty attribution report --app APP_UUID --date-from 2026-08-01 --date-to 2026-08-31 --metrics spend,installs,d7_roas --group-by campaign --sort spend:desc --json
```

Before running any of these:

- **Discover, don't guess.** Read `attribution metrics`, then `attribution dimensions`, then `attribution values`
  when filtering, then run `report`. One unknown metric fails the whole report with
  `422 attribution_unknown_metric`.
- **`null` means not computable, never zero**: a ratio with a zero denominator, a missing prediction, or
  spend-based metrics (spend, impressions, network clicks, and metrics over them) where the channel has no Attribution
  ad-spend source (today `apple_search_ads`): on its rows, on every row and in `totals` when the `channel` filter
  keeps only such channels, and for spend-based ratios and profit in `totals` once any row lacks spend. A row that
  mixes channels counts spend from `facebook`, `tiktok`, and `google` only. The table view prints `—`.
- **Units**: money in USD, percent on a 0–100 scale (`roas` 150 = 150%), `ipm` per 1,000 impressions.
- **Cohorts and predictions**: `d{N}_revenue`, `d{N}_roas` and the like take any N from 0; a horizon longer than
  the days from `--date-to` to today (app timezone) is not reached yet. `d{N}_predict_*` needs `--group-by date --granularity day` and
  N ≤ 365.
- **Caps**: 31 days by day, 180 by week, 366 by month, quarter or year, 92 without a date grouping; 10,000 rows,
  4 prediction horizons. Coarsen `--granularity` instead of splitting calls (`422 attribution_query_too_large`).
  More than 25 metrics, or more than 100 values in one filter, is `422 attribution_validation_error`.
  `attribution metrics` returns every cap in `data.limits`.
- **Timezone**: the app's reporting timezone shows only as `meta.query.timezone` in a `report` or `values` answer;
  a one-day `values` call with `--json` is the cheapest way to read it.
- **Campaign, ad set and ad filter by id**, never by name; the name shown is the latest within the period.
  Organic and store-referrer rows have no id and cannot be filtered by one. One `--filter` per dimension, its values
  matching any of them; filters on different dimensions combine with AND.
- **Errors**: exit 4 with the service `error_code`. Never retry `402` or `404`. `report` and `values` are sent
  once; on `429 attribution_busy` or a 503, wait the `retry_after_seconds` from the `--json` error before
  running the query again.
- **`asa` or `attribution`**: Apple-reported ad data comes from `asa`; cross-network attribution, predictions and
  dashboard parity come from `attribution`. Never sum numbers across the two topics.

## Validation Rules

- `--app` must be a valid UUID
- `--product-id`, `--paywall-id`, `--access-level-id` must be valid UUIDs
- `--period`: weekly | monthly | two_months | trimonthly | semiannual | annual | lifetime | consumable
- `--platform`: ios | android (repeatable for apps create)
- `--platform ios` requires `--apple-bundle-id`; `--platform android` requires `--google-bundle-id`
- Android subscription products (not `lifetime` or `consumable`) require `--android-base-plan-id` with `--android-product-id`
- `--page` min 1, `--page-size` max 100
- `--audiences` must be a valid JSON array; each entry has an explicit `content_type` (`paywall`, `flow`, `ab_test`, `flow_ab_test`, `cross_ab_test`, `flow_cross_ab_test`) and its required id (`paywall_id`, `flow_id`, `ab_test_id`); each entry's `segment_ids` array length 0 or 1
- On `placements create`/`update`: exactly one of `--audiences` or `--paywall-id` (passing both or neither errors)
