<a href="https://adapty.io/?utm_source=github&utm_medium=referral&utm_campaign=adapty-cli">
    <img src="https://adapty-portal-media-production.s3.amazonaws.com/github/logo-adapty-new.svg">
</a>

# Adapty CLI

[Adapty Developer CLI](https://adapty.io/docs/developer-cli). Manage apps, products, paywalls, placements, flows, and access levels from your terminal.

## Installation

```sh
npm install -g adapty
```

Requires Node.js 22 or 24. Node 18 and 20 are past end-of-life and are not supported.

## Authentication

```sh
adapty auth login
```

Opens browser for OAuth device flow. Token is stored in `~/.config/adapty/config.json`.

Override with `ADAPTY_TOKEN` environment variable:

```sh
ADAPTY_TOKEN=your-token adapty apps list
```

In a script, set `ADAPTY_REGION` (`us` or `eu`) together with `ADAPTY_TOKEN`: without it the command takes the region of the saved login, which can belong to another account.

Other auth commands:

```sh
adapty auth whoami     # verify token, show user info
adapty auth status     # show local auth state
adapty auth logout     # clear stored credentials and migration selection (local only)
adapty auth revoke     # revoke active token and clear matching credentials and selection
```

`auth revoke` uses `ADAPTY_TOKEN` when set, otherwise the stored token. A different token in the
session file is preserved. After revoking an environment token, unset `ADAPTY_TOKEN`; a preserved
stored session will then become active again. With no token, revoke succeeds without a request
and returns `{"status":"not_authenticated"}` under `--json`.

`auth logout` removes the saved migration selection even without stored credentials or with a
malformed context. `auth revoke` removes selection only after server success and only when it
belongs to the revoked token. Failed revocation preserves both files. Both cleanup operations
are attempted independently; incomplete cleanup returns exit 1 (`auth_cleanup_failed`). If the
server already revoked the token, the error says so: fix local files without repeating revocation.
Environment variables remain in the parent shell; unset `ADAPTY_TOKEN` and `ADAPTY_MIGRATION`
there when needed.

## Commands

All resource commands require `--app APP_ID` (UUID). Use `adapty apps list` to find your app ID.

### Apps

```sh
adapty apps list [--page N] [--page-size N]
adapty apps get APP_ID
adapty apps create --title "My App" --platform ios --apple-bundle-id com.example.app
adapty apps update APP_ID [flags]
```

### Products

```sh
adapty products list --app UUID [--page N] [--page-size N]
adapty products get --app UUID PRODUCT_ID
adapty products create --app UUID --title ... --period monthly --access-level-id UUID [--price-usd 9.99] [store binding flags]
adapty products update --app UUID PRODUCT_ID [--title ...] [--access-level-id UUID] [--price-usd 9.99]
adapty products delete --app UUID PRODUCT_ID [--yes]
adapty products store-products list --app UUID --product UUID
adapty products store-products upsert --app UUID --product UUID --file store-product.json [--yes]
adapty products store-products delete --app UUID --product UUID STORE_PRODUCT_ID [--yes]
```

`products delete` deletes the product in Adapty only: the product in App Store or Google Play stays, remove it in the
store. The server refuses a product that a paywall, a flow (archived flows too) or a virtual currency uses, and names
them; there is no restore. In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given.

`products get` shows the USD price and the `store_status` of each store product. `update` reads the product and writes it
back whole. The USD price is set once, while the product has none; a set price stays, and `--price-usd` on such a
product exits 4 with the code `price_usd_not_applied`, after saving a title or access level given with it. To make a product in the stores,
create it without a store binding and with `--price-usd`, then run `products push`; a store binding on `create` means
the product already exists in that store. `--period consumable` or `lifetime` is a one-time purchase: its Google Play
binding has no base plan. `store_status` `action_required` is the user's step in the store console: in App
Store Connect, for example, submit the first subscription with an app version or set the app Privacy Policy URL; in Play Console,
activate the base plan.

`products store-products` is the store products of an existing product, as the dashboard reads and writes them.
`list` prints each store product with its `vendor_product_id`; an item is a valid upsert body (except an old FunnelFox
Billing one with `price_id` null, which the server refuses). `upsert --file` sends one
store product with `store` (for example `{"store":"app_store","app_store_id":"com.example.pro"}`) as it is: a store
with no store product gets it, and a store product with other IDs is replaced, with its plans.
An upsert with the same IDs rewrites the stored store product: it clears store_status, the App Store subscription_group_id and the Google Play fallback product.
`delete` takes the `vendor_product_id` and answers `{id, deleted: true}`; the product in the store stays. `upsert` and `delete` ask first (`--yes`; exit 6 without a terminal).

### Push to the stores, groups and prices

```sh
adapty products push PRODUCT_ID --app UUID --store play_store --store-product-id ID --android-base-plan-id ID
adapty products push PRODUCT_ID --app UUID --store app_store --store-product-id ID --group-id ID --screenshot review.png [--family-sharable]
adapty products push PRODUCT_ID --app UUID --store funnelfox-billing --store-product-id ID --price-id ID
adapty product-groups list --app UUID --store app_store|play_store|funnelfox-billing [--page N] [--page-size N]
adapty product-groups create --app UUID --store app_store --name "Premium"
adapty product-prices list --app UUID --product UUID [--csv]
adapty product-prices set --app UUID --product UUID --file prices.csv [--dry-run] [--wait] [--apply-to-existing-subscribers]
adapty product-prices set --app UUID --product UUID --country DE --app-store-price 9.99 [--play-store-price 8.99] [--yes]
```

`products push` creates the product in the real store account, needs the USD price of the product (`--price-usd` of
`products create` or `products update`) and the store credentials of the app, and asks first (`--yes`; exit 6 without a terminal). App Store errors
after Apple has created the product are not reported by the push: read `products get` and look at `store_status`.
The store product ID must be new to the app in this store (on Google Play: with this base plan). The push is sent
once: after a network error or a 5xx, read `products get`; the store product ID in `vendor_products.<store>` means the
push went through.
`--screenshot` is a PNG or JPEG file and is required for the App Store push. Family Sharing of an App Store product
stays off unless `--family-sharable` is given; Apple does not let you turn it off later, and consumables do not have it
(400 `family_sharing_not_available`). `product-groups create` is for the App Store; Google Play subscriptions are made
in the Google Play Console and `list --store play_store` shows them.
`product-prices list --csv` prints the columns of the dashboard price download, and `set --file` takes that CSV back.
`set` previews first (the store rounding), saves the rounded prices and asks before the save. A preview with errors saves
nothing and exits 4 (row errors such as `invalid_region_code`, `invalid_price` or `missing_currency`; a refused save has the code
`product_prices_store_validation_error`); a preview with no difference saves nothing and exits 0. `--dry-run` stops after the preview. The
prices reach the store about a minute later: `--wait` polls the sync (exit 0 when all are synced; 4 with `price_sync_failed`
when one failed, 4 with `price_sync_unknown` when a saved row is missing from the list or has another status; a timeout prints
the last rows, sets `timed_out` and exits 0), and `list` shows the status of each row. Any failure after the save, including a
network error or Ctrl+C during the wait, keeps its exit code and says `saved: true` with `saved_rows` in the error JSON.

### Product offers

```sh
adapty product-offers list --app UUID --product UUID
adapty product-offers get OFFER_ID --app UUID
adapty product-offers create --app UUID --product UUID --title "Spring" --type promotional|win_back [--ios-offer-id ID] [--android-offer-id ID]
adapty product-offers update OFFER_ID --app UUID [--title ...] [--type ...] [--ios-offer-id ID | --clear-ios-offer-id] [--android-offer-id ID | --clear-android-offer-id]
adapty product-offers push --app UUID --product UUID --store app_store|play_store --file offer.json [--dry-run] [--yes]
adapty product-offers price-points --app UUID --product UUID [--relative-price 0.5] [--region DE ... [--price 4.99 | --min-price 3 --max-price 5]] [--billing-plan monthly] [--file body.json]
```

`list` returns every offer on one page. `create` needs at least one store offer id; `win_back` is App Store only.
`update` reads the offer and writes it back whole: it keeps every field you leave out, overwrites a dashboard edit made
in between, and refuses to clear the last store side. Introductory offers are read-only. Offers are deleted in the dashboard.

`push` creates the offer in the App Store (promotional, win-back or introductory) or Google Play (base-plan offer) and
writes its Adapty offer. `--app`, `--product` and `--store` are required; there is no `--type` flag. `--file` holds only the
JSON request body and goes to the server as given: `offer_type`, the offer, its store terms and one store price per region.
A row holds only the price and currency of the pushed store: a row taken from the price preview of `product-prices set`
loses the other store's price and currency first (the preview error `terms_of_the_other_store`, exit 4), and a key the
request does not take, `app_id`, `product_id` or `store` among them, is the server's request validation error (exit 4).
It always previews first (each region with its store price and App Store price point);
a preview with errors pushes nothing and exits 4, and `--dry-run` stops after the preview. Then it asks: `--yes`, else
exit 6 without a terminal. A store refusal in the answer exits 4 with the first failure code, after the answer is printed.
An introductory offer has no store offer id or reference name; a free trial with no rows goes to every territory where the
subscription has a price. Each push has a time limit on the server: `deadline_exceeded` or `store_timeout` can come from
any push (introductory, promotional, win-back or Google Play), either as a failure row (an introductory territory, a
Google Play activate, or a create that reached its timeout), after which `offer` null does not mean that the store took
nothing, or as a 424 refusal with nothing written (a read, or a write that cannot start). In both cases run the same
command again with the same file, the same store offer id and reference name, never new ones: it skips an equal offer,
activates a Google Play draft and creates only what is missing.
`price-points` reads the App Store price points of the subscription for the prices of a push and writes nothing: an App
Store offer takes only an exact price point of each territory. For each region it gives the highest price point at or
below a target (`--price`, or `--relative-price 0.5` for half of the current subscription price; with no `--region` every
territory where the subscription has a price), or every price point from `--min-price` to `--max-price`. Its `rows` are
push rows: put them into the push file as they are and preview the push once. `--billing-plan monthly` takes the prices of
the monthly plan with a 12-month commitment; `--file` is the request body instead of the flags, sent as given. A region
that the push would refuse gets the push error code and no row (`no_price_point_at_or_below` when the target is below the
lowest price point, `price_range_too_wide` for a range of more than 100 price points); the answer is printed whole, then a
region error exits 4 with the first code. A request takes at most 200 regions.

`app_store.billing_plan_type` in the file picks the App Store billing plan of the offer: `monthly` is Apple's monthly plan
with a 12-month commitment of a 1-year subscription; left out or `null` (the default) is the plan paid up front, and any
other value is a request validation error (exit 4). Set up the monthly plan in App Store Connect first; Apple never sells
it in the United States or Singapore, and the offer applies only where a paywall or flow puts it on the monthly plan row of
the product.

### Paywalls

```sh
adapty paywalls list --app UUID [--kind custom|legacy_builder] [--label LABEL] [--page N] [--page-size N]
adapty paywalls get --app UUID PAYWALL_ID
adapty paywalls create --app UUID --title "Name" --products JSON [--remote-configs JSON] [--use-paywall-builder-v4] [--screenshot-id ID|null] [--builder-screenshot-id ID|null] [--web-purchase-url URL|null] [--label LABEL|null]
adapty paywalls update --app UUID PAYWALL_ID (--file PATH|- | --title "Name" --products JSON --remote-configs JSON (--use-paywall-builder-v4 | --no-use-paywall-builder-v4) --screenshot-id ID|null --builder-screenshot-id ID|null --web-purchase-url URL|null [--label LABEL|null] | --label LABEL|null)
adapty paywalls archive --app UUID PAYWALL_ID [--yes]
adapty paywalls restore --app UUID PAYWALL_ID
```

`paywalls get` and `paywalls list` print the products with their offers and billing plans, and `get` prints the remote
configs and the other fields that `update` writes. `--products` takes the list that `get` printed:
`[{"product_id": "UUID", "offer_id": null, "fallback_offer_id": null, "billing_plan_id": null, "flow_product_id": null}]`.
`--product-id UUID` (repeatable) is deprecated: it sets products with no offer and no billing plan, and it cannot be
combined with `--products`. `update` replaces the whole paywall:
every field is required, and a missing one is refused, not reset. Send the file that `get --json` printed with `--file`
(`adapty paywalls get ... --json > paywall.json`, edit it, then `adapty paywalls update ... --file paywall.json`), or give
one flag for each field; `--file` and the field flags cannot be mixed. `null` clears a field that can be null. A write
replaces the whole remote config list: `[]` deletes all.

`paywalls list` and `paywalls get` show the read-only `kind` of each paywall: `custom` when it uses no legacy Paywall
Builder, `legacy_builder` when it is set to use one. `kind` follows the builder setting, not a saved layout, and names
no builder version. `--kind` lists only the paywalls of one kind; the server checks the value and answers a wrong one
with the valid ones. `update` ignores `kind` in `--file`, and it sets the older builder flag to false, so a
paywall with only the older builder flag shows `kind: custom` after an update. `paywalls placements` gives the
placements that use a paywall now, and `paywalls metrics get` its traffic in a period.

A paywall or a flow has one label or none (`label`; `null` when it has none). A label groups copies of one item, for
example the variants of an A/B test or the copies for different audiences. It has only Latin letters, digits, `.`, `-`
and `_`, with no spaces; the server checks the length and stores it in lowercase. Flows and paywalls have separate labels
in each app. `list --label` gives only the items with that label, in any case, archived ones too, and combines with
`--kind`. On `update`, `--label null` removes the label and an update without `--label` keeps it; `paywalls update` with
only `--label` changes only the label. `flows duplicate` keeps the label. The CLI sends a label as given: a write
with a bad label gets the server error that says why, and a list with a bad label finds nothing. An empty `--label` on
a list is refused (exit 2).

`paywalls archive` moves a paywall to the archive. The server refuses a paywall that a live placement, a live, draft
or completed A/B test or an active flow uses. The CLI shows the server message; `--json` gives the A/B tests and
placements that use the paywall in `error.data` (`ab_tests`, `placements`), as the server sends them. In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given. `paywalls restore` brings
it back from the archive and does not ask: it makes nothing unavailable. `archive` prints the paywall id, `restore` the paywall.

### Placements

```sh
adapty placements list --app UUID [--type paywall|flow|onboarding] [--page N] [--page-size N]
adapty placements get --app UUID PLACEMENT_ID
adapty placements create --app UUID [flags]
adapty placements update --app UUID PLACEMENT_ID [flags]
adapty placements delete --app UUID PLACEMENT_ID [--yes]
```

`placements delete` deletes a placement for good, as the dashboard does. The SDK stops returning it: an app version
that requests it by its developer ID gets an error or its fallback, and SDK answers can stay in caches for up to 20 minutes.
Delete a placement only when no released app version requests it. The server refuses a placement with a
cross-placement A/B test. In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given.

### A/B tests

Regular paywall and flow tests. `list` shows flow tests unless `--type paywall` is given.

```sh
adapty ab-tests list --app UUID [--type paywall|flow] [--state live|draft|completed|inactive|archived] [--placement UUID]... [--segment UUID]... [--search TEXT] [--page N] [--page-size N]
adapty ab-tests get --app UUID TEST_ID
adapty ab-tests create --app UUID --title "Price test" [--goal TEXT] --placement UUID [--segment UUID | --all-users] (--paywalls JSON | --flows JSON)
adapty ab-tests update --app UUID TEST_ID [the flags of create]
adapty ab-tests start --app UUID TEST_ID --placement UUID (--segment UUID | --all-users) [--yes]
adapty ab-tests stop --app UUID TEST_ID (--winner ID | --other ID | --no-content) [--yes]
adapty ab-tests replace --app UUID TEST_ID --title "..." --placement UUID (--paywalls JSON | --flows JSON) [--goal TEXT] [--yes]
adapty ab-tests archive --app UUID TEST_ID [--yes]
adapty ab-tests metrics list --app UUID --type paywall|flow --ids TEST_ID,TEST_ID [--csv]
adapty ab-tests metrics total TEST_ID --app UUID --type paywall|flow
adapty ab-tests metrics values TEST_ID --app UUID --type paywall|flow
adapty ab-tests metrics get TEST_ID --app UUID --type paywall|flow \
  [--date-from DAY --date-to DAY --date-type purchase_date|profile_install_date] [--granularity day|week|month|quarter|year] \
  [--group-by country|store] [--filter key=value[,value] ...] [--timezone Europe/Berlin] [--depth N] [--csv]
```

Arms are a JSON array: `[{"paywall_id":"<id>","weight":50,"title":"A"}, ...]` (`--flows`: the same with `flow_id`; `title`
is optional). The server checks the weights (they sum to 100) and the content. `start`, `stop`, `replace` and `archive`
change what real users see, or cannot be undone: in a terminal they print the effect and ask `Apply? [y/N]`. With `--json`,
a pipe or no terminal they refuse with exit 6 (`confirm_required`) and change nothing unless `--yes` is given. `update` takes the flags
of create (`--placement` is required). A live or inactive test changes only its title and goal: send the same arms,
placement and audience again. A completed or archived test cannot change.
`replace` is what the dashboard calls "Modify": the live test is completed and a new test with a new id starts on the same audience.

### Crossplacement A/B tests

One test whose variants run on several placements at once. Read-only: create, start and stop it in the dashboard, where its results are too.

```sh
adapty cross-ab-tests list --app UUID [--type paywall|flow] [--state live|draft|completed|inactive|archived] [--placement UUID]... [--segment UUID]... [--search TEXT] [--page N] [--page-size N]
adapty cross-ab-tests get --app UUID TEST_ID
```

`list` shows flow tests unless `--type paywall` is given: the placements and the variants with their weights. `get` shows what each
variant shows on each placement. `placements get` shows such a test as a `cross_ab_test` or `flow_cross_ab_test` audience: its
`ab_test_id` is the `TEST_ID`.

`placements list` and `placements get` show the placement `type` (`paywall`, `flow` or `onboarding`; `--json` has `null` for a placement without one, the table leaves it out).

### Hypotheses

The backlog of changes proposed per placement: a hypothesis is proposed, accepted, tested in an A/B test and resolved.

```sh
adapty hypotheses list --app UUID [--state S]... [--phase P]... [--placement UUID]... [--type NS:NAME]... [--flow UUID]...
                       [--variant-flow UUID]... [--segment UUID]... [--parent UUID]...
                       [--order-by position|created_at|-created_at|-resolved_at] [--page N] [--page-size N]
adapty hypotheses get --app UUID HYPOTHESIS_ID
adapty hypotheses summary --app UUID                            # open hypotheses per placement, by phase
adapty hypotheses by-ab-test --app UUID AB_TEST_ID
adapty hypotheses create --app UUID --file PATH|- [--force]
adapty hypotheses accept --app UUID HYPOTHESIS_ID [--variant-flow UUID] [--placement-audience UUID]
                         [--product HYPOTHESIS_PRODUCT_ID=PRODUCT_ID]...
adapty hypotheses link --app UUID HYPOTHESIS_ID --ab-test UUID
adapty hypotheses resolve|reresolve --app UUID HYPOTHESIS_ID --result won|lost|inconclusive [--yes]
adapty hypotheses dismiss --app UUID HYPOTHESIS_ID [--reason TEXT]
adapty hypotheses unaccept|restore|unlink --app UUID HYPOTHESIS_ID
```

Every hypothesis carries `allowed_actions`, the actions the server accepts for it now; the human output prints them
right after the title (`none` included) and leaves out `reorder`, which only the dashboard does. An action whose end state the row already has returns the row unchanged, exit 0: `accept` again with the same arguments, `unaccept` or `restore` on a proposed row, `unlink` on an accepted row with no test, `dismiss` on a dismissed row without `--reason` or with the stored one (another reason is a `hypothesis_state_conflict`). Only an action that would change the row and is not in `allowed_actions` fails with `hypothesis_state_conflict` (exit 4); its message lists the actions the row allows. On a legacy row, any action but `dismiss` and `restore` fails with `hypothesis_is_legacy`. A filter that
repeats matches any of its values.

A create body:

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

`create` takes one create body, an array of them, or `{"hypotheses": [...]}`, all on one placement, created
together or not at all; `--json` prints `{data: [{hypothesis_id, status, data}]}`, where status 201 is created now and
200 is a hypothesis the server already had under that id with the same payload, and a different payload under that id
is `hypothesis_payload_conflict`. An error names an item from 1 (`item 2, title: ...`), or no item for a file of one;
`errors` in `--json` keeps the server keys, which count from 0 (`hypotheses.1.title`). A position inside an item still counts from 0 (`item 2, products.0.duration_type`). An item without `hypothesis_id` gets a
new one, printed to stderr before the request: if the answer is lost, put that id into the body as `hypothesis_id` and
resend, and the server returns the stored row instead of a second one. An open hypothesis (proposed or accepted) with the same placement, subject and type is refused (`hypothesis_duplicate`) unless `--force` is given; with `--force`, a rerun of a body without `hypothesis_id` creates one more copy. To test a flow hypothesis, accept it, create the A/B test with `ab-tests create` (on the same placement, its arms the current flow and
the variant), then `hypotheses link`; when the test stops with a winner the hypothesis is resolved won or lost, and
`reresolve` overrides that verdict; stopping without a winner leaves it accepted in phase `ended`, for `resolve`.
A flow hypothesis already shipped without a test is accepted with `--variant-flow` and `--placement-audience`: the audience shows that flow and has exactly the hypothesis segment, or is the All users audience when the hypothesis has none; the hypothesis is `applied`, never linked to a test, and resolved by the user. `--placement-audience` takes the `placement_audience_id` of an audience in `adapty placements get`. When hypotheses are not enabled for the account, every command fails with
`hypotheses_disabled` (exit 4).

A hypothesis cannot be edited after create: dismiss it and create a new one. The variant flow is set when a proposed
hypothesis is accepted (`--variant-flow`); left out, the first A/B test linked sets it from its arms. To change it,
`unaccept` and accept again: a test linked later must compare the flow with that variant. `restore` brings a dismissed hypothesis back as proposed, without its earlier
accept, variant or dismiss reason. `resolve` and `reresolve` give a verdict that no command changes afterwards, so they ask first;
pass `--yes` when the output is piped or `--json` is used (without it they exit 6 and send nothing).

Terms in the output:

- **State and phase**: the state is what was decided (`proposed`, `accepted`, `dismissed`, `won`, `lost`, `inconclusive`). The phase is the same, except that an accepted hypothesis follows its A/B test (`test_draft`, `testing`, `ended`) or is `applied`: accepted with `--placement-audience`, the change already live without a test.
- **Need attention**: an A/B test still in draft, a product the store rejected or wants action on, or a suggested result to confirm. The default order (`position`) lists these first.
- **Legacy**: a hypothesis about a paywall, from before flows; only `dismiss` and `restore` apply.
- **Projected**: a hypothesis of another placement, listed under `--placement` because that placement serves its flow.
- **Stale**: an open flow hypothesis whose flow changed since it was written (`stale`), was deleted, has no published version or left the placement.
- **Suggested result**: the verdict the winner points to when the test had already stopped with a winner before it was linked (a test that stops with a winner while linked resolves the hypothesis itself); `resolve` confirms it.
- **Judged by**: who gave the verdict, the A/B test or the user.

### Segments

```sh
adapty segments list --app UUID [--page N] [--page-size N]
adapty segments get --app UUID SEGMENT_ID                      # with filters, profile_count, refresh_in_progress
adapty segments create --app UUID --title "US installs" --filter ip_country:IN:US --filter install_date:>=:2026-01-01
adapty segments update --app UUID SEGMENT_ID --title "..." --filter campaign:IN:2144520245
adapty segments delete --app UUID SEGMENT_ID [--yes]
```

`segments delete` deletes the segment and its audiences, and its filters for good: there is no restore. The server
refuses a segment that a placement, an A/B test or a retention audience uses, each with its own error code.
In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given.

A filter is `field:OPERATOR:value[,value...]`, or `field:IS NULL` / `field:IS NOT NULL` with no value. Operators:
`IN`, `NOT IN`, `IS NULL`, `IS NOT NULL`, `>`, `>=`, `<`, `<=`, `BETWEEN`. Numeric fields (`age`,
`total_revenue_usd`, `@float` custom attributes) take the plain number — `age:>:18` — the server converts it. For
anything the short form cannot express pass one JSON object: `--filter '{"field_name":"age","operator":">","value_list":[18]}'`.
The server validates field names, operators and value types and reports one error per field.
`update` replaces the whole segment — pass every filter you want to keep. Segments
built from Apple Search Ads entities are easier to create with `adapty asa segments create`, which resolves the
Apple ids and names the segment the way the dashboard does (see [Apple Search Ads](#apple-search-ads)).

### Flows

```sh
adapty flows list --app UUID [--label LABEL] [--page N] [--page-size N]
adapty flows get --app UUID FLOW_ID
adapty flows create --app UUID --name "Name" [--label LABEL]
adapty flows update --app UUID FLOW_ID [--name "Name"] [--label LABEL|null]
adapty flows config get --app UUID FLOW_ID
adapty flows config update --app UUID FLOW_ID (--file PATH|- | (--config JSON | --config-file PATH|-) --remote-configs JSON) [--expected-updated-at MS]
adapty flows config validate --app UUID FLOW_ID (--config JSON | --config-file PATH|-)
adapty flows publish --app UUID FLOW_ID [--yes]
adapty flows archive --app UUID FLOW_ID [--yes]
adapty flows restore --app UUID FLOW_ID
adapty flows renders capacity FLOW_ID --app UUID
adapty flows renders create FLOW_ID --app UUID --screen SCREEN_ID [--config-file PATH|-] [--locale fr]
adapty flows renders get FLOW_ID RENDER_ID --app UUID [--wait] [--timeout 1m] [--output-dir DIR]
```

`flows update` renames a flow, sets its label or removes it (`--label null`): give `--name`, `--label` or both; a flag
that is not given keeps its value. The labels of flows work as those of paywalls (see [Paywalls](#paywalls)).

`flows archive` moves a flow to the archive. The server refuses a flow that a live, draft or completed A/B test uses.
The CLI shows the server message; `--json` gives those tests in `error.data.ab_tests`, as the server sends them. In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given. `flows restore` brings
it back from the archive and does not ask: it makes nothing unavailable. A flow that was published before keeps its
published version. Both print the flow with its `status`.

`flows publish` starts the publish and returns `publishing`; poll `flows get` for `published` or
`publication_failed`. When the config names a custom font family, it first reads the app fonts and, if the copy of
the fonts in the config (`_meta.fonts`) is stale, saves the config with the current fonts (keeping the remote
configs, with the `updated_at` it read as the lock), as the flow builder does; a copy left from a font the config
no longer names is cleared the same way. A failed font read, a config answer that is not the config with its lock
(`updated_at`), or a font named by a name that several families share, stops before any write; a failed save stops
before the publish, and so does a save whose answer cannot be read: that save may have gone through, so read the
config with `adapty flows config get --app APP_ID FLOW_ID` before you publish again. A missing flow (HTTP 404) exits 4.
Up to version 0.32.0, `flows publish` exited 1 for a missing flow.

`flows renders` takes native iOS and Android screenshots of one screen, without saving or publishing the flow. `create`
orders them and prints the render ID; do not repeat it when its answer is lost. `get --wait` waits for that ID and
`--output-dir` (a new or empty folder) saves the images. It exits 4 when the render failed or was cancelled; a wait that
ran out exits 0 with `timed_out: true` in `--json`: run `get` again with the same ID. What the images show and what they
do not (test prices, the default layout only) is in
[Native screenshots](skills/adapty-cli/references/cli-commands.md#native-screenshots).

`flows config update` writes the config and the remote configs together, and both are required: a write replaces the
whole remote config list. To keep it, send the stored list back; `[]` deletes all, so use it only on a flow that has
none. Send the file that `flows config get --json` printed with `--file` (it takes `config` and `remote_configs` and
ignores the other keys), or give `--config` or `--config-file` and `--remote-configs`; `--file` cannot be mixed with
them:

```bash
adapty flows config get --app UUID FLOW_ID --json > flow.json
adapty flows config update --app UUID FLOW_ID --config-file config.json --remote-configs "$(jq -c .remote_configs flow.json)"
```

A freshly created flow has no config until the first `flows config update`; `flows config get` returns 404
until then. Pass `--expected-updated-at` (the `updated_at` from a prior `config get`) to fail instead of
overwriting a concurrent dashboard edit.

`flows config validate` checks whether a config can be published and saves nothing. It prints `valid`, `issues`
and `warnings` and exits 1 when `valid` is false. `issues` holds only the errors that block publishing, so it is empty
exactly when `valid` is true. `warnings` never change `valid`. They hold the transformer's warnings (for a rejected
config, those on the parts it read before it stopped) and then the values the Flow Builder schema does not allow
(`schema_*` codes). Each entry has `severity`, `message` and, when the transformer reports them, `code` and `path`.
Two warning codes are about element props the Builder schema does not declare:

- `dropped_unknown_prop`: a prop the element does not have and that draws nothing, often a typo (the message names a
  close known prop when there is one). The published config leaves it out.
- `deprecated_prop_still_drawn`: a prop the schema does not declare that the device still draws for now. The Flow
  Builder keeps it in the flow as it is, so removing the key may change the published look.

`flows config` reads and writes the shared content and the default layout only; the other layouts of the flow stay
as they are (a screen that it adds, renames or deletes still reaches them). To see or change every layout, use the
draft commands below.

#### Flow draft and layouts

A flow can have several layouts (Phone, Tablet, custom widths, also split into iOS and Android). The draft commands
read and write the whole draft: the shared config, every layout with its metadata and its screens, and the remote
configs.

```sh
adapty flows draft get FLOW_ID --app UUID [--json]
adapty flows draft update FLOW_ID --app UUID --file PATH|- [--yes]
adapty flows layouts list FLOW_ID --app UUID
adapty flows layouts add FLOW_ID --app UUID --device phone|tablet|custom [--platform universal|ios|android] [--size small|large] [--min-width N] [--name NAME] [--copy-of LAYOUT_ID]
adapty flows layouts delete FLOW_ID LAYOUT_ID --app UUID [--yes]
```

`draft get` shows the version and one row for each layout: the name, platform, device, min width, size, the default
mark and the layout id, the default layout first; `layouts list` shows the same table. `--json` prints the whole
draft: `flow_version_id`, `version`, `state` (`draft`, or `live` when the flow has no draft), `updated_at` (the token
of a write), `shared_config`, `layouts` (each with `flow_version_layout_id`, `is_default`, `breakpoint` and `config`)
and `remote_configs`.

`draft update --file` writes the whole draft in one write. Take the file from `draft get --json` and edit it: the CLI
sends its `updated_at` as `expected_updated_at` and leaves out the keys that a write does not take. Each layout of the
draft stays in `layouts` or goes into `deleted_layout_ids` (a file without the list deletes nothing); a layout that is
in neither is refused with `flow_draft_layouts_missing`, which names it. The `remote_configs` of the file replace the
stored list: a remote config that the file leaves out is deleted. A new layout has no
`flow_version_layout_id`. A rename changes only `breakpoint.name`: the screens of the layout stay. It asks first;
`--yes` answers yes, and with `--json` or no terminal and no `--yes` it exits 6 and sends nothing.

`layouts add` reads the draft and writes it back with one more layout, a copy of the screens of the default layout (or
of `--copy-of`): `layouts add FLOW_ID --app UUID --device tablet` adds a Tablet layout in one command. A custom layout
needs `--min-width`; `--size` is for a phone or tablet layout. Without `--name` the layout gets the name that the Flow
Builder gives ("Tablet", "iOS Tablet", "Phone Large"; a custom layout "Custom 600"). On a flow whose only layout has no
metadata, that layout becomes the Universal Phone layout, as in the Flow Builder. `layouts delete` reads the draft and
writes it back without the layout; it asks first, like `draft update`.

On a flow with no draft, a write makes a draft from the live version, and every layout gets a new id: the answer
shows the old and the new ids (`layout_id_map` in `--json`). Nothing is published. When somebody changed the draft
after the read (the Flow Builder, another write), the write fails with `flow_config_conflict` (exit 4) and nothing is
written. For `draft update --file`, read the draft again, make your change again on that read and write it: never
put the new `updated_at` into the old file, as that writes over the other change. `layouts add` and `layouts delete`
read the draft themselves, so run them again. A layout id that the draft does not have is refused with
`flow_draft_layout_unknown`: the id is wrong, so read the draft again and use its ids. The CLI never sends a write again
on its own. Each refusal of the server has its own code (on the `Code:` line, and as `error_code` in `--json`) and
names the layout by its place, name and id.

#### Flow version history

The versions of a flow, as the version history of the flow builder shows them: the draft, the live version and the
versions before them.

```sh
adapty flows versions list FLOW_ID --app UUID [--search TEXT]
adapty flows versions get FLOW_ID VERSION_ID --app UUID [--output FILE] [--yes]
adapty flows versions preview FLOW_ID VERSION_ID --app UUID
adapty flows versions rename FLOW_ID VERSION_ID --app UUID --name "Black Friday"
adapty flows versions restore FLOW_ID VERSION_ID --app UUID [--yes --expected-updated-at MS]
adapty flows duplicate FLOW_ID --app UUID [--version VERSION_ID]
adapty flows duplicate FLOW_ID --app UUID --to-app TARGET_APP_UUID
```

`list` shows every version in one answer (no pages): the title, the state (`draft`, `live` or `previous`), the date
and the id of each version, newest first; a draft that publishes or failed to publish is marked. The date of the draft is its creation, the date of a
published version its publish. Before the first publish it says "History will appear after the first publish." and
shows the draft under that text. `--search` keeps the versions whose title has the text (an unnamed version is
"Version N").
`get` shows one version and nothing changes; `--json` prints its content (the configs, every layout, the remote
configs and the paywalls) and `--output` writes it to a file. `preview` prints the link that opens the version on a
test device. `rename --name ""` gives the version its "Version N" title again.

`restore` makes a version the draft again, and never publishes. With no draft it makes a new one and asks nothing.
When the flow has a draft, the restore replaces it, so the CLI asks first and names the draft, its last change and
who made it; `--yes` answers yes and then needs `--expected-updated-at` (the `updated_at` of your last read of the
flow: the version list, the draft and the config read give the same one): the restore fails when somebody changed
the flow after that. With `--json` or no terminal and no `--yes` it exits 6 and prints the `--yes --expected-updated-at`
to re-run with. To keep the draft,
duplicate it to a new flow first. `duplicate` makes a new flow "<name>_copy" with one unpublished draft: the
content of `--version`, else of the current version. In the dashboard, "Duplicate as draft" is `restore` and
"Duplicate as new flow" or "Duplicate flow" is `duplicate`. An archived flow can be listed and viewed only; bring it
back with `flows restore` first.

`duplicate --to-app` makes a new flow with the source name in another app of the same company ("Duplicate to another app"
in the dashboard): one unpublished draft with the content of the current version (the draft, else the live one); the
source flow does not change. It prints the new flow id, the target app and "not published", then each item to check
before the publish (`kind` and text: removed products, replaced fonts, fonts to bundle); `--json` prints
`{flow_id, name, target_app_id, checklist}`. An app the user cannot use, or an app of another company, gives "The
target app is not available." (`target_app_not_available`, exit 4); the source app as the target gives
`target_app_is_source_app`: use `duplicate` with no `--to-app` there. `--to-app` copies the current
version and is refused with `--version` (exit 2, no request). Each call makes one more flow. After a network error (exit 5)
the copy can exist: check `flows list --app TARGET_APP_UUID` before you run it again.

#### Flow, paywall and placement metrics

The numbers of the dashboard metrics page of a flow, a paywall and a flow or paywall placement (read-only).

```sh
adapty flows metrics list --app UUID --ids FLOW_ID,FLOW_ID [--csv]
adapty flows metrics values FLOW_ID --app UUID
adapty flows metrics get FLOW_ID --app UUID --date-from 2026-09-01 --date-to 2026-10-21 \
  --date-type purchase_date|profile_install_date --based-on placement|audience \
  [--granularity day|week|month|quarter|year] \
  [--filter key=value[,value] ...] [--timezone Europe/Berlin] [--depth N] [--csv]
adapty paywalls metrics list --app UUID --ids PAYWALL_ID,PAYWALL_ID [--csv]
adapty paywalls metrics values PAYWALL_ID --app UUID
adapty paywalls metrics get PAYWALL_ID --app UUID --date-from 2026-09-01 --date-to 2026-10-21 \
  --date-type purchase_date|profile_install_date --based-on placement|audience [--group-by product|store|country] \
  [--granularity day|week|month|quarter|year] \
  [--filter key=value[,value] ...] [--timezone Europe/Berlin] [--depth N] [--csv]
adapty placements metrics list --app UUID --type flow|paywall --ids PLACEMENT_ID,PLACEMENT_ID [--csv]
adapty placements metrics values PLACEMENT_ID --app UUID --type flow|paywall
adapty placements metrics get PLACEMENT_ID --app UUID --type flow \
  --based-on audience|flow|placement [--group-by country|store] [--date-from DAY --date-to DAY --date-type purchase_date|profile_install_date] \
  [--granularity day|week|month|quarter|year] \
  [--filter key=value[,value] ...] [--timezone Europe/Berlin] [--depth N] [--csv]
adapty placements metrics get PLACEMENT_ID --app UUID --type paywall \
  --based-on audience|paywall [--group-by product|store|country] --date-from DAY --date-to DAY --date-type purchase_date|profile_install_date \
  [--granularity day|week|month|quarter|year] \
  [--filter key=value[,value] ...] [--timezone Europe/Berlin] [--depth N] [--csv]
```

`get` prints a `Total` line and the first level of the tree under it (`--depth N` for more); `--json` prints the
whole answer unchanged and `--csv` one row for each node. For a flow that was never published, `flows metrics get`
adds "No data: the flow was never published." over the numbers and `flows metrics list` adds it under the table for
that flow (`note: "never_published"` in `--json`; on stderr with `--csv`). In `placements metrics get --json` an arm of
an A/B test carries its weight, range and P2BB with `probability_reason` (a flow placement also `p_value` with
`p_value_reason`; a variant of a paywall cross A/B test also `predicted_probability` with `predicted_probability_reason`;
an arm of a regular paywall A/B test has no P2BB); the help of the command names every code. Read
`values` first for the keys and values that `--filter key=value` takes. `--based-on` is required on every `get` command, and `--date-type` on `flows metrics get` and `paywalls metrics get`; there are no defaults. A flow placement takes the date range and `--date-type` only together (neither: lifetime); the server refuses one without the other. A paywall and a paywall placement need a date range (the server refuses a `get` without one). The paywall answers have 21 metrics and no `level` on a node: the root is the `Total` row, its children are in `items`, and the CSV `level` cell is empty for a child. The server checks
every value and answers a wrong one with the valid ones (exit 4).

`ab-tests metrics` reads the results of A/B tests: weight, revenue, P2BB (the chance, in percent, that an arm is the best by revenue per viewer; empty, `null` in `--json`, never 0: on every arm when the arms are not compared, or only on an arm without viewers, which is left out with a 0 / 0 / 0 range; the reason is a code in `probability_reason` and `p_value_reason`, shown as a mark explained under the table), the 99 % range of revenue per 1,000 viewers (net of refunds, so it can be below 0; always ordered, holding the mean) and, for a flow test with two arms, the p-value. `--type` is the stored type of the test. `list` prints a Total line for each test; `get` and `total` print none. Read the leader in `total`, not in a period of `get`. A paywall test needs the date range and `--date-type` on `get`.

#### Flow screen funnel

Where the users of a flow leave it: the funnel of one flow version, step by step and screen by screen (the Funnel
tab of the dashboard; read-only).

```sh
adapty flows funnel values FLOW_ID --app UUID
adapty flows funnel get FLOW_ID --app UUID --date-from 2026-09-01 --date-to 2026-10-21 \
  --date-type purchase_date|profile_install_date [--flow-version-id UUID] \
  [--filter key=value[,value] ...] [--answer FACT_KEY=value[,value] ...] [--split-by-answer FACT_KEY] \
  [--timezone Europe/Berlin] [--csv]
```

`get` prints a summary (entered, completed, drop rate, revenue), then a row for each step and, under a step with more
than one screen, a row for each of its screens; `—` is a value that does not apply (it is not 0). `--json` prints the
whole answer unchanged and `--csv` the CSV that the dashboard downloads, as the server writes it. Without
`--flow-version-id` the funnel is the one of the published version; `flows versions list` gives the version IDs. `--date-from`,
`--date-to` and `--date-type` are required; there are no defaults. Read `values` first for the keys and values that
`--filter key=value` takes. A flow with no published version, an unknown flow and a version of another flow answer
with the route's text (exit 4).

`--answer` keeps the users whose answer to a quiz question is one of the values (repeatable: every question must
match, any value of one question); `--split-by-answer` shows the funnel once more for each answer to one choice or
toggle question: what each answer's users bought, then the users who reached each step and the drop rate there,
two columns per answer (read `--json` for a question with many answers). `--csv` is the whole funnel only, so it does
not go with `--split-by-answer`. The keys come from `flows answers catalog`.

#### Flow quiz answers

How the users of a flow answered its quiz questions (single and multi choice, toggles, Number Pickers): per question
who saw it, answered it, left the default or skipped it, and per answer its users, share and conversions (the Answers
tab of the dashboard; read-only).

```sh
adapty flows answers catalog FLOW_ID --app UUID [--flow-version-id UUID]
adapty flows answers get FLOW_ID --app UUID --date-from 2026-11-01 --date-to 2026-11-30 \
  --date-type purchase_date|profile_install_date [--flow-version-id UUID] \
  [--filter key=value[,value] ...] [--answer FACT_KEY=value[,value] ...] [--timezone Europe/Berlin]
```

`catalog` lists the questions of a version with the `fact_key` that `--answer` and `--split-by-answer` take, the
values of each, and whether it is counted (`untracked_reason` says why not). `get` prints the users who entered, then
for each question its counts, what its respondents bought and a table of its answers (users, share, CR purchases, CR
trials, ARPU, revenue; a toggle's answers are On and Off). With `--answer` the report is about the users with those
answers, and a `Share (all)` column gives each answer's share among all users. `--json` prints the answer unchanged.
How to turn the collection of answers on, how to read the numbers, and what each refusal of a key means:
[`docs/agent/flow-answers.md`](docs/agent/flow-answers.md).

### Fonts

Custom fonts of an app, for flows. A family holds faces; a face is one weight and style of a `.ttf` or `.otf` file.

```sh
adapty fonts list --app UUID
adapty fonts get FAMILY_ID --app UUID
adapty fonts upload FILE... --app UUID [--choice replace|keep] [--replace-face-id FACE_ID,...]
adapty fonts add FAMILY_ID FILE... --app UUID [--choice replace|keep] [--replace-face-id FACE_ID,...]
adapty fonts rename FAMILY_ID NAME --app UUID
adapty fonts usage FAMILY_ID --app UUID
adapty fonts faces update FACE_ID --app UUID [--weight N --italic true|false] [--ios-name NAME] [--android-name NAME]
adapty fonts faces default FACE_ID --app UUID
adapty fonts faces move FACE_ID --to FAMILY_ID --app UUID
adapty fonts faces replace FACE_ID FILE --app UUID [--weight N --italic true|false] [--yes]
```

`upload` reads the family name inside each file: the file joins the family of that name (any case) or creates it. A
static file gives one face, a variable file one face per named instance. `add` puts the faces of a file into the
family you name, whatever the file says. Both send one file per request and print a report for each file at the end:
created, added, partly added (with the kept pairs), replaced, kept (skipped) or refused with its code and the next
step. A file that collides with stored faces (the same weight and italic, or an iOS name another face holds) is
refused with every one of them. Use the printed retry with `--choice replace` and `--replace-face-id` to replace exactly
the faces shown, or use `--choice keep` to skip the file. For one file, give the face IDs as a comma-separated list or
repeat the flag. The bound replace goes in one request. If all named faces still exist but different faces now collide,
the server returns 409 with the current faces. A missing face ID gives 404. If nothing collides, the server can refuse
with 400. With `--choice replace` alone the CLI first sends the file without a choice and, on a collision, sends it
once more to replace the faces that run found. Exit 4 when a file was refused (after the whole report), 0 when every
file was stored. A network failure (exit 5) or an auth failure (exit 3) stops the package. The files after it are
reported as not sent.

A face keeps its id when its file is replaced, and its default mark and Android name; the iOS name follows the new
file. The old file cannot be restored, so `fonts faces replace` asks first; `--yes` replaces without asking, and with
`--json`, a pipe or no terminal it does nothing without `--yes` (exit 6). The Android name changes on every face of the same file. A write that leaves a face without an iOS or Android
name is saved with a warning. A command that changes a family that flows use lists those flows
(`flows_to_publish` in `--json`): they need `adapty flows publish` to get the change. A flow names a font by family
(id or name) and weight, as in the builder; publish draws the exact pair, else the nearest weight, the lighter one on a
tie. The same font
must be in the app bundle.

### Access Levels

```sh
adapty access-levels list --app UUID [--page N] [--page-size N]
adapty access-levels get --app UUID ACCESS_LEVEL_ID
adapty access-levels create --app UUID [flags]
adapty access-levels update --app UUID ACCESS_LEVEL_ID [flags]
adapty access-levels delete --app UUID ACCESS_LEVEL_ID [--yes]
```

`access-levels delete` deletes the access level. The server refuses the default level, the level with SDK ID
`premium` and a level that a product uses, and its message says which.
To bring a deleted level back, create an access level with the same SDK ID. In a terminal it prints the effect and asks `Apply? [y/N]`; with `--json`, a pipe or no terminal it exits 6 (`confirm_required`) and changes nothing unless `--yes` is given.

### Fallbacks

```sh
adapty fallbacks get --app "$ADAPTY_APP_ID" --platform ios --sdk-version 4.1.0 --output ios_fallback.json
```

Run `adapty fallbacks get --help` for which `--sdk-version` to pass, what goes to stdout, and how failures are handled.

### Refund Saver

```sh
adapty refund-saver get --app UUID
adapty refund-saver on --app UUID
adapty refund-saver off --app UUID
adapty refund-saver update --app UUID [--app-store-preference VALUE] [--needs-consent | --no-needs-consent] [--play-store-preference VALUE]
adapty refund-saver readiness --app UUID
adapty refund-saver profile get --app UUID PROFILE_ID
adapty refund-saver profile update --app UUID PROFILE_ID [--custom-preference VALUE] [--consent | --no-consent]
adapty refund-saver requests --app UUID --date-from YYYY-MM-DD --date-to YYYY-MM-DD [--store app_store|play_store] [--page N] [--page-size N]
adapty refund-saver metrics --app UUID --date-from YYYY-MM-DD --date-to YYYY-MM-DD [--store app_store|play_store]
```

Refund Saver is a paid add-on. The account owner manages it in Billing in the Adapty dashboard, not with the CLI.
The API can refuse `on` with 409 (exit 4). A refusal changes nothing; read `error.code` in `--json`:

- `refund_saver_addon_inactive`: the Refund Saver add-on is not active for this account; ask the account owner to
  turn it on in Billing in the Adapty dashboard, then retry.
- `refund_saver_apple_credentials_invalid`: the Apple credentials of this account (the App Store Connect API key) do
  not work; `adapty stores status` shows whether that key is set (`adapty stores app-store check` does not test it);
  write a working key with `adapty stores app-store set --app-store-connect-key-file`, then retry.
- `refund_saver_addon_unavailable`: Refund Saver cannot be turned on for this account; do not retry, contact Adapty
  support.

`on`, `off`, `update` and `profile update` need edit rights in the company that owns the app. An account that can
view the app but not change it gets 403 `edit_rights_required` (exit 3), and nothing changes; ask a company owner or
admin for edit rights, then retry.

`on` answers with a note (`billing_note` in `--json`); the CLI prints it. `off`: `billing_note` is null. Turning
Refund Saver off does not cancel the Refund Saver add-on. The account owner manages it in Billing in the Adapty
dashboard. `readiness` names the store credentials that a store misses. The dates of `requests` and `metrics`
are UTC days.

### Stores

```sh
adapty stores status --app UUID
adapty stores catalog --app UUID --store app_store|play_store|funnelfox-billing --period monthly
adapty stores funnelfox-billing set --app UUID --template express|wallet-first|tiles|classic --app-return-url URL|--no-app-return-url [--yes]
adapty stores app-store set --app UUID [--apple-app-id ID] [--in-app-purchase-key-file PATH|- --in-app-purchase-issuer-id ID --in-app-purchase-key-id ID] [--shared-secret-file PATH|-] [--promotional-offers-key-file PATH|- --promotional-offers-key-id ID] [--app-store-connect-key-file PATH|- --app-store-connect-issuer-id ID --app-store-connect-key-id ID] [--replace] [--yes]
adapty stores app-store check --app UUID
adapty stores app-store test-notification --app UUID
adapty stores app-store test-result --app UUID --token TOKEN --requested-at TIME
adapty stores play-store set --app UUID --service-account-key-file PATH|- [--replace] [--yes]
adapty stores play-store create-topic --app UUID [--yes]
adapty stores play-store check --app UUID
adapty stores play-store test-notification --app UUID
adapty stores play-store test-result --app UUID --requested-at TIME
```

`status` shows for each store, as the dashboard does, the IDs of each key, whether it is set and the notification
state with the App Store server notification URL and the Google Play push URL. No answer holds a key. A key comes
only from its file or from stdin (`-`), never from a flag value: a key given as a flag value is refused with exit 2,
and the error does not print it; an extra argument of a `stores` command is refused with exit 2 and is not printed
either. One In-App Purchase key file serves both places: with `--in-app-purchase-key-file` and no
`--promotional-offers-key-file`, Adapty also saves it as the promotional offers key, in the same save, when the app
has none or one with the same key ID; another promotional offers key is kept. The answer names each place that the
write saved or kept (`written`), and the CLI prints it. Adapty checks the In-App Purchase key and
the Google service account key with Apple or Google before the save; when a check fails, nothing is saved. The App
Store Connect API key is saved as the dashboard saves it, with no check with Apple. After a Google key save, Adapty
creates the Pub/Sub topic and the Adapty push subscription; the answer names the topic to paste into Play Console and
whether it is created. When it is not created, the key stays saved: give the service account the Pub/Sub rights, then
run `play-store create-topic`.

`status` also shows the FunnelFox Billing connection and the web checkout settings; the connection is made in the
dashboard only (App settings → FunnelFox Billing). `catalog` lists the products of a store to link with `products
store-products upsert`. `funnelfox-billing set` writes the checkout template and the app return URL together.

The writes ask first; with `--json`, a pipe or the key on stdin (also at a terminal) they need `--yes` (exit 6 without
it). The CLI reads nothing before a write: when the write would replace a stored key, Adapty refuses it (409) and
names the stored key. In a terminal the CLI then asks a second time with that text, also with `--yes`, and on a yes
sends the write again as a replace; with no terminal it exits 6 unless `--replace --yes` was given. A replaced key
cannot be restored. Every command but `status` and `catalog` needs edit rights.

### Migrations

Manage migrations into Adapty: catalog, transactions and store events. The server provides the
steps, available actions and input schemas; use the current response to choose what to do next.

#### Start or find a migration

```sh
adapty migrations list
adapty migrations create --name "Acme Fitness" --json
```

`--name` starts a catalog migration into a new Adapty app. For an existing app, choose a flow and
its app from `list` and pass both flags (replace `FLOW` and `APP_ID` with those values):

```sh
adapty migrations create --flow FLOW --app APP_ID --json
```

These are alternative creation modes: `--name` cannot be combined with `--flow` or `--app`.
Creation starts the flow and saves it as current; the returned JSON contains its ID in `migration.id`.
Use `--no-select` to create without changing the saved selection. If creation succeeds but saving
fails, the command still succeeds and prints a warning with the explicit continuation command.

Commands choose a migration in this order: `-m, --migration`, non-empty `ADAPTY_MIGRATION`,
then the saved selection for the current token. Explicit IDs do not change the saved selection.
Replace `mig_7x2` below with an ID from `create` or `list`; agents should pass `-m` explicitly.

#### Manage a saved selection

```sh
adapty migrations use mig_7x2
adapty migrations current --json
adapty migrations unuse
```

`use` verifies access through the API, then saves the returned ID for the current token.
`current` reads the effective selection locally: `ADAPTY_MIGRATION` takes precedence over the
saved context. `unuse` removes the saved selection without authentication; an environment override
must be unset in your shell. Changing tokens makes the previous token's selection inapplicable.

The selection is shared across terminals and survives restarting the CLI. After `use` or `create`,
you can run `adapty migrations status`, `steps`, `show`, `run` or `close` without `-m`.
An operation keeps its initially selected ID even if another terminal changes the selection.
`run` and `close` print the target on stderr before a mutation that uses saved selection.
Scripts should pass explicit IDs and use `create --no-select` to preserve the shared default.

#### Inspect and run an action

```sh
adapty migrations status -m mig_7x2 --json
adapty migrations steps -m mig_7x2
adapty migrations show -m mig_7x2
```

`steps` shows the checklist. `show` lists readable resource names; pass one as `RESOURCE` to read
its data. Choose `ACTION_ID` from `next_actions` or `available_actions` in the status response.
For an input action, read its `reads` resources and prepare a JSON object matching `input_schema`:

```sh
adapty migrations show RESOURCE -m mig_7x2
adapty migrations run ACTION_ID -m mig_7x2 --input-file ./decisions.json --json
```

Alternatively, use `--input-file -` with stdin (`< ./decisions.json`), or `--input '{}'` if the
schema allows an empty object. Omitting input also sends `{}`. Use only one input option.

Read the action's full `confirm` text in `status` or `status --json` before adding `--yes`. Input actions
requiring confirmation exit **6** without it; there is no interactive prompt. The CLI reads
status before refusing, but does not send the action request. After an action, check status again.
After `revision_conflict`, read status and review the current action, input and confirmation before retrying.

For an `agent` action (`migrate_code`), run it from the app's git repository, ideally from your coding agent. It
writes the migration's data to `.git/adapty/<migration ID>/` and prints what the agent needs: a branch to work on (`adapty-migrate`), which skill to use, where the data
is, and the server's guide. Outside an agent, paste the output into one. The agent reports back by running the
action again with `--input`:

```sh
adapty migrations run migrate_code
adapty migrations run migrate_code --input '{"summary": "Swapped the SDK; ADAPTY_SETUP.md leaves 3 steps"}'
```

For an `external` action, complete the step in the browser, then check status:

```sh
adapty migrations run ACTION_ID -m mig_7x2 --no-browser
```

`--no-browser` prints the action details and link. By default, the browser opens in an interactive
terminal; pipes and `--json` require `--open`. `BROWSER=none` disables opening, and only HTTPS
links are supported. External actions do not send an action request; their JSON response reflects
the migration before the browser step. Passing `--input` or `--input-file` to an external action
returns a usage error (exit 2). File uploads are marked unsupported in `status`: use the dashboard or an
offered Cloud Export action. `list --all` is also unsupported.

#### Wait for a change or close a migration

```sh
adapty migrations status -m mig_7x2 --wait --timeout 5m --json
```

`--wait` returns when the revision changes, the state is no longer `running`, or the polling budget
cannot accommodate another pause. `--timeout` requires `--wait`: default 120s, range 1–600s,
with formats such as `300`, `300s` or `5m`. In-flight requests and retries may take longer.
Exit **0** means the request succeeded, even when the migration is still running or has failed;
inspect `migration.state`. Progress goes to stderr; Ctrl+C exits **130**.

To permanently mark a migration as completed:

```sh
adapty migrations close -m mig_7x2 --outcome finish --yes
```

To abandon it instead:

```sh
adapty migrations close -m mig_7x2 --outcome cancel --yes
```

Both outcomes require `--yes`; there is no confirmation prompt.

#### JSON output

With `--json`, `list` returns `{items, available}`. All other migration commands return the full
migration response (the envelope):

| Data | JSON field |
| --- | --- |
| Migration ID, state and revision | `migration` |
| Next and optional actions | `next_actions`, `available_actions` |
| Checklist | `steps` |
| Readable resource names | `resources` |
| Data from `show RESOURCE` | `result` (may be `null`) |

Without `--json`, `show RESOURCE` prints just the resource data as JSON, or a message if empty.
Wizard Service errors preserve `detail`, `fields`, `next_step`, `request_id`, `retryable` and
`retry_after_seconds` under `error` in JSON when supplied. Human output includes details, field
errors, the next step and request ID. Retry metadata in the response does not change automatic retry behavior.

To extract specific fields from the full response, these examples require the separate `jq` utility:

```sh
adapty migrations steps -m mig_7x2 --json | jq '.steps'
adapty migrations show RESOURCE -m mig_7x2 --json | jq '.result'
```

### Skills

Install the Adapty skills into the coding agents on this machine. Claude Code, Codex and Gemini CLI found on
`PATH` get them through their own plugin or skills command:

```sh
adapty skills install
adapty skills install --agent claude-code
adapty skills install --yes
```

When several agents are found, the command asks which to install into; with no one to ask (a pipe or
`--json`), pass `--agent` or `--yes` for all of them, or it exits **2**. When none is found, it runs
`npx skills add adaptyteam/adapty-skills --all --global`, which covers the other agents. Restart an agent to
load the skills. Exit **1** means an install failed.

### Retention Messaging

Apple Retention Messaging: the message that Apple shows on the App Store cancel screen, with its setup and metrics.

```sh
adapty retention-messaging setup-status --app UUID
adapty retention-messaging realtime-url get --app UUID
adapty retention-messaging realtime-url configure --app UUID --mode sandbox|production [--replace-other-url] [--yes]
adapty retention-messaging performance-test start --app UUID
adapty retention-messaging report --app UUID --mode sandbox|production --date-from YYYY-MM-DD --date-to YYYY-MM-DD
                                  [--group-by message|product|country|date]... [--message-id ID] [--csv | --json]
adapty retention-messaging messages list --app UUID --mode sandbox|production [--search TEXT] [--type default|promo|realtime]
                                         [--state in_review|live|rejected|inactive] [--active | --inactive]
                                         [--status ready|awaiting_review|source_rejected|send_failed|needs_action]
                                         [--ordering FIELD] [--page N] [--page-size N]
adapty retention-messaging messages get MESSAGE_ID --app UUID
adapty retention-messaging messages create --app UUID --mode sandbox|production --file PATH|- [--image PNG]
                                           [--show-to everyone|some|nobody] [--segment ID]... [--template TEMPLATE]...
                                           [--list-version N] [--yes]
adapty retention-messaging messages update MESSAGE_ID --app UUID [--name ...] [--title ...] [--body ...] [--alt-text ...]
                                           [--image PNG | --remove-image] [--file PATH|-] [--yes]
adapty retention-messaging messages set-status MESSAGE_ID --app UUID --action activate|deactivate [--yes]
adapty retention-messaging messages retry MESSAGE_ID --app UUID [--yes]
adapty retention-messaging messages resubmit MESSAGE_ID --app UUID [--yes]
adapty retention-messaging messages discard-locale MESSAGE_ID LOCALE --app UUID [--yes]
adapty retention-messaging messages discard-images MESSAGE_ID --app UUID [--yes]
adapty retention-messaging products suggest --app UUID --mode sandbox|production --type default|promo|realtime [--message-id ID]
adapty retention-messaging promo-offers suggest PRODUCT_ID --app UUID
adapty retention-messaging plan-switches suggest PRODUCT_ID --app UUID
adapty retention-messaging audiences list --app UUID --mode sandbox|production
adapty retention-messaging audiences create --app UUID --mode sandbox|production --list-version N --title TITLE --message MESSAGE_ID
                                            (--everyone | [--segment ID]... [--template TEMPLATE]...) [--paused] [--yes]
adapty retention-messaging audiences update AUDIENCE_ID --app UUID --mode sandbox|production --list-version N [--title TITLE]
                                            [--message MESSAGE_ID] [--everyone | [--segment ID]... [--template TEMPLATE]...]
                                            [--pause | --resume] [--yes]
adapty retention-messaging audiences delete AUDIENCE_ID --app UUID --mode sandbox|production --list-version N [--yes]
adapty retention-messaging audiences order --app UUID --mode sandbox|production --list-version N --audience ID... [--yes]
adapty retention-messaging ab-tests list --app UUID --mode sandbox|production [--status draft|live|completed]
adapty retention-messaging ab-tests get AB_TEST_ID --app UUID
adapty retention-messaging ab-tests create --app UUID --mode sandbox|production --audience ID --variants JSON [--name NAME]
adapty retention-messaging ab-tests update AB_TEST_ID --app UUID [--name NAME] [--variants JSON]
adapty retention-messaging ab-tests delete AB_TEST_ID --app UUID
adapty retention-messaging ab-tests start AB_TEST_ID --app UUID [--yes]
adapty retention-messaging ab-tests stop AB_TEST_ID --app UUID (--winner VARIANT_ID | --no-winner) [--yes]
adapty retention-messaging ab-tests results AB_TEST_ID --app UUID [--store-product-id ID]
```

The setup status works for any app; the realtime URL and the performance test need the App Store key and the Apple
access; Apple shows a message after the access, the URL and its own approval. `realtime-url configure`, `messages create`,
`messages update`, `messages set-status`, `messages retry`, `messages resubmit`, `messages discard-locale`,
`messages discard-images`, each write of `audiences`, and `ab-tests start` and `stop` ask in both modes: in a terminal
`Apply? [y/N]`, with `--json`, a pipe or no terminal exit 6 unless `--yes`. When Apple has the realtime URL of another
server, `configure` warns that it replaces it: with no terminal it exits 6 also with `--yes`, unless `--replace-other-url` is given. `messages list` and `messages get`
ask Apple for review results as the dashboard does, so they can start to show an approved message.

`create` takes the message as a JSON file; a bullet point names its icon by `image_path`, relative to the file. `update`
takes field flags and a change file with only what changes (`localizations` by `locale`, `bullet_points` by `bullet_id`,
`products` by `store_id`, and `remove_localizations`, `remove_bullet_points`, `remove_products`, `remove_image`), reads the
message and sends it back whole. A conflict in the input, or an object that the message does not have, exits 2 with nothing
sent. Images are checked before anything is sent: a PNG with no transparency, of the size Apple requires. A create or an
update is never sent twice: when its answer is lost (exit 5, or 4 on a 5xx) the result is unknown; read before you act.
A `locale` is an App Store Connect locale code, exact case. Most languages are the language code alone (`ru`, `ja`,
`it`, `ko`, `pl`, `sv`); a region or a script is part of the code only when App Store Connect lists it (`de-DE`, `pt-BR`,
`en-GB`, `zh-Hant`). The server refuses any other code (exit 4), and its error lists the supported codes. The full list
is Apple's [App Store Connect locale shortcode table](https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes).

`messages list --status needs_action` finds each message with a failed send or a rejection in any language or image, also
when the message is ready or inactive; the other four values tell only the state of English (US), its text and its images.
`--active` gives the messages that are turned on, also while they are in review or rejected, `--inactive` the ones that are
turned off; with neither flag the list has both. Read the message first (`messages get`), then fix it:

- `retry` sends again to Apple what failed to send, with the same content. Do it first. When `send_failed_reason` is
  `apple_limit`, it can fail again until Apple has room for the message.
- When Apple rejected a text or an image, you choose: `messages update` to correct it, `resubmit` to send the same content
  again (Apple can reject it again), or a discard to keep the live version.
- `discard-locale` drops the text edit of one language and brings its live text back; a language with no live version is
  removed from the message, and English (US) with no live version is refused (exit 4). Image edits stay.
- `discard-images` brings the live header image and bullet icons back, in all languages together. Text edits stay and can
  go to Apple review again, and a new bullet point keeps its icon.
- When a language waits for a rejected image (`blocked_by_image`), fix the image, not the text.

A discard cannot be undone, and none of the four turns on an inactive message. They print the message as it is now: when there
was nothing to fix, nothing changes and it is no error, so compare the statuses, and read the message again before the next
action. Each is sent once: when its answer is lost (exit 5, or 4 on a 5xx) the result is unknown; read the message.

`report` gives the metrics of the messages for a period, counted as the dashboard counts them, split by any combination of
`message`, `product`, `country` and `date` (a repeated `--group-by`); with none, one total row. It is a read with no effect:
it asks no question, needs no `--yes`, changes no message and sends nothing to Apple, so a script can run it with a
read-only token. `messages list` counts the last 12 months; for another period, use `report`.

```sh
adapty retention-messaging report --app UUID --mode production --date-from 2026-11-02 --date-to 2026-11-08 \
  --group-by message --group-by date --group-by country --csv > report.csv
```

The days are UTC and both ends count; the first day is at most 6 months ago. `--csv` and `--json` have every row. The CSV
columns are, in this order:

- `app_id`;
- the chosen ones of `date`, `product_id`, `product_name`, `country`;
- by message, `message_id`, `message_name`, `message_type` (`default`, `promo_offer`, `plan_switch`, `realtime`),
  `message_status` (`live`, `inactive`, `in_review`, `rejected`), `message_started_at`, `promo_offer_id`,
  `plan_switch_product_id` (several values joined with `;`, a list in `--json`);
- `shown`, `retained`, `churned`, `pending`, `matured`, `saved_users`, `save_rate`, `retention_rate`, `saved_revenue`,
  `calculated_at`.

`retention_rate` is `retained / (retained + churned)` and `save_rate` is `saved_users / matured` (the shows older than 24
hours), in percent. A rate with a zero divisor is empty (`null` in `--json`), not 0. To get the rate of several rows, sum
their counts first. `saved_revenue` is not rounded: round only a sum. Outcomes are as of `calculated_at`, so the same days
can give other numbers later. By message, a message with no shows has one row of zeros with no date, product or country.

The country is the one of the last purchase before the show (at most 12 months old), else of the nearest event of the
subscription, else `Unknown`; it can be wrong when the subscriber changed the store country. `message_started_at` can be
later than the first show. In sandbox, outcomes can be missing: Adapty imports only production transactions for analytics.

The Developer API, MCP and the CLI share the limits: 5 requests in 10 seconds and one running report for an app. On a 429
the command waits as long as the server asks and tries again, at most 3 attempts. A report that takes more than 7 seconds
is stopped with no data (exit 4) and is not repeated: use a shorter period or fewer breakdowns.

**Audiences** say which subscribers see which message, in an app with audiences on. The first audience from the top that takes
the subscriber and has a live message for the product answers; when none does, the default message shows. Each write takes
`--list-version`, the version of the list that you read: when the list changed after that read, nothing is written (exit 4,
`audience_list_version_conflict`). Read the list again and check the change against it; the CLI never reads it for you.

`messages create --show-to` says who sees a new promo message or a realtime text (`"type": "realtime"`, a text that Adapty sends
through an audience). With audiences on and no `--show-to`, the message gets an audience for everyone at the bottom of the list,
and so does an inactive promo message that no audience serves when you activate it. With audiences off, `--show-to`, realtime texts and the
audience writes are refused (`retention_audiences_disabled`).

**A/B tests** split the subscribers of one audience between messages. The first variant is the message that the audience serves
now; `"message_id": null` is the variant "Without this audience", whose subscribers go on to the next audience or the default
message:

```sh
adapty retention-messaging ab-tests create --app UUID --mode production --audience UUID \
  --variants '[{"message_id": "UUID", "weight": 80}, {"message_id": null, "weight": 20}]'
```

A Draft changes nothing that subscribers see. `start` locks the test and the segments and the message of its audience. `stop`
cannot be undone and needs `--winner` or `--no-winner`. Each write of audiences and A/B tests is sent once: when its answer is
lost, read the list or the test. The `--help` of each command has its full rules.

### Profiles

The profiles of the end users of an app: one profile with its access levels and events, the list, and the exact search.
Reads only.

```sh
adapty profiles get --app UUID (--profile UUID | --customer-user-id ID) [--events-limit N] [--show-personal-data]
adapty profiles list --app UUID [--country CODE]... [--page N] [--page-size N] [--show-personal-data]
adapty profiles search --app UUID --query VALUE [--show-personal-data]
```

The CLI sends only the flags you give. The API masks the personal data (email, phone number, names, birthday,
advertising IDs and the integration IDs) unless `--show-personal-data` is given, returns its
default number of the newest events unless `--events-limit` is given, and refuses a value over its limit (exit 4).
`search` matches a profile ID, customer user ID, email or store transaction ID exactly. A profile of another app, an
unknown or a deleted profile, and an unknown customer user ID exit 4 with `profile_does_not_exist`.

### Virtual currencies

The currencies of an app, the coins that each purchase of a product gives (the mappings), and the coin ledger.

```sh
adapty virtual-currencies list --app UUID [--page N] [--page-size N]
adapty virtual-currencies get CURRENCY_ID --app UUID
adapty virtual-currencies create --app UUID --code CODE --name NAME [--description TEXT] [--file PATH|-] [--yes]
adapty virtual-currencies update CURRENCY_ID --app UUID [--name NAME] [--description TEXT | --clear-description]
adapty virtual-currencies mappings upsert CURRENCY_ID --app UUID --file PATH|- [--yes --expected-updated-at UPDATED_AT]
adapty virtual-currencies mappings delete CURRENCY_ID --app UUID --product UUID [--yes --expected-updated-at UPDATED_AT]
adapty virtual-currencies transactions list --app UUID --date-from YYYY-MM-DD --date-to YYYY-MM-DD [--timezone ZONE]
                                            [--currency-code CODE] [--operation OP] [--feature F] [--sandbox | --no-sandbox]
                                            [--page-size N] [--cursor CURSOR]
adapty virtual-currencies profiles transactions list --app UUID (--profile UUID | --customer-user-id ID)
                                                     [--date-from YYYY-MM-DD] [--date-to YYYY-MM-DD] [filters as above]
                                                     [--page-size N] [--cursor CURSOR]
adapty virtual-currencies profiles balances get --app UUID (--profile UUID | --customer-user-id ID)
adapty virtual-currencies profiles transactions create --app UUID (--profile UUID | --customer-user-id ID)
                                                       --currency-code CODE --direction credit|debit --amount N
                                                       --operation OP --feature F [--reference-id ID] [--comment TEXT]
                                                       [--idempotency-key UUID] [--yes]
```

`--file` is a JSON array of full mapping items: `{product_id, product_type, rules}`, where each rule is
`{id, trigger, amount, expires}` with the trigger `purchase` (one-time), `purchase_or_renewal` or `free_period_start`
(subscription), or `{id, trigger: "schedule", credit_schedule: {interval, amount, expires}, stopped}` (subscription:
`amount` coins every `day`, `week` or `month` of the paid time, not longer than the billing period of the product).
`expires` is optional (none: never): `{type: "duration", value}` (ISO 8601, for example `P12M`) on `purchase`,
`{type: "period_end"}` on `purchase_or_renewal` and `free_period_start`, and `{type: "intervals", value}` in
`credit_schedule`. The rules of one trigger share one `expires`, and a mapping has at most one schedule rule that is
not stopped for each interval. `rules` is the full list of the mapping: keep the `id` of a rule from `get --json` to
change or stop that rule, a rule with no `id` is new, and a stored rule that the list leaves out is deleted. The server
refuses a rule with 400 (exit 4) and its message at the path of the field, for example
`upsert.0.subscription.rules.1.expires`. Its `error_code` names the refusal: `mapping_requires_rules`, `trigger_not_allowed`, `duplicate_rule_id`, `duplicate_schedule_interval`, `rule_expires_conflict`, `invalid_mapping_shape`, `invalid_rule_shape`, `expires_type_not_allowed`, `invalid_expires_value` or `reserved_key` (with several refused fields the code is the first one, and every field is listed); a wrong type, an unknown key or trigger or a missing key is `base_error`. Also `grant_rules_not_enabled` when the app cannot take these rules yet, and
`schedule_interval_longer_than_billing_period`. The old fields
`{product_id, product_type: "one-time", credit_per_purchase}` and
`{product_id, product_type: "subscription", credit_per_cycle, expiring, credit_on_trial_start}` are still accepted;
on a read they are null when the rules cannot be said in them, and a write of them to such a mapping fails with 409
`mapping_rules_not_expressible` (exit 4) and changes nothing. A file that is not a list with at least one object exits 2
with nothing sent. `mappings upsert` never removes a mapping that the file does not name; `mappings delete` removes one,
and the purchases of that product then give no coins and leave no ledger record. `get` prints one sentence for each
rule (`Scheduled credit: 20 coins every week`), and the transaction lists print the type of each row, with the slot of
a `scheduled_credit`.

`create`, `mappings upsert` and `mappings delete` ask: in a terminal `Apply? [y/N]` after the change (a currency cannot be
deleted and its code cannot change; each product as new or old → new), with `--json`, a pipe or no terminal exit 6. The
mapping writes read the currency first and send its `updated_at` as the token of the write; with `--yes` they need
`--expected-updated-at`, the `updated_at` that the user saw (exit 6 without it), and a currency changed after that read
fails with 409 (exit 4). `update` does not ask: it reads the currency and sends a field you leave out as read. No write
is sent twice: after a network error or a 5xx, read the currency before you repeat.

`profiles transactions create` credits or debits the coins of one profile, in one currency: a manual balance
adjustment, for a support case or a correction. It asks each time: in a terminal `Apply? [y/N]` after the profile and
the change, with `--json`, a pipe or no terminal exit 6 unless `--yes`. `--amount` must be a whole number (exit 2
otherwise); the other values are sent as given and the server checks them, the amount range too: a credit takes the
operation `reward`, `spend_reversal` or `adjustment`, a debit `reward_reversal`, `spend` or `adjustment`; a debit stops
at the spendable balance (`insufficient_balance`, exit 4), and a currency code that the app does not have is
`unknown_currency` (exit 4). The ledger row keeps `--comment` and `--reference-id`.

Each adjustment is sent with an idempotency key: `--idempotency-key`, else a new UUID v4. The key goes to stderr before
the send and is named in the answer (`idempotency_key` in `--json`) and in each failure. For one hour a repeat with the
same key gives the answer of the first write and writes nothing, also when the other flags differ; after that hour the
same key writes again. The adjustment is never sent twice by the CLI: when its answer is lost (exit 5, or 4 on a 5xx),
repeat the same command with `--idempotency-key` and the key of the failure, never with a new key. `idempotency_in_flight`
(exit 4) means that the first write with the key still runs: wait, then repeat with the same key.

The transaction lists give one page for each call, newest first. A page with more rows ends with `More rows:` and the
command of the next page, with the same flags and `--cursor`; a next page needs the same filters and time zone. For
totals and trends use the virtual currency charts of `adapty analytics`: a chart leaves out each profile with a sandbox
row and the list does not.

### Feedback

A short report to Adapty on how a task with the CLI or an Adapty skill went. Leave out secrets and personal
data. There is no `--app`: put app, flow or other ids into the message when they matter:

```sh
adapty feedback --sentiment positive --message "Imported the paywall from Canva in one pass"
adapty feedback --sentiment negative --message "flows config update rejected a valid button twice" \
  --feature flow-generator --context "editing the paywall screen"
```

`--sentiment` is `positive`, `neutral` or `negative`. `--feature` takes letters, digits, `.`, `_` and `-`;
Adapty records `unknown` when it is left out. The CLI won't send a report containing something that looks like
an API key, a bearer token, a JWT or an email address; it exits 2 and names the flag to fix.

### Version

Print the installed version, and see whether a newer one is out. The command asks the public npm registry
(`registry.npmjs.org`) for the latest version of `adapty`; it does not use your npm settings, keeps no cache and
sends nothing to Adapty. No other command asks the registry.

```sh
adapty version
adapty version --json
```

The first line is the same as `adapty --version`. When npm has a newer version, a second line says so:
`A new version of adapty is available: <latest>. Update: npm i -g adapty@latest`. When the registry does not
answer in 3 seconds, the request fails, or the answer has no valid version, the human output prints
`Could not check for a newer version.` on stderr; `--json` prints nothing on stderr. The exit code is 0 in all
these cases. `--json` gives `{"installed": "...", "latest": "..." | null, "update_available": true | false}`;
`latest` is `null` when the registry could not say.

### Apple Search Ads

Apple Search Ads commands live under `adapty asa` and talk to the ASA service rather than the Developer
API. They take **no `--app`**: the scope is the company behind your token. A connected Apple Ads account and
an active Ads Manager subscription are required — `adapty asa whoami` tells you where you stand.

```sh
adapty asa whoami                      # company, how access was granted, Apple connection state
adapty asa connect [--no-wait]         # link an Apple Search Ads account
adapty asa apps list                   # apps promoted in Apple Search Ads
adapty asa orgs list                   # Apple Search Ads organizations
```

Every list takes scope filters, and they narrow the query rather than the printed page — `asa keywords list`
unfiltered pages through the whole account, while one ad group is a handful of rows, so scope the read:

```sh
adapty asa campaigns list --app APP_UUID --status PAUSED
adapty asa ad-groups list --campaign CAMPAIGN_UUID
adapty asa keywords list --ad-group AD_GROUP_UUID --status ACTIVE
adapty asa keywords list --ad-group AD_GROUP_UUID --ad-group OTHER_UUID   # repeatable
adapty asa keywords list --app APP_UUID --live-only                    # ACTIVE, ad group and campaign ENABLED
adapty asa creatives list --app APP_UUID
```

#### Segments from Apple Search Ads entities

The Ads Manager "create segment" button, as commands. Each one builds an Adapty segment with a single
attribution filter over the Apple ids of the chosen entities and names it `[ASA] Campaign: <name>` (or the ad
group / keyword wording), so the dashboard recognises it as its own. These commands write through the Developer
API, which is why they are the one place in the `asa` topic that takes `--app`: the Adapty app the segment
belongs to, from `adapty apps list`.

```sh
adapty asa segments create --app APP_UUID --campaign CAMPAIGN_UUID
adapty asa segments create --app APP_UUID --campaign UUID_1 --campaign UUID_2 --title "[ASA] Brand campaigns"
adapty asa segments create --app APP_UUID --ad-group AD_GROUP_UUID
adapty asa segments create --app APP_UUID --ad-group AD_GROUP_UUID --keyword KEYWORD_UUID --keyword OTHER_UUID
adapty asa segments update SEGMENT_UUID --app APP_UUID --campaign CAMPAIGN_UUID     # keeps title and description
adapty asa segments list --app APP_UUID [--campaign CAMPAIGN_UUID | --ad-group AD_GROUP_UUID]
```

One kind of entity per call. `--keyword` needs exactly one `--ad-group` to look the keywords up in. `list` shows
the `[ASA]`-titled segments; with `--campaign` or `--ad-group` it keeps only those whose filter carries that
entity, so a script can check for an existing segment before creating one. Any other filter shape goes through
`adapty segments create`.

`--campaign-group`, `--app`, `--campaign`, `--ad-group` are repeatable and take the UUIDs printed by the
matching list command; `--search` matches names case-insensitively. Each list accepts only the filters that
make sense for it: `--ad-group` starts at keywords, negative keywords, search terms and ads, `--status` is
`ENABLED`/`PAUSED` everywhere except keywords, which are `ACTIVE`/`PAUSED`, and `asa ads list` has no `--app`
because ads hang off ad groups. An id belonging to another company simply matches nothing.

Campaign structure. These lists return metadata only — numbers come from `asa metrics`, and only
`asa search-terms list` takes `--date-from` / `--date-to` (default: today):

```sh
adapty asa campaigns list
adapty asa campaigns get CAMPAIGN_ID
adapty asa campaigns create --org UUID --name "Winter push" --adam-id 123456 --country US --daily-budget 50
adapty asa campaigns create --org UUID --name "LOC push" --adam-id 123456 --country US --daily-budget 50 \
  --invoice-advertiser "Acme Inc" --invoice-order-number PO-42 --invoice-contact-name "Jane Doe" \
  --invoice-contact-email jane@acme.com --invoice-billing-email billing@acme.com   # payment_model LOC
adapty asa campaigns update CAMPAIGN_ID [--status PAUSED] [--daily-budget 80] [--country US]

adapty asa ad-groups list
adapty asa ad-groups get AD_GROUP_ID
adapty asa ad-groups create --campaign UUID --name "Brand terms" --default-bid 1.20
adapty asa ad-groups create --campaign UUID --name "Automated Max Conv" --automated   # Max Conversions campaigns
adapty asa ad-groups update AD_GROUP_ID [--default-bid 1.50] [--status PAUSED]

adapty asa ads list
adapty asa ads get AD_ID
adapty asa ads create --ad-group UUID --creative-id 4321 --name "Summer ad"
adapty asa ads update AD_ID [--name "..."] [--status PAUSED]
```

Bulk structure creation submits a whole tree — campaigns with nested ad groups, keywords, negative keywords
and ads — in one call. The input is a JSON structure (the natural path for an AI agent: generate it, pipe it
in), or a native Apple Ads template converted server-side. The whole payload is validated before anything is
created — a rejection lists every bad node; on acceptance the command polls progress and prints the final
report (`success` / `partial` / `failed`, with per-object failures):

```sh
adapty asa campaigns bulk-create --file structure.json          # JSON structure, waits and reports
cat structure.json | adapty asa campaigns bulk-create --file -  # same, from stdin
adapty asa campaigns bulk-create --file structure.json --no-wait
adapty asa campaigns bulk-create --from-file Campaign_And_Adgroup_Template.xlsx --org-id 1234567
adapty asa campaigns bulk-create --from-file keywords_template.csv --org-id 1234567 --preview
adapty asa campaigns bulk-status OPERATION_ID
```

The structure is `{campaign_group_id | campaign_group_internal_id, campaigns: [...]}` where each campaign
node either creates (`payload`) or addresses an existing campaign by id (an *anchor*, optionally carrying
`update_payload`), and nests `ad_groups` with `keywords`, `negative_keywords` and `ads` the same way.
`--from-file` takes the native Apple Ads templates and needs `--org-id` (the Apple org id from
`asa orgs list`); `--preview` prints the converted request without creating anything. Conversion issues are
reported with their sheet, row and column.

Keywords are always applied as a batch, at most 100 per call, and a partial rejection is reported per item:

```sh
adapty asa keywords list [--live-only]
adapty asa keywords duplicates --app APP_UUID [--country US ...] [--ignore-match-type]  # same keyword in several ad groups / campaigns; max 500 groups
adapty asa keywords recommend --adam-id 1668337467 --country US [--type brand|generic|competitor] [--page 1] [--page-size 100]
adapty asa keywords add --ad-group UUID --text "running shoes" --text "trail shoes" [--bid 1.20] [--match-type EXACT]
adapty asa keywords add --ad-group UUID --from-file keywords.txt
adapty asa keywords update KEYWORD_ID [KEYWORD_ID...] [--bid 2.00] [--status PAUSED]

adapty asa negative-keywords list
adapty asa negative-keywords add --ad-group UUID --text free
adapty asa negative-keywords add --campaign UUID [--all-ad-groups] --text free

adapty asa search-terms list [--date-from ... --date-to ...] [--overlap-only]
adapty asa search-terms low-volume --adam-id 1668337467 [--targeting-status new] [--order-by local_spend]   # the terms Apple hides in the regular report; last 28 days by default

adapty asa change-history list --campaign-group UUID [--date-from ... --date-to ...] [--entity-type Campaign --event-type UPDATE]
adapty asa change-history list --campaign-group UUID --fields                    # flat rows: field, old values, new values (page size 10)
adapty asa change-history get Campaign.444555666.TXN_ID --campaign-group UUID   # detail_id comes from the list
```

Change history is read live from Apple (proxied from the Apple Ads Platform API; Apple keeps 6 months). Its id filters (`--campaign`, `--ad-group`, `--entity-id`, `--user`, `--txn`) take Apple's own ids, not UUIDs; `modified_by` is an Apple user id, not an email.

Product pages and rule-based automations:

```sh
adapty asa product-pages list
adapty asa product-pages sync [--adam-id 123456]

adapty asa automations list
adapty asa automations get AUTOMATION_ID
adapty asa automations create --file rule.json [--run-now] [--target-ad-group UUID ...]
adapty asa automations update AUTOMATION_ID [--stop] [--start] [--name "..."] [--file rule.json] [--target-ad-group UUID ...]
adapty asa automations run AUTOMATION_ID [--dry-run]
adapty asa automations runs AUTOMATION_ID
```

A rule file carries the whole rule: `name`, `status` (1 active, 0 stopped), `operate_with` (what the
rule iterates over), `apply_to` (where it looks), exactly one condition, exactly one action and a
`run_frequency`. The API stores one action and one condition per rule and rejects anything else.

| Field           | Shape                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------- |
| `operate_with`  | `search-term`, `targeting-keyword`, `campaign`, `ad-group`                                   |
| `apply_to[]`    | `{"internal_id": UUID, "type": "campaign-group" \| "app" \| "campaign" \| "ad-group" \| "targeting-keywords"}` |
| `conditions[0]` | `{"operator": ..., "args": number, "operand": {...}}`, or `{"operator": "and" \| "or", "args": [condition, ...]}` |
| `operator`      | `eq`, `neq`, `gt`, `gte`, `lt`, `lte` for a leaf; `and`, `or` to nest                        |
| `operand.field` | a metric name in dashboard nomenclature — the same vocabulary `asa metrics --metric` takes    |
| `date_range_type` | `today`, `yesterday`, `last_1_d`, `last_3_d`, `last_7_d`, `last_14_d`, `last_28_d`, `last_30_d`, `last_60_d`, `last_90_d`, `custom` |
| `run_frequency` | `{"type": "daily", "hour": 8}`, `{"type": "hour", "value": 24, "start_time": 8}`, `{"type": "weekly", "weekdays": ["monday"], "hour": 8}`, `{"type": "monthly", "days": [1], "hour": 8}`, `{"type": "once", "date_time": "2026-10-01T09:00:00Z"}` — `hour` and `start_time` are UTC |

The `add-as-keyword-to` action promotes what the rule found into a keyword in one or more target ad
groups. Its `params` differ by `operate_with`, and the API picks the variant by shape without a
discriminator: a key that belongs to another variant makes it silently choose that variant and drop
the rest, which is how a rule ends up as "Add as keyword to 0 ad groups". `negate` and
`skip_enable_duplicate_keywords` exist only on a `search-term` rule, `pause_in_original_ad_group`
only on a `targeting-keyword` one, and `targets` holds `internal_ids` — never `ids`.

A full `search-term` rule — every term with 10+ taps over the last week becomes an exact keyword in
the target ad group at the term's own CPT, and is negated in the ad group it came from:

```json
{
  "name": "Search term harvester",
  "status": 1,
  "operate_with": "search-term",
  "apply_to": [{"internal_id": "CAMPAIGN_UUID", "type": "campaign"}],
  "conditions": [
    {
      "operator": "gte",
      "args": 10,
      "operand": {
        "field": "taps",
        "field_type": "base_field",
        "date_range_type": "last_7_d",
        "date_range_size": 0,
        "date_range_offset": 0,
        "by_days": null
      }
    }
  ],
  "actions": [
    {
      "type": "add-as-keyword-to",
      "params": {
        "targets": {"type": "ad-group", "internal_ids": ["AD_GROUP_UUID"]},
        "cpt_bid": {"type": "search_term_current_cpt", "value": null},
        "match_type": "EXACT",
        "negate": {"enabled": true, "type": "ad-group"},
        "skip_enable_duplicate_keywords": false
      }
    }
  ],
  "run_frequency": {"type": "daily", "hour": 8}
}
```

The same action on a `targeting-keyword` rule — a broad keyword that has earned installs graduates
into the exact ad group at its current bid and is paused where it was:

```json
{
  "name": "Graduate broad keywords to exact",
  "status": 1,
  "operate_with": "targeting-keyword",
  "apply_to": [{"internal_id": "SOURCE_AD_GROUP_UUID", "type": "ad-group"}],
  "conditions": [
    {
      "operator": "gte",
      "args": 3,
      "operand": {
        "field": "total_installs",
        "field_type": "base_field",
        "date_range_type": "last_14_d",
        "date_range_size": 0,
        "date_range_offset": 0,
        "by_days": null
      }
    }
  ],
  "actions": [
    {
      "type": "add-as-keyword-to",
      "params": {
        "targets": {"type": "ad-group", "internal_ids": ["EXACT_AD_GROUP_UUID"]},
        "cpt_bid": {"type": "keyword_current_bid", "value": null},
        "match_type": "EXACT",
        "pause_in_original_ad_group": true
      }
    }
  ],
  "run_frequency": {"type": "daily", "hour": 8}
}
```

Rather than hand-writing that `params` block, pass the action flags — they fill in or override
`actions[0].params` in the file, and the CLI refuses a rule the API would have quietly accepted and
broken:

```sh
adapty asa automations create --file rule.json --target-ad-group AD_GROUP_UUID \
  --match-type EXACT --cpt-bid-type search_term_current_cpt --negate ad-group
adapty asa automations create --file rule.json --target-ad-group AD_GROUP_UUID \
  --match-type BROAD --cpt-bid-type set_to --cpt-bid 1.50 --no-negate --skip-enable-duplicates
adapty asa automations update AUTOMATION_ID --target-ad-group AD_GROUP_UUID \
  --match-type EXACT --cpt-bid-type search_term_current_cpt
```

| Flag                       | Where it lands                                                        |
| -------------------------- | --------------------------------------------------------------------- |
| `--target-ad-group`        | `targets.internal_ids`, repeatable; a rule without one does nothing    |
| `--match-type`             | `match_type`: `BROAD` or `EXACT`                                      |
| `--cpt-bid-type`           | `cpt_bid.type`: `ad_group_default_bid`, `set_to`, `search_term_current_cpt`, `keyword_current_bid` |
| `--cpt-bid`                | `cpt_bid.value`: the bid itself with `set_to` (required), a percent markup on the entity's own bid with `search_term_current_cpt` / `keyword_current_bid`, rejected with `ad_group_default_bid` |
| `--negate` / `--no-negate` | `negate` (search-term rules): `ad-group` or `campaign`, or off        |
| `--skip-enable-duplicates` | `skip_enable_duplicate_keywords` (search-term rules)                  |
| `--pause-original`         | `pause_in_original_ad_group` (targeting-keyword rules)                |

`--cpt-bid-type` and `--match-type` have no defaults, here or in the API: a bid and a match type are
a spend decision and a reach decision, so when `params` are built from scratch the CLI asks for them
instead of guessing. On `update`, an action flag turns the call into a read-modify-write — the rule
is read, `actions[0].params` is rebuilt and the whole `actions` list is written back, since the API
replaces it wholesale. That also repairs a rule whose stored `params` carry the wrong shape: only
the keys that fit are kept, the strays are dropped, and anything missing has to come from a flag. A
dashboard edit made between the read and the write is overwritten.

The keyword autopilot manages the bid of the keywords you enroll and can pause them; the budget autopilot moves
daily budget between campaigns and pauses campaigns that spend without results. Both can write to Apple Ads, so
their state is worth reading before a change:

```sh
adapty asa keyword-autopilot list [--status paused --paused-code no_volume] [--enabled]
adapty asa keyword-autopilot get AUTOPILOT_KEYWORD_ID
adapty asa keyword-autopilot enroll --targeting-keyword KEYWORD_UUID --target-cpp 12.50 [--cap 3] [--country US]
adapty asa keyword-autopilot unenroll AUTOPILOT_KEYWORD_ID
adapty asa keyword-autopilot eligibility --targeting-keyword KEYWORD_UUID [--targeting-keyword KEYWORD_UUID] [--target-cpp 12.50] [--country US]
adapty asa keyword-autopilot status
adapty asa keyword-autopilot update --mode live|dry_run|off --adam-id 123456 | --mode live|dry_run|off --all-apps | --enable | --disable
adapty asa keyword-autopilot decisions [--date-from 2026-09-01 --date-to 2026-09-07] [--keyword AUTOPILOT_KEYWORD_ID] [--severity alert]
adapty asa keyword-autopilot report [--date-from 2026-09-01 --date-to 2026-09-14] --json

adapty asa budget-autopilot enroll
adapty asa budget-autopilot status
adapty asa budget-autopilot update --mode live|dry_run|off --adam-id 123456 | --mode live|dry_run|off --all-apps | --enable | --disable
adapty asa budget-autopilot fronts [--campaign-group UUID] [--adam-id 123456]
adapty asa budget-autopilot candidates
adapty asa budget-autopilot decisions [--date-from 2026-09-01] [--severity critical] [--execution-status failed]
adapty asa budget-autopilot exclude CAMPAIGN_UUID
adapty asa budget-autopilot include CAMPAIGN_UUID
```

`asa keyword-autopilot list` prints the autopilot keyword id that `get`, `unenroll` and `decisions --keyword` take;
`enroll --targeting-keyword` takes the keyword id from `asa keywords list` instead. `--target-cpp` is the target cost
per paying user in the currency of your Apple Ads account (the keyword's bid currency, nothing converted), not a custom
product page. `--cap` is used as given instead of the computed cap and limits the autopilot's raises only while the
keyword ramps and is tested; a `working` or `provisional` keyword may be bid above it. `--aggressiveness` multiplies the
computed cap and has no effect with `--cap`. The mode is set per app: `keyword-autopilot status` lists each app with its mode in `apps`, and `update --mode` switches one app (`--adam-id`) or every app (`--all-apps`); a new app starts in dry run, where a pause is only logged and the keyword stays under review. `--mode off` takes an app out of the autopilot (no bid changes; targets and settings kept), and `--mode dry_run` or `live` turns it back on. `enroll` takes one keyword per call; `unenroll` leaves the bid and the Apple status as they are, and enrolling again starts the test over.
The decision feeds take a date or a datetime for `--date-from` / `--date-to` (default the last 7 days). Feeds are newest first and the
default end is "now" at every call, so page with a fixed `--date-to` and `--offset` (the "More decisions follow" hint
prints the `--date-to` to reuse). The report covers at most 60 days and is refused, not trimmed, above the company keyword limit (50000 by default) or
50000 journal entries.

The budget autopilot runs in `dry_run` (the dashboard's Preview: it plans and writes nothing to Apple Ads) or `live`
(it changes campaign daily budgets and can pause campaigns). The mode is set per app: `status` lists each app with its
mode in `apps` (while the autopilot is off or Live is closed every app reads `dry_run`), a new app starts in dry run, and
`update --mode` switches one app (`--adam-id`) or every app (`--all-apps`); budget moves only between campaigns of apps in
the same mode, and the campaigns of a Live app are locked; `--mode off` takes an app out of the autopilot (its campaigns are
not moved nor used as donors or receivers; targets and settings kept, `status` reads `off`), and `--mode dry_run` or
`live` turns it back on; `--mode` without either exits 2. `--enable` and `--disable` turn the whole autopilot on or off and keep
the mode of each app. `update` stops with an error (exit 1) and sends nothing when the company is not connected
(`enroll` connects it, always in dry run) or when it would switch to Live while Live is not available, and says so
(exit 0) without sending when `--mode live` names apps that are already Live; before Live it lists the campaigns that go
live and asks. `exclude` keeps a
campaign out of the autopilot; `include` lifts the exclusion, and the next weekly run decides whether the campaign is
managed again.

The budget advisor gives daily advice on campaign budgets: raise one (`add`), move spend from a weak campaign to a
strong one of the same app (`move`), check the keywords and bids of a weak one (`check`), or wait (`early`). It changes
nothing until you apply an advice:

```sh
adapty asa budget-advisor summary
adapty asa budget-advisor list [--kind add --kind move] [--confidence high] [--adam-id 123456] [--campaign-group UUID]
adapty asa budget-advisor get RECOMMENDATION_UUID
adapty asa budget-advisor apply RECOMMENDATION_UUID [--variant step_40 | --daily-budget 135.50] [--insurance | --season-return]
adapty asa budget-advisor dismiss RECOMMENDATION_UUID --reason no_budget [--comment "Not this month"] [--abandon ACTION_UUID]
adapty asa budget-advisor journal [--date-from 2026-12-01] [--action-type apply] [--followups]
```

`apply` reads the recommendation, shows the budgets it will write and asks first; by default it applies the
recommended variant. To confirm without the prompt, run the command the preview prints: `--yes` with `--refreshed-at`
(the version of the recommendation), the amount, and `--resume` when it finishes an unfinished apply. When the advice
was issued again since, or an apply was left unfinished since, the command sends nothing. A dismissal of a half-done
move ends its unfinished apply for good, so its confirmation names that apply (`--abandon`). `--insurance` adds the advisor rules to a raise (a revert on day 7 when the campaign pays back
poorly, and a ladder while it keeps hitting the budget). A dismissed advice is not shown again for 14 days. `get` and
`journal --followups` show what the campaigns did 3 and 7 days after an apply or a dismissal.


Metrics take an entity level, a period and an optional metric selection. Rows come back one per entity,
aggregated and sorted server-side, so a top-N or a breakdown is a single call — use `--order-by` with a small
`--page-size` for rankings, `metrics overview` for account totals and time series, and one big page (up to
1000 rows) when you genuinely need every row; never sum pages client-side:

```sh
adapty asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31
adapty asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --order-by spend --page-size 5
adapty asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --group-by country --page-size 1000
adapty asa metrics --entity keyword --date-from 2026-07-01 --date-to 2026-07-31 --metric spend --metric roas
adapty asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --metric roas --by-days 7 --by-days 90
adapty asa metrics overview --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 [--period-unit week]
```

Money amounts take the currency of the campaign group; `--currency` is only needed to override it (the server rejects a mismatch).
Cohort windows past `meta.max_valid_day` come back `null` (blank cells in the table); `meta.units` and `meta.warnings` are printed under the table.

There is no `ltv` metric: lifetime value is a cohort metric read at a renewal window, so `--by-days` is how you
ask for day-7 or day-90 values — on either route, up to 16 windows per call. `--order-by-day` ranks the rows by
one of those windows, which is how you get the top campaigns by day-90 ROAS in a single call.

Competitor summary takes 1–5 Apple App Store IDs and covers the last full month across every country — there
are no period or country flags on purpose. The first call on a cold cache can take tens of seconds:

```sh
adapty asa competitors summary --app-ids 111111111,2222222
```

Writes go straight to Apple and take seconds, so every writing command first prints the exact request body and
asks for a yes. `--yes` skips the question for scripts; in a pipe or under `--json` the command refuses instead
of waiting for input that will never come. There is no undo — the CLI has no delete.

Every write also carries an idempotency key. The CLI generates one per invocation and retries once on a
network error, so a request that died on the wire is never applied twice. Pass `--idempotency-key` to pin the
key yourself: re-running a script with the same key within 24 hours replays the stored result — the CLI prints
"Already applied earlier — showing the stored result." — instead of creating a second entity. The same key
with a different body is rejected (`422 cli_idempotency_key_reuse`), and a concurrent duplicate answers
`409 cli_idempotency_in_progress`.

Analytics is rate limited per company: the metrics routes get 5 calls a minute (at most 2 in any 10 seconds)
and share a pool of two concurrent queries with the search-terms list — a busy pool answers
`429 cli_analytics_busy`, an exhausted window `429 cli_rate_limit_exceeded`, both with the exact wait in
`Retry-After`. The CLI absorbs a single 429 on its own — it waits the announced `Retry-After` (up to 60
seconds; cool-downs are never waited out) and retries once — so a 429 that reaches you means the retry failed
too. A 429 counts against the token only when the same command is refused again before its previous
`Retry-After` has run out; 20 of those within 5 minutes put the token into an escalating cool-down
(`cli_cooldown_active`, 5 minutes → 30 minutes → 3 hours). Retries during the pause don't extend it, but the
cure is fixing the failing request, not waiting out the pause in a loop. An automation run is queued rather
than awaited: `run` prints a run ID and the outcome shows up in `adapty asa automations runs`.

### Analytics

The analytics of an app, as the dashboard shows them, live under `adapty analytics`: the charts, conversions, the
funnel, retention, LTV and cohorts, all on the Developer API with the same token.

```sh
adapty analytics catalog --app APP_UUID                          # operations, charts, conversions, filters
adapty analytics values --app APP_UUID --dimension country       # what --filter country=... takes
adapty analytics chart --app APP_UUID --chart revenue --date-from 2026-07-01 --date-to 2026-09-30 \
  --group-by country --compare-from 2026-04-01 --compare-to 2026-06-30
adapty analytics funnel --app APP_UUID --date-from 2026-07-01 --date-to 2026-09-30 --csv
```

Every data command (`chart`, `conversion`, `funnel`, `retention`, `ltv`, `cohort`) answers in one shape: the
number of the period, then segments with the total first (`is_total`), each group keyed by the raw backend value.
`--json` prints the API answer unchanged; `--csv` prints a table made from it (one row per group, total first; a
compared period in `compare.*` columns);
the human view prints a short table (one row per group, total first, money with 2 decimals, `—` for a missing
value) and `No data for this period.` for an empty window. The analytics numbers never add to the `attribution`
numbers. Dates are
inclusive days of `--timezone`, else the app time zone. Only `chart` and `conversion` take a compared period. Bad
input exits 2 before anything is sent; a refusal exits 4 with the API's error code; a missing token or an app the
token cannot access (403) exits 3; an Adapty that cannot be reached (no connection) exits 5 with
`Could not reach <url>`, or `code: network_error` and `status: 0` under `--json`. Each analytics route has its own
rate limits: 25 requests per 10 seconds per app and 360 per minute for all callers together. Over a limit, the command exits 4 with the wait
(`retry_after_seconds` in `--json`).

The analytics queries are stricter than the Export API and the dashboard: a filter or grouping that the report does
not take is a 400 that names the field, never ignored; the funnel refuses the `cancellation_reason` filter; retention
and conversion group by the dashboard's retention list; retention, LTV, cohort and funnel take no compared period.
The full list is in `docs/agent/analytics.md`.

### Attribution

Attribution analytics across ad networks live under `adapty attribution` and talk to the attribution service
rather than the Developer API, with the same token. `report` and `values` take `--app`; the two catalogs take no
app.

```sh
adapty attribution metrics       # metric names a report can ask for
adapty attribution dimensions    # dimensions a report can group or filter by
adapty attribution values --app APP_UUID --date-from 2026-08-01 --date-to 2026-08-31 --dimension campaign
adapty attribution report --app APP_UUID --date-from 2026-08-01 --date-to 2026-08-31 \
  --metrics spend,installs,d7_roas --group-by date,campaign --granularity week \
  --filter country=US,GB --revenue-basis proceeds --sort spend:desc
```

Dates are inclusive days in the app's timezone. `--metrics` and `--group-by` take repeated flags or
comma-separated lists; `--filter dimension=value[,value]` repeats, where one value matches exactly and several
match any of them; `--sort field[:asc|desc]` is ascending unless told otherwise. `--json` prints the service's
answer unchanged (`{"success", "data", "meta"}`). In the human view a metric that cannot be computed prints
`—`, never `0`.

A rejected request exits 4 and carries the service's `error_code` in the `--json` error, e.g.
`attribution_unknown_metric` or `attribution_access_required` (the company has no attribution access — logging
in again does not help). `report` and `values` are sent once and never retried: on `attribution_busy` (429) or
an unavailable service (503), wait for the `Retry-After` the service sent before running the query again. The
`--json` error carries that wait as `retry_after_seconds`, whenever the service sent one.

### Global Flags

| Flag          | Description                            |
| ------------- | -------------------------------------- |
| `--json`      | Output as JSON                         |
| `--help`      | Show help                              |
| `--page`      | Page number (default: 1)               |
| `--page-size` | Items per page (default: 20, max: 100; `asa` commands: default 100, max 1000) |

## Paywall Preview

`adapty flows config preview <config_file>` turns a local flow config into a render URL. On a TTY it opens the
browser; piped or with `--json` it prints the URL alone. Screenshotting is the caller's job — the CLI only
builds the URL.

> **Small configs only.** This is a quick-look escape hatch. The config travels in the URL fragment, and past
> roughly **32KB of pretty-printed JSON** the render page becomes slow and unreliable. Trim to the screen you
> care about, or preview the saved flow in the dashboard builder instead.

> **That URL is huge.** Even a config the page renders happily produces thousands of characters, and a 668KB
> flow yields ~113,000. Nobody should read it — **agents especially should never let it into their context.**
> Pipe it into whatever captures the screenshot:
>
> ```sh
> adapty flows config preview flow.json --screen scr_abc | node capture.mjs --out shot.png
>
> # or, for a tool that wants a flag instead of stdin:
> node capture.mjs --url "$(adapty flows config preview flow.json --screen scr_abc)" --out shot.png
> ```
>
> Prefer the pipe: it has no size limit, while an argument is capped by the shell (~1MB, so a config around
> 6MB).

See [skills/adapty-cli/references/cli-commands.md](skills/adapty-cli/references/cli-commands.md#preview) for
the flags and the size ceiling.

## Environment Variables

| Variable             | Description                                                                             |
| -------------------- | --------------------------------------------------------------------------------------- |
| `ADAPTY_TOKEN`       | Override stored auth token                                                              |
| `ADAPTY_API_URL`     | Override Developer API base URL (default: `https://api-admin.adapty.io/api/v1/developer`) |
| `ADAPTY_ASA_API_URL` | Override Apple Search Ads base URL (default: `https://api-asa-admin.adapty.io/api/v1/cli`) |
| `ADAPTY_MIGRATION`   | Migration id used by `adapty migrations` when `-m` is not given                          |
| `ADAPTY_ATTRIBUTION_API_URL` | Override attribution base URL (default: `https://api-ua.adapty.io/api/v1/cli`) |
| `ADAPTY_APP_URL`     | Override dashboard base URL (default: `https://app.adapty.io`). Used by `flows config preview` for the fixed `/flow-preview` route, and by `auth login` to keep the verification link on that host |

The API URLs are independent: pointing `ADAPTY_API_URL` at a staging host leaves `adapty asa` and
`adapty attribution` on their own defaults, and the other way round.

When a coding agent runs the CLI, its name goes at the end of the `User-Agent` of each request to the Adapty APIs (for
example, `agent/codex`). The name is the value of `AI_AGENT`, sent as it is, when it has only Latin letters, digits and
`. _ @ -` and is not too long. When `AI_AGENT` is not set, is only a flag (`1`, `true`) or is not a valid name, the CLI
looks for the variables that known agents set, such as `CODEX_CI`, and sends the name of the agent, never the value of
the variable. To send no name, set `AI_AGENT=0`.

## Claude Code Skill

Install the Adapty CLI skill for Claude Code:

```sh
npx skills add adaptyteam/adapty-cli --skill adapty-cli
```

## Development

```sh
pnpm install
pnpm build
./bin/run.js apps list
```

## License

MIT
