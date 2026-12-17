# Apple Search Ads — Managing Campaigns

Everything under `adapty asa` is scoped to the company behind the token, not to one app.
No command in this file takes `--app` to select scope — the one exception is `--app` as a
list filter, covered in [Scope filters](#scope-filters). Ids are the UUIDs printed by the
matching list command; never invent one.

All `list` commands paginate: `--page` (default `1`), `--page-size` (default `100`, max
`1000`) — prefer one big page over a pagination loop. Counting entities costs nothing
extra: every list response carries `meta.pagination.count`, so `--page-size 1` answers
"how many X do I have" without walking pages. The exception is `asa keyword-autopilot list`, which pages
by `50` (max `200`); the autopilot decision feeds page with `--limit` / `--offset`, and `asa budget-autopilot fronts`
is not paginated — see [Keyword autopilot](#keyword-autopilot) and [Budget autopilot](#budget-autopilot). `asa
budget-advisor list` is not paginated either, and `asa budget-advisor journal` pages by `50` (max `200`) — see
[Budget advisor](#budget-advisor).

Every `list` and `get` command in this file returns metadata only, no metrics. Every number
— spend, ROAS, or anything else — comes from `asa metrics`. The exception is the autopilot: the keyword
autopilot `report` and `get` carry spend and funnel numbers of the enrolled keywords, `asa budget-autopilot
fronts` those of the managed campaigns, and the `asa budget-advisor` commands the spend, revenue and budgets behind
their advice.

## Account and discovery

| Command | Flags | Notes |
|---|---|---|
| `asa whoami` | none | Company, how access was granted, Apple connection state. Run this first. Ads Manager access comes from the trial (`access_source: trial`) or a subscription (`payg`, `legacy`); without either, every other `asa` command answers `402 ads_manager_subscription_required`. |
| `asa connect` | `--no-wait` optional | Prints the Apple authorization link and waits for the link to be completed; `--no-wait` returns immediately instead of waiting. |
| `asa apps list` | pagination only | Apps promoted in Apple Search Ads. Its rows supply `--adam-id` for `campaigns create`. |
| `asa orgs list` | pagination only | Apple Search Ads organizations. Each row carries two identifiers, not interchangeable: `internal_id` (a UUID) and `org_id` (Apple's numeric id). `--org` on `campaigns create` takes `internal_id` — passing the numeric `org_id` fails with "Invalid org ID format." `payment_model` (`LOC`/`PAYG`) tells you whether campaigns in that organization need Invoicing Options — see [Line of credit](#line-of-credit-loc-organizations). |

## Campaigns

| Command | Flags | Notes |
|---|---|---|
| `asa campaigns list` | scope filters only | Metadata only. Rows carry `campaign_type` (`null` when not set),  `creation_time`, `modification_time` and `time_zone` (the campaign group time zone); read launch dates in that zone, not UTC. |
| `asa campaigns get <id>` | positional UUID | Metadata only; carries `campaign_type` (`null` when not set). |
| `asa campaigns create` | `--org`, `--name`, `--adam-id`, `--country` (repeatable), `--daily-budget`; optional `--status` (`ENABLED`/`PAUSED`, no default), `--target-cpa`, `--bidding-strategy`, `--supply-source` (repeatable, default `APPSTORE_SEARCH_RESULTS`), `--billing-event` (`IMPRESSIONS`/`TAPS`, default `TAPS`), `--ad-channel-type` (`DISPLAY`/`SEARCH`, default `SEARCH`), `--campaign-type` (`Brand`/`Competitor`/`Custom`/`Discovery`/`Generic`/`Max Conversions`, quote the last one), `--invoice-advertiser`, `--invoice-order-number`, `--invoice-contact-name`, `--invoice-contact-email`, `--invoice-billing-email` (all five together, LOC organizations only) | `--org` takes the UUID (`internal_id`) from `asa orgs list`, not that row's numeric `org_id`; `--adam-id` comes from `asa apps list`. `--status` has no default — pass `--status PAUSED` only when the user asks to launch without spending (see [Budget and serving](#budget-and-serving)). The response carries `serving_status` and `serving_state_reasons`; when the campaign is `NOT_RUNNING` the command prints the reason and the fixing command — see [Max Conversions](#max-conversions-campaigns) and [Line of credit](#line-of-credit-loc-organizations). `--campaign-type` is an Adapty label for the campaign role: it is not sent to Apple and is not `--ad-channel-type`. The budget autopilot takes only `Generic` and `Competitor` campaigns; a campaign without a type is skipped until it has one. |
| `asa campaigns update <id>` | at least one of `--name`, `--status`, `--country`, `--daily-budget`, `--target-cpa`, `--bidding-strategy`, `--campaign-type` (alone is a valid change), or `--invoice-advertiser`, `--invoice-order-number`, `--invoice-contact-name`, `--invoice-contact-email`, `--invoice-billing-email` together | The `--invoice-*` flags replace the stored Invoicing Options as a whole — pass all five, a partial set exits 2 before the network. `--campaign-type` takes the same values as on `create`; an invalid value exits 2 before the network. |
| `asa campaigns bulk-create` | exactly one of `--file` (JSON structure, `-` for stdin) / `--from-file` (Apple Ads template, `.xlsx` or keywords `.csv`); `--org-id` required with `--from-file`; optional `--preview`, `--no-wait`, `--poll-interval` (default `5`), `--timeout` (default `900`), `--origin keyword_suggester` | Creates a whole structure — campaigns → ad groups → keywords/negative keywords/ads — as one queued operation. A campaign in the `--file` structure may carry `campaign_type` (`campaigns[].payload.campaign_type` to create it, `campaigns[].update_payload.campaign_type` for an existing anchor campaign; same values as `--campaign-type`); the Apple template (`--from-file`) has no such column and cannot carry it. `--org-id` is the exception to this file's UUID rule: it takes the **numeric** `org_id` from `asa orgs list` (Apple's `campaign_group_id`), not the `internal_id` UUID that `campaigns create --org` takes. `--from-file` converts the template server-side first (its own budget — see [Request budgets](#request-budgets)); with `--preview` the command prints the converted request and creates nothing. By default it polls until the operation finishes (`success`/`partial`/`failed`, per-object failures listed); `--no-wait` prints the `operation_id` and returns — follow up with `bulk-status`. `--origin keyword_suggester` — only if every keyword in this call was taken as is from `asa keywords recommend`. If unsure, omit it. |
| `asa campaigns bulk-status <operation-id>` | positional operation id, printed by `bulk-create` | Progress of one bulk operation: status, applied/failed counts, and the per-object log with each failure's reason. |
| `asa campaigns bulk-list` | optional `--status` (`pending`/`running`/`success`/`partial`/`failed`, repeatable), `--app` (UUID), `--created-from`/`--created-to` (YYYY-MM-DD) | This company's bulk operations, newest first — one row per operation with its verdict and timestamps, no per-object detail. Use it to find an `operation_id` you lost or to check what ran recently, then drill in with `bulk-status`. Cheap catalog read. |

### Budget and serving

- Budget always means `--daily-budget`. Apple does not support lifetime budgets; if the user gives a total for a
  period, divide it by the number of days and confirm the daily amount before writing.
- A campaign serves only when the campaign, its ad groups and its keywords are all enabled (`ENABLED`; keywords
  `ACTIVE`). Create them `PAUSED` only if the user asks; after setup, list anything still paused and offer to enable
  it (`asa campaigns update <id> --status ENABLED`, `asa ad-groups update <id> --status ENABLED`,
  `asa keywords update <id> --status ACTIVE`).

### Max Conversions campaigns

A campaign with `--bidding-strategy MAX_CONVERSIONS` is created fine but stays `NOT_RUNNING` with
`serving_state_reasons: ["AUTOMATED_KEYWORDS_REQUIRED_AD_GROUP_MISSING"]` until it has an **automated ad group**.
Always create the pair:

```sh
adapty asa campaigns create --org ORG_UUID --name "Max Conv" --adam-id 123456 --country US --daily-budget 50 --bidding-strategy MAX_CONVERSIONS
adapty asa ad-groups create --campaign CAMPAIGN_UUID --name "Automated Max Conv" --automated
```

`--automated` sends `automated_keywords_required: true` and `automated_keywords_opt_in: true`, omits `start_time`
(Apple schedules the automated group itself — combining it with `--start-time` exits 2), must stay `ENABLED`
(`--status PAUSED` exits 2; pause the campaign instead) and makes `--default-bid` optional (Apple reports the bid as
`0` when omitted). A plain ad group, even with `--automated-keywords`, does not satisfy the requirement. On the
campaign, `--target-cpa` must be lower than `--daily-budget`.

### Line of credit (LOC) organizations

`asa orgs list` shows each organization's `payment_model`. When it is `LOC`, Apple requires Invoicing Options on
every campaign — without them the campaign is created but sits `NOT_RUNNING` with
`serving_state_reasons: ["MISSING_BO_OR_INVOICING_FIELDS"]`. Pass all five flags together (a partial set exits 2
before the network):

```sh
adapty asa campaigns create --org ORG_UUID --name "LOC push" --adam-id 123456 --country US --daily-budget 50 \
  --invoice-advertiser "Acme Inc" --invoice-order-number PO-42 --invoice-contact-name "Jane Doe" \
  --invoice-contact-email jane@acme.com --invoice-billing-email billing@acme.com
```

For a campaign that already exists, the same five flags on `asa campaigns update <id>` set (or replace) its
Invoicing Options. They map to `loc_invoice_details` in the request: advertiser → `client_name`, order number →
`order_number`, contact name → `buyer_name`, contact email → `buyer_email`, billing email → `billing_contact_email`.

## Ad groups

| Command | Flags | Notes |
|---|---|---|
| `asa ad-groups list` | scope filters only | Metadata only. Rows carry `campaign_external_id` (Apple's id) for joins with Apple or dashboard data. |
| `asa ad-groups get <id>` | positional UUID | Metadata only. |
| `asa ad-groups create` | `--campaign`, `--name`, `--default-bid` (optional with `--automated`); optional `--automated` | Apple also requires a pricing model and a start time; the CLI defaults `--pricing-model` to `CPC` (the only other option is `CPM`) and `--start-time` to today if you don't pass them. `--automated` creates the automated ad group a Max Conversions campaign needs: it implies automated keywords, sends no `start_time` (exits 2 if `--start-time` is also given), must be `ENABLED` (exits 2 on `--status PAUSED`) and does not require `--default-bid` — see [Max Conversions](#max-conversions-campaigns). |
| `asa ad-groups update <id>` | at least one field | The campaign is resolved server-side and is never passed on update. |

## Ads

| Command | Flags | Notes |
|---|---|---|
| `asa ads list` | scope filters only | Ads hang off ad groups, not apps directly — there is no `--app`; filter by `--ad-group` or `--campaign` instead. Metadata only. |
| `asa ads get <id>` | positional UUID | `serving_state_reasons` in the response explains a non-running ad. |
| `asa ads create` | `--ad-group`, `--creative-id`, `--name` | The creative id comes from `asa creatives list`. |
| `asa ads update <id>` | `--name` and/or `--status` | The creative and the parent ad group are fixed at creation and cannot be changed. |

## Keywords

| Command | Flags | Notes |
|---|---|---|
| `asa keywords list` | scope filters only; optional `--live-only` | Metadata only. Filter by `--ad-group` — unfiltered, this is the widest read in the surface. `--live-only` keeps ACTIVE keywords in an ENABLED ad group and ENABLED campaign with nothing deleted. Rows carry `effective_status`, `countries`, the parent statuses and external ids. |
| `asa keywords duplicates` | `--app` (required); optional `--country` (repeatable ISO code, scan only these countries), `--ignore-match-type` (group by country and text only) | The same keyword text, country and match level repeated across ad groups or campaigns of one app. Each group lists its `instances` (campaign, ad group, bid, `cpp_ab_test_id`); groups whose instances all belong to one CPP A/B test are already dropped, but a returned group can be mixed (some instances with a non-null `cpp_ab_test_id`, some without). Instances sharing one `cpp_ab_test_id` are variants of that test — never pause or delete them as duplicates; only instances outside the test (or in different tests) are candidates. Keyword text is compared exactly as stored, so `Brand` and `brand` are not grouped: check case variants yourself when it matters. At most 500 groups; `truncated: true` (and a warning in table mode) when capped. |
| `asa keywords recommend` | `--adam-id` (Apple App Store ID from `asa apps list`), `--country` (one ISO code per call); optional `--type` (`brand` / `generic` / `competitor`), `--page`, `--page-size` (default 100, max 1000) | Keyword suggestions for one of your apps in one country — the rows the dashboard's Keyword Suggester shows, one per term, sorted by `relevance` (the decision model's score, 0–100; `null` until scored, those rows last). `category` is `my_brand`, `competitor_brand`, `other_brand` or `generic`. Without `--type` you get every row; `brand` keeps `my_brand`, `generic` keeps `generic`; `competitor` reads the brand terms of the app's competitors (selected in the dashboard, or picked automatically) and lists those competitors with their build state. Terms your campaigns already target in the country are hidden (`summary.hidden_existing` counts them). Read `preparation.status` before the list: the call starts the app's preparation itself, `in_progress` / `not_started` means the rows are incomplete — read again in 30–60 seconds; `failed` is retried by a later call, not sooner than 15 minutes. `summary` and the page footer cover every row, not just the page; `summary` does not apply `--type` (it counts every category, while the page footer counts only the rows `--type` keeps). Terms come without bids or match types — choose those per the playbook and load them with `asa keywords add`. |
| `asa keywords add` | `--ad-group` plus `--text` (repeatable) and/or `--from-file`; optional `--bid`, `--match-type` (`BROAD`/`EXACT`, default `BROAD`), `--status` (`ACTIVE`/`PAUSED`, default `ACTIVE`), `--origin keyword_suggester` | Batch call, capped at 100 keywords per call — the skill's own practice caps a single call lower, at 15 (see `SKILL.md`'s `## Never`). `--from-file` reads one keyword per line, trims each line, drops blank lines, and combines the result with any `--text` values. Default match type is `BROAD`, which widens spend beyond exact matches; pass `--match-type EXACT` to narrow it. `--origin keyword_suggester` — only if every keyword in this call was taken as is from `asa keywords recommend`. If unsure, omit it. |
| `asa keywords update <id> [<id>...]` | one or more positional ids | The same change (e.g. `--bid`, `--status`) is applied to every id in the list. `--text` is only valid when a single id is given — you cannot bulk-rename keyword text. |

## Negative keywords

| Command | Flags | Notes |
|---|---|---|
| `asa negative-keywords list` | scope filters only | Metadata only. `ad_group_id` is empty (`null`) on campaign-level rows; `--campaign-level-only` keeps only those rows. |
| `asa negative-keywords add` | exactly one of `--ad-group` / `--campaign`, plus `--text` (repeatable); optional `--match-type` (`BROAD`/`EXACT`, default `EXACT`), `--status` (`ACTIVE`/`PAUSED`, default `ACTIVE`) | `--all-ad-groups` applies the negative keyword to every ad group in the campaign and requires `--campaign`. Same 100-item batch cap as `keywords add`, and the same 15-per-call practice (see `SKILL.md`'s `## Never`). Default match type here is `EXACT` — the opposite of `keywords add`'s `BROAD` default. |

## Low volume search terms

| Command | Flags | Notes |
|---|---|---|
| `asa search-terms low-volume` | `--adam-id` (Apple App Store ID from `asa apps list`); optional `--date-from` / `--date-to` (UTC, default the last 28 days including today), `--country` (repeatable ISO code), `--targeting-status` (`new` / `keyword` / `negative`, repeatable), `--search`, `--min-impressions`, `--order-by` (default `impressions`), `--order` (default `desc`), `--page`, `--page-size` (default 100, max 1000) | The terms Apple hides in the regular search terms report, read live from Apple for one app. One row per term, country and campaign group, already summed over Apple's Sunday-to-Saturday weeks (UTC) inside the period: `weeks`, `impressions`, `taps`, `tap_installs`, `local_spend` with `currency` (the ad account's currency), the rates `ttr`, `avg_cpt`, `tap_install_rate`, `tap_install_cpi` (`null` when the denominator is 0) and `low_volume_impressions_pct`. Numbers with decimals arrive as strings. `targeting_status` is `keyword` when a live keyword of the app in that country has the same text (any match type), `negative` when negatives block the term in every live ad group of the app there, `new` otherwise; `matched_campaign_ids` lists the campaigns behind a `keyword` or `negative` mark, as the ids the other commands take. A period over 28 days, one that ends before it starts or one that starts more than 65 weeks ago is refused with 422. Rows with `null` in the `--order-by` field go last in either direction. |

A row belongs to the app, not to an ad group: to act on a `new` term, choose the campaign or ad group
yourself, then use `asa keywords add` or `asa negative-keywords add`. The marks are recomputed on every
call, so a term you have just added shows its new mark on the next read; Apple's rows themselves are
cached for 6 hours. The first read of an app goes to Apple and takes a few seconds. An Apple failure
comes back as an error, never as an empty list; a very large app can answer 502 when Apple's pages
shift between requests, and a repeat of the same call helps. The command draws on the same per-company
budget as `search-terms list`.

## Product pages

| Command | Flags | Notes |
|---|---|---|
| `asa product-pages list` | see Scope filters | Read-only, metadata only. |
| `asa product-pages sync [--adam-id]` | `--adam-id` optional | Queued rather than awaited; the response's `replayed` field is what tells the two outcomes apart. `replayed: false` means this call just queued a sync (the CLI prints "Sync queued."). `replayed: true` means one was already running and this call queued nothing new (the CLI prints "Already running; nothing new was queued."). The response also carries `state`, `sync_id`, and `accepted_at`. |

## Creatives

| Command | Flags | Notes |
|---|---|---|
| `asa creatives list` | see Scope filters | Yields the Apple `creative_id` that `ads create` needs. |

## Segments from Apple Search Ads entities

Adapty segments (audiences for placements) built from ASA entities, the way the Ads Manager
"create segment" button does it: one attribution filter over the Apple ids of the chosen entities.
These commands write through the Developer API, so they are the one place in this topic that takes
`--app` — the Adapty app the segment belongs to, from `adapty apps list`, not an ASA scope filter.
Any other filter shape (country, install date, custom attributes) goes through `adapty segments create`.

| Command | Flags | Notes |
|---|---|---|
| `asa segments create` | `--app`, plus one kind of entity: `--campaign` (repeatable) / `--ad-group` (repeatable) / `--keyword` (repeatable, with exactly one `--ad-group` as the lookup scope); optional `--title`, `--description`, `--yes` | Reads the entities from the `asa` service, then creates the segment with `campaign IN [...]`, `ad_group IN [...]` or `creative IN [...]` (a keyword is a `creative` for the portal) over their Apple ids. The default title is the dashboard's own — `[ASA] Campaign: <name>`, `[ASA] Ad group: <name>`, `[ASA] Keyword: <text>`, or `[ASA] <N> campaigns: <three names> +<rest>...` — keep it unless the user asks for another: the dashboard recognises its segments by the `[ASA]` prefix. Two kinds of entity in one call exit 2 before the network. The answer is the full segment (`id`, `filters`, `profile_count`, `refresh_in_progress`); `profile_count` starts at 0 and is recomputed by the server later. |
| `asa segments update <id>` | `--app`, plus the same entity flags as `create`; optional `--title`, `--description`, `--yes` | Replaces the segment's filter with the chosen entities. Title and description are read back and kept unless `--title` / `--description` are passed, because the server takes the whole segment. The id is the segment UUID from `asa segments list` or `adapty segments list`. |
| `asa segments list` | `--app`; optional `--campaign` or `--ad-group` (one UUID) | The `[ASA]`-titled segments of the app. With `--campaign` or `--ad-group` only the segments whose filter carries that entity's Apple id are kept — run it before `create` to avoid a duplicate segment for the same campaign. Reads one page of 100 segments. |

Recipe — a segment per campaign:

```sh
adapty asa campaigns list --page-size 1000                    # the campaign UUIDs
adapty asa segments list --app APP_UUID --campaign CAMPAIGN_UUID   # empty → no segment yet
adapty asa segments create --app APP_UUID --campaign CAMPAIGN_UUID --yes
```

## Change history

| Command | Flags | Notes |
|---|---|---|
| `asa change-history list` | required `--campaign-group` (UUID from `asa orgs list`; one organization per call, loop over `asa orgs list` for several), optional `--date-from` / `--date-to` (YYYY-MM-DD, default: the last 7 days; at most 14 days per call; Apple keeps 6 months), `--entity-type` / `--event-type` / `--user-type` (repeatable enums), `--campaign` / `--ad-group` / `--entity-id` / `--user` / `--txn` (repeatable Apple ids), `--fields` | Apple's change history read live from the Apple Ads Platform API (nothing is stored) for that one organization, newest first. Default entity types are the campaign domain (Campaign, AdGroup, Keyword, NegativeKeyword, Ad, Creative, LocationGroup); `Org` and `AdAccount` cannot be mixed with them. The id filters take Apple's numeric ids as printed in the rows, not the UUIDs the other lists print. Each row is one transaction with `detail_id`s; `--fields` expands the page into flat rows (field, old values, new values); the page size is 10 unless `--page-size` says otherwise, `--page-size` above 10 is refused, and a page may expand into at most 20 lookups (otherwise narrow the filters or drop `--fields`). `page * page-size` must stay within 1000. `modified_by` is an Apple user id, not an email. |
| `asa change-history get <detail-id>` | positional `detail_id` from `asa change-history list`; required `--campaign-group` | Field-level before/after of one entity in one transaction (`changes`: `field`, `old_values`, `new_values`) plus `entity_metadata`. Pass `--campaign-group` from the list row's `campaign_group_id`; a `detail_id` Apple has no record for is a 404. |

## Automations

| Command | Flags | Notes |
|---|---|---|
| `asa automations list` | pagination only, no scope filters | `status` in the response is `1` for active, `0` for stopped. |
| `asa automations get <id>` | positional UUID | Same `status` convention as `list`. |
| `asa automations create` | `--file rule.json` (or `--file -` for stdin); for an `add-as-keyword-to` action also `--target-ad-group`, `--match-type`, `--cpt-bid-type`, `--cpt-bid`, `--negate` / `--no-negate`, `--skip-enable-duplicates`, `--pause-original` | `--run-now` queues the rule's first run immediately after creation. The file must carry exactly one action and exactly one condition — see [Rule files](#rule-files). |
| `asa automations update <id>` | one or more of `--stop`, `--start`, `--name`, `--file`, or any action flag from `create` | If you pass `--file`, that file must not carry `internal_id` — the CLI treats a JSON body with `internal_id` in it as an error, since that field is server-assigned. An action flag makes this a read-modify-write: two calls, and the whole `actions` list is replaced — see [Rule files](#rule-files). |
| `asa automations run <id>` | `--dry-run` optional | Queued; the command prints a run id. `--dry-run` evaluates the rule and logs what it would do without touching Apple. |
| `asa automations runs <id>` | positional UUID | Past runs for this automation, dry runs included. |

### Rule files

A rule file is the whole rule. `name`, `status` (`1` active, `0` stopped), `operate_with`
(what the rule iterates over: `search-term`, `targeting-keyword`, `campaign`, `ad-group`),
`apply_to` (where it looks), exactly one `conditions` entry, exactly one `actions` entry
and a `run_frequency`. Anything else is rejected.

| Field | Shape |
|---|---|
| `apply_to[]` | `{"internal_id": UUID, "type": "campaign-group" \| "app" \| "campaign" \| "ad-group" \| "targeting-keywords"}` |
| `conditions[0]` | a leaf `{"operator": "gte", "args": 10, "operand": {...}}`, or `{"operator": "and" \| "or", "args": [leaf, leaf]}` to combine |
| `operator` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte` on a leaf; `and`, `or` to nest |
| `operand` | `{"field": metric, "field_type": "base_field", "date_range_type": ..., "date_range_size": 0, "date_range_offset": 0, "by_days": null}` — `field` is a metric name from the same vocabulary `asa metrics --metric` takes, `by_days` only for a cohort metric |
| `date_range_type` | `today`, `yesterday`, `last_1_d`, `last_3_d`, `last_7_d`, `last_14_d`, `last_28_d`, `last_30_d`, `last_60_d`, `last_90_d`, `custom` |
| `run_frequency` | `{"type": "daily", "hour": 8}`, `{"type": "hour", "value": 24, "start_time": 8}`, `{"type": "weekly", "weekdays": ["monday"], "hour": 8}`, `{"type": "monthly", "days": [1], "hour": 8}`, `{"type": "once", "date_time": "2026-10-01T09:00:00Z"}`; hours are UTC |

**Never copy an action's `params` from another rule.** `params` is a union the API resolves
by shape, with no discriminator: a key that belongs to a different action makes it pick that
action's variant and silently drop everything else, and the call still answers `200`. An
`add-as-keyword-to` action given the `add-as-negative-keyword` shape (`{"target_type": ...,
"ids": [...]}`) becomes "Add as keyword to 0 ad groups" — the ad group is right there in
`ids` and the rule does nothing. `targets` on this action holds `internal_ids`, never `ids`.

Which `params` keys `add-as-keyword-to` takes depends on `operate_with`:

| `operate_with` | `params` |
|---|---|
| `search-term` | `targets`, `cpt_bid`, `match_type`, `negate`, `skip_enable_duplicate_keywords` |
| `targeting-keyword` | `targets`, `cpt_bid`, `match_type`, `pause_in_original_ad_group` |

So don't write that block by hand — pass the action flags and let the CLI build it. They
fill in or override `actions[0].params`, and the CLI exits `2` on the mistakes the API
would have accepted: a flag that does not belong to the rule's `operate_with`, an action
that is not `add-as-keyword-to`, or a rule left with no target ad groups.

```sh
adapty asa automations create --file rule.json --target-ad-group AD_GROUP_UUID \
  --match-type EXACT --cpt-bid-type search_term_current_cpt --negate ad-group
adapty asa automations run AUTOMATION_UUID --dry-run
```

| Flag | Lands in | Values |
|---|---|---|
| `--target-ad-group` | `targets.internal_ids` | repeatable UUID; a rule with none does nothing |
| `--match-type` | `match_type` | `BROAD`, `EXACT` |
| `--cpt-bid-type` | `cpt_bid.type` | `ad_group_default_bid`, `set_to`, `search_term_current_cpt`, `keyword_current_bid` |
| `--cpt-bid` | `cpt_bid.value` | the bid itself with `set_to` (required); a percent markup on the entity's own bid with `search_term_current_cpt` / `keyword_current_bid`; rejected with `ad_group_default_bid` |
| `--negate` / `--no-negate` | `negate` | `ad-group`, `campaign`, or off — `search-term` rules only |
| `--skip-enable-duplicates` | `skip_enable_duplicate_keywords` | `search-term` rules only |
| `--pause-original` | `pause_in_original_ad_group` | `targeting-keyword` rules only |

`--cpt-bid-type` and `--match-type` have no default in the CLI or in the API — a bid and a
reach setting are the user's decision. When `params` are built from scratch the CLI asks for
them instead of guessing, so get them from the user rather than picking one.

On `update`, an action flag reads the rule, rebuilds `actions[0].params` and writes the whole
`actions` list back, because the API replaces `actions` wholesale rather than merging it.
That is also how a rule with the wrong `params` shape is repaired: the params are rebuilt
from scratch, only the keys that fit the expected shape are kept, and whatever is missing has
to come from a flag. A dashboard edit made between the read and the write is overwritten.

## Keyword autopilot

**Beta.** Both autopilots, keyword and budget, are in beta, and the CLI prints a short notice about it on stderr
once a day after an ordinary `asa` command (silence it with `ADAPTY_NO_AUTOPILOT_NOTICE=1`). When the notice
appears, or the user asks about the autopilot, tell them it is a beta they can try, that both start in Preview
(`dry_run`) for every app and they switch apps to Live themselves, one app or all at once, and that they connect the budget autopilot themselves with
`asa budget-autopilot enroll`. The notice links the setup guide, https://adapty.io/docs/ads-autopilot-skill, and
says the agent needs the latest Adapty skills and playbooks: when you have no autopilot playbook among your skills,
ask the user to install or update the plugin as the guide shows, and to restart the agent, before you set the
autopilot up.

Adapty's keyword autopilot manages the bid of the keywords you enroll and can pause them. These commands read its
state, enroll one keyword, connect a whole ad group or campaign in one background operation, and take off one keyword at a time.

| Command | Flags | Notes |
|---|---|---|
| `asa keyword-autopilot list` | optional `--status` (repeatable), `--paused-code` (repeatable), `--enabled` / `--no-enabled`, `--page` (default `1`), `--page-size` (default `50`, max `200`) | Enrolled keywords, most recently updated first, with `status`, `tier`, `paused_code`, the Apple bid as last synced and the last decision. `target_cpp` and `cap` are the ones in effect at the last check; `final_target_cpp` is the target the keyword moves toward, by at most 15% per check, and `target_source` says where it comes from: `client` (the client's own target for the app and country) or `enrollment` (the target the keyword was enrolled with). Each row carries the app's `mode` (`live` / `dry_run` / `off`). Each row's `internal_id` is the **autopilot keyword id** the other commands take. `--enabled` keeps the keywords the autopilot manages, `--no-enabled` the ones it does not manage: unenrolled, awaiting activation, or paused by you in Apple Ads; omit both for all. |
| `asa keyword-autopilot get <keyword-id>` | positional autopilot keyword id | One keyword's card: enrollment, current epoch (the span since the last bid change, with its spend and funnel counts) and its recent decisions; the card carries the app's `mode`. |
| `asa keyword-autopilot enroll` | `--targeting-keyword`, `--target-cpp`; optional `--cap`, `--country`, `--aggressiveness`, `--cr2-prior` with `--cr3-country` (both or neither, both need `--cap`) | Enrolls one Apple Ads keyword; the answer carries `economics_source`. `--targeting-keyword` is the **targeting keyword id** (`internal_id`) from `asa keywords list`, not an autopilot keyword id. |
| `asa keyword-autopilot eligibility` | `--targeting-keyword` (repeatable, 1 to 200); optional `--target-cpp`, `--country`, both applied to every keyword | Checks which keywords can be enrolled. Reads only and enrolls nothing, so there is no confirmation prompt. One line per keyword: `eligible` with its `economics_source` (`country` or `app_average`), or `not eligible` with a `reason`, and `default_cap` when it is returned. |
| `asa keyword-autopilot bulk-enroll` | exactly one of `--ad-group`, `--campaign` (UUID) and `--keywords-file` (JSON list), `--target-cpp`; optional `--country`, `--aggressiveness`, `--no-wait`, `--poll-interval` (default `5`), `--timeout` (default `900`), `--cr2-prior` with `--cr3-country` (both or neither, only with `--keywords-file`) | Connects every eligible keyword of the ad group or campaign as one background operation, then waits and prints the summary. There is no `--cap` flag: a keyword in `--keywords-file` carries its own `cap`; one without it gets the computed cap only when it stands on its own country data, otherwise it is skipped as `cap_required`. See "Enrolling an ad group, a campaign or a list of keywords". |
| `asa keyword-autopilot bulk-status <operation-id>` | positional operation id | Reads one enrollment operation: status, `considered`, `enrolled`, `ranked_without_spend`, `company_limit`, `connected_total` and one line per skip reason. `--json` is the server answer unchanged. |
| `asa keyword-autopilot unenroll <keyword-id>` | positional autopilot keyword id | Takes the keyword off the autopilot. |
| `asa keyword-autopilot status` | none | Whether the keyword autopilot is on and the mode of each app: `enabled`, `apps` (`adam_id`, `mode` `dry_run` / `live` / `off`, `updated_at`, `updated_by`; `mode` is the effective one: an app in Off reads `off`, and otherwise, while the autopilot is off or Live is closed, every app reads `dry_run` even if its stored choice is Live), `dry_run` and `mode` of the company (`live` when any app is Live), `effective_enabled`, `live_available`, `settings_updated_at`, `settings_updated_by`. |
| `asa keyword-autopilot update` | `--enable` or `--disable`; or `--mode` (`dry_run` / `live` / `off`) with `--adam-id` (one app) or `--all-apps` | Turns the keyword autopilot on or off, or sets the mode of one app or of every app. See below. |
| `asa keyword-autopilot decisions` | optional `--date-from`, `--date-to`, `--keyword`, `--severity` (`action` / `alert`, repeatable), `--limit` (default `100`, max `500`), `--offset` (max `10000`) | The decisions the autopilot made (bid changes, pauses, alerts), newest first. Each carries `text.title`, `text.saw`, `text.why` and `text.decision`, plus `bid_from` / `bid_to` or `status_from` / `status_to` where they apply. `--keyword` takes an autopilot keyword id. |
| `asa keyword-autopilot report` | optional `--date-from`, `--date-to` (`YYYY-MM-DD`) | Per keyword for a date window: the Apple text, status, tier and the outcome numbers. The table view is a summary; `--json` carries the whole report with the daily rows. Heavy, see below and [Request budgets](#request-budgets). |

**Two ids.** `asa keyword-autopilot list` prints the autopilot keyword id (`internal_id`); `get`, `unenroll` and
`decisions --keyword` take it. `asa keywords list` prints the targeting keyword id (`internal_id`, the Apple Ads
keyword itself); only `enroll --targeting-keyword` takes it. Never pass one where the other is expected.

**Checking before you enroll.** `asa keyword-autopilot eligibility` checks up to 200 keywords of at most 5 apps per call.
`--targeting-keyword` is repeated once per keyword. `--target-cpp` and `--country` apply to every keyword. `--target-cpp`, `default_cap` and `suggested_start_bid` are in the currency of the Apple Ads account, as for `enroll`. `default_cap`
comes back only when a target is passed and the keyword is eligible. An eligible keyword carries `economics_source`: `country` (the country's own Adapty data; `default_cap` is what enrollment stores when no `--cap` is given) or `app_average` (the country has too little data, so the app's average over all countries, reduced by a safety factor, is used; `default_cap` is then the recommended value to pass as `--cap`, or use your own number). A keyword on `app_average` needs `--cap` at enrollment: without it the server answers 422 `enrollment_cap_required_error`. Never invent a cap or a conversion: show the recommended value and take the user's number. `suggested_start_bid` is `default_cap` times the company's start bid ratio (default `0.55`), rounded to 0.01; it is only a hint: enrolling does not write it and
nothing goes to Apple Ads. For a keyword that is not in Apple Ads yet, create it with the ad group's bid, run the check, then set the suggested bid with a normal keyword update. `eligible: true` is not a guarantee: enrollment
also checks write access to the campaign's organization.

Reasons a keyword is not eligible: `not_found`, `autopilot_disabled`, `country_required` (the campaign has no country and none was passed), `app_not_linked`, `economics_unavailable` (neither the country nor the app's average has enough data), `already_enrolled`, and four that
are about the campaign or the company: `maximize_conversions` (the campaign bids with Maximize Conversions; the autopilot needs manual keyword bids), `not_search_results` (the campaign is not shown in App Store search results),
`multi_country` (the campaign targets several countries; passing `--country` does not help) and `company_limit_reached`. With `company_limit_reached` the line also prints the company limit and how many keywords are connected
(`company_limit`, `company_connected`). A keyword that is already connected reads `already_enrolled`, also at the limit.

**Company limit.** A company can have 50000 keywords under the autopilot by default; the limit can be raised for a company on the Adapty side, and there is no CLI command for that. Unenrolled keywords do not count, but enrolling one
again takes a place. The keyword report uses the same limit.

**Enrolling.** `--target-cpp` is the target cost per paying user, a number in the currency of your Apple Ads account, which is
the currency of the keyword's bid (`currency` in the answer); nothing is converted. It is the autopilot's `target_cpp`
field, not a custom product page. `--cap` is the bid cap in the same currency, used as given instead of the cap the
autopilot computes. It limits the autopilot's raises only while the keyword ramps and is tested: a `working` or
`provisional` keyword may be bid above it, up to several times the cap, and a bid that is already above the cap at
enrollment is not cut. `--aggressiveness` (positive, server default `1.0`) is a multiplier of the computed bid cap and
has no effect when `--cap` is given. `--country` is two letters and is required when the keyword's campaign targets
more than one country. `--cr2-prior` and `--cr3-country` state the starting conversions yourself (install to trial, trial to paid; each above 0 and up to 1, e.g. `0.35`): both or neither, and both need `--cap`, else the CLI refuses before any request (exit 2). The keyword then stands on the pair (`economics_source: client`), even where the country has its own data, and the Adapty economics are not read; this also works for a keyword that `eligibility` refuses as `economics_unavailable`. `enroll` takes one keyword per call; for a whole ad group or campaign use `bulk-enroll` (below). A keyword
that is not `ACTIVE` in an `ENABLED` campaign is still enrolled, but waits (`enabled: false`,
`disabled_reason: awaiting_activation`) until it is `ACTIVE` in Apple Ads in an `ENABLED` campaign, and a later daily
run then starts managing it; the autopilot does not activate anything in Apple Ads. Enrolling itself makes no Apple Ads
call and sets no bid; the autopilot acts at its next scheduled run (four times a day, plus one daily run) and counts
only from the enrollment moment on. The server refuses an unknown keyword (404), one that is already enrolled (409), a missing `--country` for a
multi-country campaign, an app without Adapty data and a country and an app average without enough funnel data (422), and a keyword that does not stand on its own country data when no `--cap` is given (`enrollment_cap_required_error`; run `eligibility` with `--target-cpp`, take its `default_cap` or your own number, pass it as `--cap`). It also refuses with 422 a campaign on Maximize Conversions
(`enrollment_bid_strategy_error`), one not shown in App Store search results (`enrollment_not_search_results_error`), one that targets several countries (`enrollment_multi_country_error`) and a company that is at its keyword limit
(`enrollment_company_limit_error`). The message says the numbers; the CLI prints it as is.

**Enrolling an ad group, a campaign or a list of keywords.** `asa keyword-autopilot bulk-enroll --ad-group UUID --target-cpp N` (or `--campaign UUID`; exactly one, checked before any request) connects every eligible keyword of that ad group or
campaign to the autopilot, which then changes their bids and can pause them. `--target-cpp`, `--country` and `--aggressiveness` apply to every keyword and mean what they do for `enroll`; there is no `--cap`. The command asks first
and says that places are limited by the company limit and go to the keywords with the highest 28-day spend, and that the operation has no cancel; under `--json` or a pipe it needs `--yes`. Keywords paused in Apple Ads and the ones
the check refuses are skipped, each counted under its reason. The server answers 202 with status `queued` and the CLI reads the operation every `--poll-interval` seconds until `succeeded` or `failed`, then prints the
summary. `--no-wait` prints the operation id and stops. After `--timeout` seconds the command prints the operation id and how to read it later, and exits 0; the operation keeps running. A repeat with the same `--idempotency-key`
and the same body replays the first answer and does not start a second operation; another key starts another operation. A `failed` operation exits 1. An operation that has not finished 90 minutes after it was created reads as
`failed`, so `failed` can also mean a stuck one: read it again with `bulk-status`. Unknown ad group or campaign: 404 `enrollment_scope_not_found_error`; no write access to its organization: 403.
`bulk-status` prints `considered` (always `enrolled` plus the skipped ones), `enrolled`, `ranked_without_spend` (keywords with no spend data, ranked as zero), `company_limit`, `connected_total` and the `skipped` reasons:
`paused_in_apple`, `already_enrolled`, `company_limit_reached`, `maximize_conversions`, `not_search_results`, `multi_country`, `country_required`, `app_not_linked`, `economics_unavailable`, `cap_required`, `autopilot_disabled`, `not_found`.
Operations of one company may run at the same time; the limit holds across them. Taking a keyword off is `unenroll`, one keyword per call.

**A list of keywords.** `--keywords-file FILE` (or `-` for stdin) replaces `--ad-group` and `--campaign`: a JSON array of 1 to 200 items `{"targeting_keyword_internal_id": UUID, "cap": amount, "target_cpp": amount}`, no keyword twice; `cap` (at least 0.01) and `target_cpp` are optional per keyword. `--target-cpp` stays required and is the target of every keyword that has none of its own; `--country` and `--aggressiveness` apply to the whole list. A `cap` is used as given (rounded to cents); a keyword without one gets the computed cap only when it stands on its own country data, and one that stands on the app average or on the stated pair is skipped as `cap_required`. `--cr2-prior` (share of installs that start a trial) and `--cr3-country` (share of trials that become paid), each above 0 and up to 1, go together and only with `--keywords-file`: every keyword of the list then stands on these two numbers, so each needs its own `cap`. An ad group or campaign carries no caps, so its keywords in countries without own data are always skipped as `cap_required`. The CLI checks only that the file is a non-empty JSON array; the server answers 422 for the rest. An unknown, deleted or foreign keyword id is not refused: it is counted under `not_found` in the summary. `bulk-status` prints `Scope: keywords` for such an operation (the JSON `scope_id` is `null`). Example: `adapty asa keyword-autopilot bulk-enroll --keywords-file keywords.json --target-cpp 12.50` with `[{"targeting_keyword_internal_id": "UUID", "cap": "4.50"}]`. The 403 `org_write_forbidden` / 404 `org_not_accessible` refusals come for a listed keyword whose campaign organization you may not write to.

**What the autopilot writes to Apple Ads.** Only the keyword bid and the keyword status, and the status only as
`PAUSED`. It never resumes a keyword, and never adds or removes keywords, changes match types, negative keywords,
budgets or ad group bids. A bid or pause done by hand in Apple Ads is noticed at the next daily run: a new bid is
adopted and the autopilot continues from it; a keyword you paused leaves the autopilot (`enabled: false`,
`disabled_reason: external_pause`) and stays out after you resume it. The autopilot skips ad groups under a custom
product page A/B test. The mode is per app: read it in `apps` of `asa keyword-autopilot status`, switch it with
`asa keyword-autopilot update --mode`. Every app starts in dry run, also an app connected later, and the client switches it to Live. An app writes to Apple Ads only when Live is open for the company, the autopilot is on and the app itself is Live. When it is live, bid
changes can start at the next run after enrolling. Decisions of a dry run end with "(dry run: not sent to Apple)".

**Dry run and Live.** In dry run nothing is sent to Apple Ads. A pause decided in dry run is only logged: the keyword
does not become `paused` and stays under review, so the same decision can repeat at the next runs. Stage, tier and the
test window still advance in dry run, and the test window counts from enrollment. After switching to Live the next runs
send their decisions to Apple Ads, and nothing from dry run is replayed. The keyword and the budget autopilot are
separate switches: setting one does not change the other.

**`update` (keyword).** Passing no flag exits 2. The settings are `enabled` for the company and a mode for each app;
`status` lists the apps in `apps` (an app the autopilot drives with no stored mode is in `dry_run`), and the company
`dry_run` / `mode` read Live when any app is Live. A company that never changed its settings has `enabled: true`.
`--enable` / `--disable` turn the whole autopilot on or off and keep the mode of each app. `--mode` sets the mode of one
app with `--adam-id` (the Apple App Store ID from `asa apps list`) or of every app the autopilot drives with
`--all-apps`; `--mode` without one of them, or together with `--enable` / `--disable`, exits 2. An app of another
company is a 404 from the server. `--all-apps` covers the apps the autopilot drives and the apps that already have a mode; an app set up later starts in dry run. There is no "not connected" state for keywords.

- `--mode live` or `--mode off` for an app (or every app) that already reads that mode, or the autopilot already on or off: "Nothing to change: the keyword autopilot is already set this way." (exit 0), nothing sent. `--mode dry_run` is always sent: while the autopilot is off every app reads `dry_run` in `status`, also one with Live stored;
- `--mode off` puts the app in Off (`enabled: false` in the body, `dry_run` kept as `status` shows it): the autopilot
  leaves the app alone and changes no bids there; targets and settings are kept. `--mode dry_run` or `live` on an app in
  Off sends `enabled: true` and turns it back on; on an app that is not Off the body stays `{dry_run}`, so the server
  keeps its on/off state;
- `--mode live` while `live_available` is `false`: error, exit 1, nothing sent;
- Live: a warning on stderr that Live changes keyword bids and can pause keywords and never resumes one it
  paused; then, like every write, the request is printed and confirmed. On a company that is off the app's mode is
  stored and takes effect once the autopilot is turned on.

**Status** (`status`, the keyword's stage):

| Value | Meaning |
|---|---|
| `ramp` | Raising the bid step by step toward the cap to get first impressions. Every enrolled keyword starts here. |
| `learning` | Test window: gathering taps, installs, trials and payments; a verdict comes at the end. |
| `dormant` | Asleep: no auction at the cap, nothing to measure; wakes when impressions appear. |
| `working` | Passed the test on confirmed payments; the autopilot steers the bid toward the target. |
| `provisional` | Looks right on early signals, not yet confirmed by payments; the regular raises toward the target are held back until payments confirm it, though a keyword with very thin traffic can still be raised toward the cap. |
| `paused` | The autopilot stopped managing the keyword and, when live, paused it in Apple Ads, bid unchanged; check `apple_status` in `list`. `paused_code` says why. A keyword you resume in Apple Ads stays `paused` here and is not managed again. |
| `human_review` | Apple refused a change; the keyword is frozen until a person acts (unenroll, then enroll again). |

`tier` is the evidence level since enrollment, from `t0` (nothing yet) through taps (`t1`) and installs (`t2`) to
confirmed payments (`t3`). `enabled: false` means the autopilot does not manage the keyword; `disabled_reason` is `unenrolled`,
`awaiting_activation` or `external_pause`.

**Pause codes** (`paused_code`, on a `paused` keyword):

| Code | Meaning |
|---|---|
| `no_download` | Spent on taps and got no installs. |
| `spend_guard_no_trials` | Installs, but no trials after enough spend. |
| `trials_dont_convert` | Trials, but no payments after enough spend. |
| `weak_proxies` | Expected cost per paying user stayed far above the target. |
| `no_volume` | Too little traffic to judge over the whole test, or a `provisional` keyword that got no confirmed payment in time. |
| `no_auction` | No auction at the cap, so there was nothing to judge. |
| `degraded` | A working keyword got worse and cutting the bid did not bring it back. |
| `funnel_tap_to_install`, `funnel_install_to_trial`, `funnel_trial_to_paid` | That funnel step is confirmed broken. |

**Unenroll.** It makes no Apple Ads call: the bid and the Apple status stay exactly as they are (a keyword the
autopilot paused stays paused), the decision history stays, and the keyword stays in `list` with `enabled: false`.
Repeating it is harmless. Enrolling the same keyword again is possible only after `unenroll`, with the targeting keyword
id; it starts the test over (`ramp`, `t0`, counters and windows reset, target and cap recomputed from the new call).
Enrolling a keyword that is still enrolled, even a `paused` or `human_review` one, answers 409 — unenroll it first.

**Decisions window.** `--date-from` and `--date-to` take `YYYY-MM-DD` or an ISO 8601 datetime with `Z` or a UTC offset. A
date as `--date-from` is the start of that UTC day; a date as `--date-to` covers that whole day. Defaults: `--date-to`
is now, `--date-from` is 7 days before it. A window that is empty or reversed, or a date that is not a real calendar
date, exits 2. The feed shows only `action` and `alert` decisions; quiet checks ("nothing to do") are not in it.
When `has_more` is true the output ends with "More decisions follow". Feeds are newest first and the default end is
"now" at every call, so page through a feed with a fixed `--date-to`; the hint prints the one to reuse
(`use --date-to <date_to> --offset N for the next page`; when you passed `--date-to` it is just `use --offset N`). A
pinned `--date-to` also fixes the default `--date-from`. Past `--offset` `10000` the hint says to narrow the window
with `--date-from` / `--date-to`.

**Report.** `--date-from` / `--date-to` are inclusive UTC dates, default the 7 days ending today; the window is at most
60 days (longer, `--date-from` after `--date-to`, or a date that is not a real calendar date, exits 2 before the network). The server refuses rather than trims a
report for a company with more keywords under the autopilot than the company limit (50000 by default) or more than 50000 journal entries in the window,
hidden ones included (422). Narrowing the window helps only for the journal-entries limit: the keyword limit counts
the keywords connected now, and the window does not change it. The 50000-entry limit does not grow with the company limit: at 10000 keywords it covers about 1 day, so a company with many more keywords is refused even for one day; ask for the period in one-day parts. The daily rows end at the last complete day, never today.

## Budget autopilot

Adapty's budget autopilot moves daily budget between a company's campaigns toward the ones that bring paying users
cheaply, and its spend guard pauses campaigns that spend without trials or payments. The commands read its state and
switch it.

| Command | Flags | Notes |
|---|---|---|
| `asa budget-autopilot status` | none | State of the company: `enrolled`, `enabled`, `apps` (`adam_id`, `mode` `dry_run` / `live` / `off`, `updated_at`, `updated_by`; `mode` is the effective one: an app in Off reads `off`, and otherwise, while the autopilot is off or Live is closed, every app reads `dry_run` even if its stored choice is Live), `dry_run` and `mode` of the company (`live` when any app is Live), `live_available`, last weekly run, next run and guard check, managed campaigns, open decisions and spend guard alerts of the last 7 days. |
| `asa budget-autopilot enroll` | none | Connects the company to the budget autopilot: on, in dry run. If the company is already connected it says so and sends nothing, whatever its state (off or Live). |
| `asa budget-autopilot update` | `--enable` or `--disable`; or `--mode` (`dry_run` / `live` / `off`) with `--adam-id` (one app) or `--all-apps` | Turns it on or off, or sets the mode of one app or of every app. See below. |
| `asa budget-autopilot fronts` | optional `--campaign-group`, `--adam-id` | The campaigns the autopilot manages or has excluded, with budgets, pending changes and exclusions; each front carries its app's `mode`. Not paginated. |
| `asa budget-autopilot candidates` | optional `--adam-id`, `--country` (two-letter code), `--no-campaigns` (rows only, an empty `campaigns`; a company with hundreds of campaigns answers ~128 KB otherwise) | Per app and country: `target_cpp` (the estimated target cost per paying user, or `null` with `target_cpp_reason`), `client_target_cpp` (the target the client set, or `null`), the observed `cpp`, `spend`, `payers` and the counts of eligible campaigns and keywords, all in the row's `currency` (`null` means USD); then the campaigns, each with its own `currency`, `skip_kind` and a mixed roles hint. Slow, up to 45 seconds; see [Request budgets](#request-budgets). Works before the company is connected and writes nothing. |
| `asa budget-autopilot decisions` | optional `--date-from`, `--date-to`, `--campaign`, `--campaign-group`, `--adam-id`, `--severity`, `--decision-kind`, `--execution-status` (the last three repeatable), `--limit` (default `20`, max `200`), `--offset` (max `10000`) | Budget transfers, skips and spend guard pauses, newest first, for a time window. Each decision carries its own `mode`, the one it was made in. |
| `asa budget-autopilot exclude <campaign-id>` | positional campaign UUID (`internal_id` from `asa campaigns list`) | Stops the autopilot managing that campaign. |
| `asa budget-autopilot include <campaign-id>` | positional campaign UUID | Lifts the exclusion. |
| `asa budget-autopilot set-target` | `--adam-id`, `--country`, `--target-cpp`, `--currency` | Sets the client's own target for one app and country, in the currency of the Apple Ads account. Keyword autopilot bids move toward it from each keyword's next check, budgets from the next weekly review. |
| `asa budget-autopilot reset-target` | `--adam-id`, `--country` | Drops the client's own target: keyword autopilot bids go back to each keyword's enrolled target from its next check, budgets to the estimated target from the next weekly review. |

**Not connected.** A company that is not connected to the budget autopilot gets `enrolled: false` from `status` (and
the line "The company is not connected to the budget autopilot."), with `enabled: false`, `mode: dry_run` and
`live_available: false`. `update` then has nothing to update: it stops with an error (exit 1) and sends nothing.
Connect it with `asa budget-autopilot enroll`: it always connects in dry run (on, nothing written to Apple Ads), asks
for confirmation like every write and prints the status; campaigns are picked at the next weekly run. Go Live later, app by app
(`update --mode live --adam-id <id>`) or for every app (`update --mode live --all-apps`). The keyword autopilot is a separate switch.

**Targets.** `asa budget-autopilot candidates` gives, per app and country, two targets in `target_cpp` and
`client_target_cpp`, both a cost per paying user. `target_cpp` is Adapty's estimate: what a paying user brings in over
180 days, and the budget autopilot uses it when the client has set no target. `client_target_cpp` is the target the
client set with `set-target`; it is `null` when there is none, or when it was set in another currency than the row's.
Both targets and `spend` and `cpp` are in the row's `currency` (the account currency); `null` means USD. `cpp` is the
observed cost per paying user over the 28 mature days that end at `data_complete_through`. `target_cpp` is `null`
when there is no estimate, and `target_cpp_reason` says why. The call is slow, up to 45 seconds, so call it once and do
not poll. A 409 (too many campaigns), a 503 (the economics source did not answer in time) and a 429 show the server's
message. When the user has no target of their own, you may offer `target_cpp` as the target: say what it is, show `cpp`
next to it, and let the user confirm or change it. Never convert amounts between currencies.

`set-target` writes the client's own target for one app and country; the amount is in the account currency and the
currency is sent with it: pass `--currency` as `candidates` shows it on the row; the backend refuses any other
currency. `reset-target` returns the app and country to the estimated target. Both ask for confirmation
like every write. Keyword autopilot bids take the change from each keyword's next check, moving their target in effect by at most 15% per check (a reset sends them back to the target each keyword was enrolled with); budgets take it from the next weekly review. Setting or resetting a target changes no budget by
itself, and a target that moves by 15 % or more from the stored one makes the campaigns of that app and country skip
one review before the new target counts. Both work without the budget autopilot while the company has a keyword
enrolled in the keyword autopilot, and neither connects the budget autopilot. A company that has neither is refused
with a 404 (`budget_autopilot_not_enrolled_error`).

**Campaigns in `candidates`.** `skip_kind` says why a campaign is not eligible. `skipped_unsupported_setup` means the
campaign runs on Maximize Conversions or shows ads outside Search results; the autopilot leaves its budget alone and it
cannot be excluded by hand. A campaign can carry a mixed roles hint (`mixed_roles`, with `mixed_roles_reasons`
`search_match` and `broad_keywords`): its keywords may play different roles, so one target may not fit them. The hint
does not change eligibility.

**Dry run and Live.** `dry_run` (the dashboard calls it Preview, set per app) plans the weekly run and records decisions, but
writes nothing to Apple Ads and locks no campaign; its decisions end with "(dry run: not sent to Apple)" and have
`execution_status: dry_run`. `live` writes to Apple Ads: the weekly run (Monday morning, UTC)
changes campaign daily budgets, and the spend guard (checked every 6 hours) can pause a campaign that spends
without any trial or payment. The exact time of the next run is `next_run_at` in `asa budget-autopilot status`, and
`next_guard_check_at` is the next spend guard check. It never resumes a campaign it paused, never changes bids or
keywords and never creates campaigns. Switching to Live changes no budget at once: the first budget change comes with
the next weekly run, while the spend guard can pause a campaign at its next check, within 6 hours. Turning
it off, or going back to `dry_run`, stops further writes but restores nothing: budgets stay where they are and campaigns
it paused stay paused. A managed campaign whose daily budget or status you change in Apple Ads while Live is excluded
(`excluded.reason: external_change`); budget amounts are in the campaign's own currency.

The mode decides per app. An app writes only when Live is open for the company, the autopilot is on and the app is Live. Budget moves only between campaigns of apps in the same mode, so a Live app with a single campaign gets no transfer, and a planned transfer whose app went back to Preview before it was sent is not sent. Campaigns of a Live app are locked, those of a Preview app are released.

**`update`.** Passing no flag exits 2. The settings are on or off (`enabled`) for the company and a mode for each app.
`status` lists the apps in `apps` (an app with no stored mode is in `dry_run`, so a newly connected app starts in
Preview), and the company `dry_run` / `mode` read Live when any app is Live. `--enable` and `--disable` turn the whole
autopilot on or off and keep the mode of each app: `--enable` makes the apps already in Live write again. `--mode` sets
the mode of one app with `--adam-id` (the Apple App Store ID from `asa apps list`) or of every app the autopilot drives
with `--all-apps`; `--mode` without one of them, or together with `--enable` / `--disable`, exits 2. An app of another
company is a 404 from the server (`--all-apps` covers the apps the autopilot drives and the apps that already have a mode; an app set up later starts in dry run). The command reads `status` first:

- the company is not connected: error, exit 1, nothing sent, pointing at `asa budget-autopilot enroll`;
- `--mode live` or `--mode off` for an app (or every app) that already reads that mode, or the autopilot already on or
  off: it says "Nothing to change: the budget autopilot is already set this way." and sends nothing (exit 0).
  `--mode dry_run` is always sent: while the autopilot is off every app reads `dry_run` in `status`, also one with Live
  stored;
- `--mode off` puts the app in Off (`enabled: false` in the body, `dry_run` kept as `status` shows it): the autopilot
  leaves the app alone, its campaigns are not moved nor used as donors or receivers; targets and settings are kept.
  `--mode dry_run` or `live` on an app in Off sends `enabled: true` and turns it back on; on an app that is not Off the
  body stays `{dry_run}`, so the server keeps its on/off state;
- `--mode live` while `live_available` is `false`: error, exit 1, nothing sent;
- writes start in Live: it first lists on stderr the campaigns that go live — of that app or of every app (up to 20,
  then "and N more") — with a warning of what Live writes; then, like every write, it prints the request and asks for
  confirmation. `--enable` on a company with an app in Live (`dry_run: false`) lists every managed campaign under
  "Campaigns that go live if their app is in Live:": while the autopilot is off, `status` and `fronts` show no app in
  Live, so the list cannot be narrowed to those apps.

On a company that is off, `--mode live` stores the app's mode without the campaign list: the confirmation ends with
"once the budget autopilot is turned on", and the list appears at the later `--enable`.

**Exclude and include.** `exclude` stops the autopilot managing the campaign: its budget stays as it is, changes
already applied are not reverted and its open changes that are not yet being sent are cancelled; the spend guard skips
it too. Excluding an excluded campaign returns the same row. A campaign that is neither managed nor excluded answers
404. `include` lifts the exclusion whatever its reason, and answers success even when the campaign was not excluded. It
does not make the campaign managed at once: the next weekly run decides, starting from the
campaign's current budget.

**Feed filters.** Same window rules as the keyword autopilot (see Decisions window above), default limit `20`.
`--severity`: `routine`, `notable`, `critical` (`critical` is a spend guard trigger; `notable` an external-change
exclusion, a reduction dialog or a change not sent because the budget moved). `--execution-status`: `planned`,
`sending`, `retry_wait` (transient Apple errors are retried), `applied`, `failed`, `dry_run`,
`observation`. `--decision-kind` takes the kinds the feed returns: `transfer`, `transfer_blocked`, `test_batch`,
`test_giveback`, `shrink_step`, `shrink_exit`, `shrink_dialog`, `spend_guard_triggered`, `excluded_external_change`,
`campaign_excluded`, `campaign_included` and the `skipped_*` kinds (`skipped_no_economics`, `skipped_locked`,
`skipped_ab_test`, `skipped_data_stale`, `skipped_invalid_state`, `skipped_c_revised`, `skipped_budget_changed`,
`skipped_metadata_stale`, `skipped_no_data`, `skipped_unsupported_type`, `skipped_multi_country`). `--campaign` takes the campaign's `internal_id`, `--campaign-group` an
organization's `internal_id` from `asa orgs list`, `--adam-id` an Apple App Store ID from `asa apps list`.

**Fronts.** Each row is one campaign: `front_type`, `status` (`active`, `closed_no_demand`, `building`, `shrinking`;
`null` when skipped), the daily and monthly budget with `currency`, `pending_change`, `excluded`. `cpp`, `payers`,
`spend` and `target_cpp` are as of the last weekly run, not live. The list is not paginated and is sorted by monthly
budget, largest first.

## Budget advisor

The budget advisor judges the running campaigns of the company once a day (09:20 UTC) and stores its advice: raise
the daily budget (`add`), move part of the spend of a weak campaign to a strong campaign of the same app (`move`),
check the keywords and bids of a weak campaign that has no campaign to move money to (`check`), or wait because the
campaign is too young to judge (`early`). Nothing changes in Apple Ads until a person applies an advice. The Adapty
team switches it on per company: until then every command answers `404 budget_advisor_not_enabled_error`, and before
its first daily run `summary` answers `404 budget_advisor_screen_not_found_error`. It is a separate product from the
budget autopilot: the autopilot moves budgets by itself every week, the advisor only advises, and it does not apply
over a campaign the autopilot manages.

| Command | Flags | Notes |
|---|---|---|
| `asa budget-advisor summary` | none | The latest daily screen: `period` (30 full days ending yesterday, UTC), `state` (`ready`, `no_recommendations`, `not_enough_data`, `no_adapty_revenue`), `computed_at`, the `headline` (expected revenue a month as a fork `{low, mid, high}` in USD: from raises with their extra spend, from moves, and the spend of the campaigns to check), `counts` of the live recommendations by `kind` and `status`, `company.apps` with counts per app, one row per running campaign with its `zone`, and the client `targets`. Writes nothing. |
| `asa budget-advisor list` | optional `--kind` (`add` / `move` / `check` / `early`), `--status` (`open` / `applying` / `partial`, default all three), `--confidence` (`high` / `medium` / `low`; only raises have one), all three repeatable; `--campaign-group` (organization UUID from `asa orgs list`), `--adam-id` | The live recommendations in the order of the screen (add, move, check, early). Not paginated. Each carries `recommendation_id`, `kind`, `status`, `confidence`, `currency`, `daily_budget` (the budget now), the `variants` to apply with their new budgets and expected revenue, `is_applicable` and the `card` (the campaign rows and the advice block). Closed advice is in the journal. |
| `asa budget-advisor get <recommendation-id>` | positional recommendation UUID | One recommendation: the card with its reasons, `managed_by` (the budget autopilot, a CPP A/B test, another automation or a budget rule that also changes the budget; apply is refused while it is not empty), `last_action`, `followup_3d` and `followup_7d` (`null` until written) and, for a `check`, the keyword `rule_templates`. For live advice the human view ends with the `apply` and `dismiss` commands, each with `--refreshed-at` (the version of the card shown), `apply` with `--resume` and `dismiss` with `--abandon` when an apply is unfinished; `dismiss` only while it can be dismissed. |
| `asa budget-advisor apply <recommendation-id>` | positional recommendation UUID; optional one of `--variant` (`step_20` / `step_40` for a raise, `move` for a move; default the recommended one) / `--daily-budget` (your own amount, at most two decimals); optional one of `--insurance` / `--season-return` (raises only); `--refreshed-at` and the amount (both required with `--yes`), `--resume <action_id>` (finishes an unfinished apply), `--yes`, `--idempotency-key` | Writes the new daily budget to Apple Ads at once. See below. |
| `asa budget-advisor dismiss <recommendation-id>` | positional recommendation UUID; `--reason` (`disagree` / `no_budget` / `handled_elsewhere` / `other`); optional `--comment` (up to 500 characters, counted as characters: an emoji is one); `--refreshed-at` (required with `--yes`), `--abandon <action_id>` (required with `--yes` when an apply is unfinished), `--yes`, `--idempotency-key` | Changes no budget; the same advice is not shown again for 14 days. Only `open` advice and a half-done move (`partial`) can be dismissed: while an apply is in flight or ended with Apple's answer lost (`applying`) it exits 4 and sends nothing. See **Dismiss** below. |
| `asa budget-advisor journal` | optional `--date-from`, `--date-to` (UTC days, YYYY-MM-DD), `--campaign` (campaign UUID, as the one that gives or the one that receives), `--action-type` (`apply` / `dismiss` / `human_takeover` / `rules_closed`, repeatable), `--page`, `--page-size` (default `50`, max `200`), `--followups` | Applies and dismissals, newest first: who (`via`: `cli`, `dashboard` or `system`), the variant, each campaign's budget before and after with Apple's outcome, the rules an apply created, the reason and comment of a dismissal; `human_takeover` rows (a person changed the budget, the advisor rules were switched off) and `rules_closed` rows (the rules of an apply ended). `--followups` adds `followup_3d` and `followup_7d` to each raise or move row: one more read per recommendation on the page. |

**Kinds and money.** A raise offers `step_20` (+20%) and `step_40` (+40%) and recommends one of them
(`card.add[].recommended_step`); it has a `confidence`. A move cuts the campaign that gives (the donor) to 80% of its
7-day average daily spend and gives the spend that frees to the receiver; it has one variant, `move`. A move between
campaigns of different currencies has `is_applicable: false` with `not_applicable_reason: cross_currency`: change both
budgets in Apple Ads. `check` and `early` are advice only (`advice_only`). Daily budgets and variants are in the
campaign's `currency`, as strings with two decimals; the figures of the screen (`*_usd`, the forks) are USD, and
revenue is the predicted 180-day revenue of the cohort installed in the period. Never convert between currencies.

**Apply.** The command reads the recommendation first, then asks the service what an apply of that very body would
set (the apply preview, a read: nothing is written), prints that and the request body, and asks `Apply? [y/N]`. The
budgets and rules shown are the server's own: each campaign's budget before and after (for a move both campaigns,
the receiver getting the spend the donor frees), and each rule the apply creates with its name and last day. The CLI
works none of them out itself. The body carries `refreshed_at`, the version of the card the change was worked out
from; the server refuses a body whose version is not the card's (409), so nothing is applied that the person did not
see. A body the apply would refuse is refused by the preview with the same code (exit 4), before the question.

- `--yes` confirms only a command that names the whole change: `--refreshed-at <version>` (as `get` prints it, an
  ISO 8601 time with its zone; `none` for a card without one), the amount (`--variant` or `--daily-budget`), and
  `--resume <action_id>` when it finishes an unfinished apply. Otherwise, and under `--json` or in a pipe without
  `--yes`, the command prints the preview to stderr and exits 2 (`confirm_required`); the message ends with the exact
  command that confirms this change, with the caller's `--idempotency-key` if one was given. An agent shows the
  preview to the user and runs that command after the user agrees; it never builds the command itself from a later
  read. The confirming command sends the apply without a second preview; the server works the budgets out again
  when it applies, and refuses a card that changed in between.
- When the advice was issued again since that version (compared to the microsecond), the command sends nothing and
  exits 4 (`budget_advisor_recommendation_not_open_error`, the new version in `error.data.refreshed_at` under
  `--json`); the message says what an apply of the card as it is now would do and gives the command, without
  `--yes`, that previews it: run that command, show its preview to the user, and confirm with the command it prints.
- It also sends nothing, with exit 4 and the code the server would answer, when the recommendation is closed
  (`applied`, `dismissed`, `expired`: `budget_advisor_recommendation_not_open_error`), advice only or cross-currency
  (`budget_advisor_not_applicable_error`), for a variant the advice does not offer
  (`budget_advisor_variant_not_offered_error`: pick an offered one), managed by something else
  (`budget_advisor_campaign_managed_error`), or for rule flags on a move (`budget_advisor_rules_not_allowed_error`).
  When the advice names no single variant and none is given, it exits 2.
- `--daily-budget` is the new budget of the campaign of the advice (for a move, the donor; the receiver gets the
  spend that frees): a raise must stay above the current budget and at most double it, a donor must stay below its
  budget and keep at least half (`422 budget_advisor_daily_budget_out_of_bounds_error`). The preview of a move with an
  own amount shows the receiver's new budget as the server works it out; a receiver whose budget stays (an own amount
  that frees none of the donor's spend) is shown as `stays at … (not sent)`.
  A raise above +40% gets the warning `above_step_max`: the command calls it applied only when Apple took the leg that
  receives it, not applied when Apple refused it, and not known when Apple's answer was lost.
- **Unfinished apply.** When the last apply is unfinished (status `partial` or `applying`: a leg applied or with a
  lost answer), the server does not start a new one: the next apply finishes that one, at its budget and with the
  rule set it asked for (insurance, season return or none; only when it asked for none, with the one the new body
  asks). The preview names the apply (`action_id`, when and via what it started) and the rules the server creates
  when it finishes it, or why it creates none (rules run as the account that asked for them, or their run time has
  passed); the confirmation must name the apply with `--resume <action_id>`. A confirmed new apply (`--yes` without
  `--resume`) over an unfinished apply is not sent: exit 4, `budget_advisor_apply_unfinished_error`,
  `error.data.unfinished_action_id`, with the budgets of that apply and the command, without `--yes`, that previews its
  finish; run it and show its preview to the user. `--resume` naming an apply that is no longer the unfinished one
  exits 4 (`budget_advisor_recommendation_not_open_error`) with what the card would do now. A finish sets the budgets
  of the apply it finishes, not the recommended ones: `get` and the refusals list each campaign of that apply from
  `last_action.legs`, the preview from the server's answer, before → after, with what is already changed (checked to
  still be there), what has a lost answer or none recorded yet (an apply that stopped or still runs: it may have
  changed, read at Apple; the preview counts an apply that died as a lost answer) and what is still to do (refused or
  not sent). The amount of a finish is
  compared by value, as on the server: `--daily-budget 120.00` finishes a `step_20` that sets 120; another amount
  exits 4 (`budget_advisor_apply_unfinished_error`). A card that is `partial` or `applying` but names no apply of its
  campaign in `last_action` is not applied at all: exit 4, `unfinished_apply_unknown`, nothing sent, since the server
  would go on with an apply the user never saw. Read it again with `get` a minute later; `journal` lists the applies.
- Recommendation and action IDs are sent in lower case however they are typed, so a repeat goes to the same path with
  the same body as the first call.
- At a terminal the command asks `Apply? [y/N]`, and after a `y` reads the card once more: an apply left unfinished,
  or a card issued again, while the question waited stops it as above (exit 4, nothing sent).
- The body names the unfinished apply the person confirmed: `expected_unfinished_action_id`, the `--resume` /
  `--abandon` action, or null for a new apply or a card with none. The server checks it in the write's own
  transaction, so another operator or agent who starts or finishes an apply between the read and the request gets
  the request refused: exit 4, 409 `budget_advisor_unfinished_apply_changed_error`, nothing sent to Apple, the move
  can still be finished. Read the card again with `get` and confirm what it shows.
- Before the request the command prints to stderr the idempotency key it sends and the command that repeats this very
  request (`--idempotency-key <key> --yes`; every value quoted for the shell). After a lost answer (exit 5) run that
  command within ten minutes: the server answers it from the first call ("Already applied earlier — showing the
  stored result.") and writes nothing again. With `--idempotency-key`, a card closed since (`applied`, `dismissed`)
  does not stop the command, so the server can answer from that call. A live card is checked as above: when the lost
  call itself changed it (it left an apply unfinished, or went on to an apply of its own), the refusal prints the
  command that finishes the apply on the card now, under a new key (its body names that apply, so it is not the body
  the key was sent with). Show it to the user before running it.
- An answer the command cannot read (cut short, from a proxy, or without a field the service always sends) exits 4
  with `malformed_response` in both the human view and `--json`, naming the first field that does not fit; for apply
  and dismiss it says that whether the change was made is unknown: read the recommendation with `get` before anything
  else.

Under `--json` the answer is `outcome` (`applied` or `partial`), `recommendation`, `action` (the journal row with the
legs, each with its `outcome`), `errors`, `warnings` and `rules`.

- `partial` (HTTP 207): the donor of a move has its new budget and the receiver does not, for one of two reasons the
  command tells apart. The receiver leg `refused` (with Apple's `error_code`): its budget is unchanged. The receiver
  leg `unknown` (`write_unknown`): Apple's answer was lost and its budget may have changed. Either way the apply is
  unfinished: the warning prints `adapty asa budget-advisor apply <id> --resume <action_id>`, run without
  `--idempotency-key`; the server reads the receiver's budget at Apple and finishes or records the move. Nothing is
  reverted automatically.
- 400: Apple refused the first write: "Refused: ... Nothing was changed and the recommendation stays open." (exit 4).
- 409: the recommendation changed since it was read or is being applied (read it again with `get`), its budget
  changed in Apple Ads since the advice (the advice closes as `budget_changed`), another tool manages the budget, or
  its last apply is unfinished at another budget (the message names it: finish it at that budget).
- 422: not applicable, a variant not offered, an own amount out of bounds, or rules that are not allowed.
- 503 (Apple did not take the change, or its answer was lost), 504 (the apply ran out of time) and any other 5xx: not
  a refusal. A budget may already have changed (for a move, the donor's), and the service keeps no record of the
  call's key after a 5xx, so a repeat under the key runs the apply again; the CLI never repeats it on its own, whatever
  wait the answer names. The message sends to the card before any repeat: read `get` and `journal`, show the user the
  unfinished apply if there is one (what changed, what did not), and finish it with the command `get` prints only
  after their yes; a recommendation still open with no unfinished apply changed nothing, and a new apply starts from
  it, with a new yes. The same holds for a dismissal. A lost answer with no status (exit 5) is the other case: the
  printed repeat command with its key.

Every refusal of the service exits 4 with its `error_code`; no token or no access exits 3, a lost answer exits 5.

**Dismiss.** Like apply, the command reads the recommendation, prints the dismissal and its body and asks; `--yes`
confirms only with `--refreshed-at`. A dismissal of a half-done move (`partial`) ends its unfinished apply for good:
the budgets it changed stay as they are, nothing is reverted, and apply can no longer finish it. So the preview names
that apply (`action_id`, when and via what it started), and `--yes` there also needs `--abandon <action_id>`. A
dismissal confirmed on an open card that has gone half done since, or one whose `--abandon` names an apply that is no
longer the unfinished one, is not sent: exit 4, `budget_advisor_recommendation_not_open_error`,
`error.data.unfinished_action_id`, with the dismissal of the card as it is and its command. A `partial` card that
names no apply in `last_action` is not dismissed: exit 4, `unfinished_apply_unknown`, nothing sent. At a terminal the
card is read once more after the `y`. The key, the repeat command and the replay work as for apply.

Advice lives one day: the next daily run issues it again under the same ID while it still holds, and expires it
(`closed_reason: not_recommended`) when it does not. An advice not issued again for 48 hours cannot be applied (409).
Apply or dismiss on the day it is listed.

**Insurance and season return.** Each goes only with a raise (`add`), never with a move, and one apply takes at
most one of them. In a company that restricts organization access for any account the CLI cannot set either (set
them from the dashboard there). Each has its own conditions; a refusal is `422 budget_advisor_rules_not_allowed_error`.

- The preview names each rule the apply creates as the service names it in Apple Ads automations (for example
  `back to 100.00 if ROAS < 45.0%`, `+20% up to 140.00`) with its role and last day; show it to the user as printed.
- `--insurance` creates, together with the raise, a rule that runs once on day 7 and sets the budget back when the
  campaign's 7-day ROAS is below 0.6 of the company's 7-day ROAS (the app's, for advice judged against the app), or,
  under a client CPA target, when its 7-day cost per install is above the target / 0.6 or it has no install; either
  with at least $100 spent. A daily ladder raises the budget
  20% while it spends 90% of it three days running, up to 1.4 times the budget before the apply (no ladder after a
  raise of +40% or more). It needs a positive 7-day ROAS of the company, unless a client CPA target covers the
  campaign; a campaign whose account currency is not USD needs a fresh USD rate.
- `--season-return` creates a rule that sets the budget before the apply back on the last day of the season window.
  It needs advice issued inside a season window, and that window must not be over.

If the rules cannot be created the budget stays applied and the answer says why (`rules.status: failed`). A person who
changes the budget afterwards takes it over: the advisor switches its rules off (`human_takeover` in the journal).

**Campaigns judged by a cost-per-install target.** Under a client `cpa` target (the campaign row's
`yardstick.metric` is `cpa`) the advisor counts installs where it counts paying users elsewhere: an `early` block's
`paid`, `paid_expected` and `paid_at_benchmark` are installs, and a campaign is early with fewer than 10 installs or
less than $100 spent. The `gap_month_usd` of a `move` or `check` is the spend above what its installs are worth at the
target (spend minus installs times the target), not a payback shortfall; `why.countries` is empty; a `move` adds
`installs_month` (the receiver's extra installs less the donor's) and a `check` adds `suggested_daily_budget` (80% of
the 7-day average daily spend, campaign currency). `get` words its reasons accordingly. Under a `cpp` or `roas` target
the gap is still measured against the average ROAS of the app or the company the campaign is compared with, not
against the target.

**Follow-ups.** For raises and moves closed as applied, dismissed or expired, except a move between currencies
(`not_applicable_reason: cross_currency`, which `get` and `journal --followups` mark as not counted), the advisor
writes what their campaigns did 3 and 7 days after the anchor day (the apply day for applied advice, the issue day
otherwise), about two days after each window ends. Per campaign: the budget before and after, and two windows: `baseline` (the 7 days before the
anchor) and `after` (the 3 or 7 days after it), each with `spend` (campaign currency), `installs`, `paid` and
`revenue_usd` of the installs of the window, and `capped_days` (days that spent 90% of the budget). Applied and not
applied advice get the same follow-ups, so they can be compared. Read them with `get` or `journal --followups`.

Client targets of the advisor (`cpa`, `cpp` or `roas` per campaign, app, country or company) are set from the
dashboard; the summary lists the live ones in `targets`.

## Scope filters

Filters narrow the query itself, not the printed page: an unfiltered `asa keywords list`
pages through the whole account, while one ad group's list is a handful of rows. Always
scope a read.

| Filter | Lists that accept it |
|---|---|
| `--campaign-group` | campaigns, ad groups, ads, keywords, negative keywords, search terms, product pages, creatives — not `apps list`, `orgs list`, or `automations list` |
| `--app` | campaigns, ad groups, keywords, negative keywords, search terms, product pages, creatives |
| `--campaign` | ad groups, keywords, negative keywords, search terms, ads |
| `--ad-group` | keywords, negative keywords, search terms, ads |
| `--status` | campaigns, ad groups, ads (`ENABLED`/`PAUSED`), keywords (`ACTIVE`/`PAUSED`) |
| `--search` | campaigns, ad groups, keywords, negative keywords, search terms, ads — not product pages, creatives, `apps list`, `orgs list`, or `automations list` |
| `--campaign-level-only` | negative keywords only |

Id filters (`--campaign-group`, `--app`, `--campaign`, `--ad-group`) are repeatable and take
UUIDs. `--app`, `--campaign`, and `--ad-group` take the UUIDs printed by the matching list
command (`apps list`, `campaigns list`, `ad-groups list`). There is no `campaign-groups
list` — organizations and campaign groups are the same thing here, so `--campaign-group`
takes the `internal_id` UUIDs printed by `asa orgs list`. An id owned by another company
matches nothing — the page comes back empty rather than erroring, so an empty result is
not proof the entity doesn't exist anywhere, only that it isn't yours.

`asa ads list` has no `--app` filter, because ads hang off ad groups, not apps — use
`--ad-group` or `--campaign` to scope it instead.

## Status

```
Campaigns, ad groups, ads:  --status ENABLED | PAUSED
Keywords:                   --status ACTIVE  | PAUSED
```

The keyword enum is different from every other entity's — `ACTIVE`/`PAUSED`, not
`ENABLED`/`PAUSED`. There is no `DISABLED` value anywhere in the `asa` surface, on any
entity.

## Request budgets

Every `asa` command is rate limited per company, not per token:

| Commands | Budget |
|---|---|
| catalog lists and gets, automation reads | 120/min |
| `keywords list` | 30/min, burst 5 per 10s, its own 2-concurrent pool, 60s server timeout |
| `keywords recommend` | 10/min; the background preparation it starts runs at most once per 15 min per app |
| `change-history list` / `get` | 30/min, burst 5 per 10 s, one request in flight per company (`Retry-After: 5` on `cli_analytics_busy`), 50s server timeout (`504 cli_read_timeout`); an Apple 429 comes back as `429 cli_upstream_rate_limited` with Apple's `Retry-After`; an ad account the CLI cannot read (revoked token, org no longer linked, Apple 403/404) is `403 cli_ad_account_unreadable` |
| autopilot reads (`keyword-autopilot list` / `get` / `decisions` / `status` / `eligibility` / `bulk-status`, `budget-autopilot status` / `fronts` / `decisions`) | 120/min, the same shared budget as the catalog reads |
| budget advisor reads (`budget-advisor summary` / `list` / `get` / `journal`, and the preview `budget-advisor apply` reads before it asks) | 120/min, the same shared budget as the catalog reads; `journal --followups` makes one more read per raise or move on the page |
| `budget-autopilot candidates` | 6/min, one call in flight per company (`429 cli_analytics_busy` with `Retry-After: 5`), cut at 50s (`504 cli_read_timeout`); the autopilot's own 45s limit answers `503` first |
| `keyword-autopilot report` | 6/min, one report in flight per company (`429 cli_analytics_busy` with `Retry-After: 5`), cancelled after 50s (`504 cli_read_timeout`, `Retry-After: 5`) |
| all writes | 20/min, the ten autopilot writes (`keyword-autopilot enroll` / `bulk-enroll` / `unenroll` / `update`, `budget-autopilot enroll` / `update` / `exclude` / `include` / `set-target` / `reset-target`) and the two advisor writes (`budget-advisor apply` / `dismiss`) included |
| template conversion (`bulk-create --from-file`) | 10/min, one conversion at a time |
| `whoami` | 60/min |

`keywords list` is the heaviest metadata read in the surface — its own budget is on top of
the account-size reason to filter it in Scope filters. `metrics`, `metrics overview`,
`search-terms list`, and `competitors summary` share a separate analytics pool with its own
budget and its own `429 cli_analytics_busy`; that pool and its numbers live in the metrics
reference, not here.

A budget running out answers `429 cli_rate_limit_exceeded` with the wait in `Retry-After` —
a different code from `cli_analytics_busy` (that other pool's concurrency cap) and from
`cli_cooldown_active` (the token-wide escalation described next). The CLI already waits
out and retries the first 429 of any command on its own — the exact `Retry-After`, up to
60 seconds, cool-downs excluded — so a 429 that reaches you means the retry also failed and
the budget is genuinely exhausted; don't loop, wait for the window to reset or reduce the
call. A rejection counts as a strike only when the same command is refused again before its
previous `Retry-After` has run out; twenty strikes within 5 minutes escalate into
`429 cli_cooldown_active`, a cool-down scoped to the token (5m → 30m → 3h) that stops every
`asa` command from that token, not just the one that tripped it.

## Writes and idempotency

- Every mutating command prints the exact request body it will send and waits for
  confirmation. `--yes` skips the prompt. Under `--json` or in a pipe, the command refuses
  rather than hanging.
- Every write sends an `Idempotency-Key`. It is auto-generated per invocation; one network
  error is retried automatically with the same key, so a request that died on the wire is
  never applied twice.
- `--idempotency-key <key>` pins the key yourself. A repeat with the same key and body
  within 24 hours replays the stored result and prints "Already applied earlier — showing
  the stored result." instead of creating a second entity.
- Same key, different body: `422 cli_idempotency_key_reuse`. Concurrent duplicate:
  `409 cli_idempotency_in_progress`.
- Keyword and negative-keyword calls are batches: one bad id fails the whole batch before
  Apple is called; Apple may still reject individual items within an otherwise valid batch,
  each with its own reason.
- Money flags take a bare amount (`--daily-budget 50`); `--currency` has no default: without it the CLI uses the campaign group's currency, and the backend rejects a different one with `cli_currency_mismatch`.
- The autopilot writes act on one entity per call, except `keyword-autopilot bulk-enroll`, which starts one background operation for the keywords of an ad group, a campaign or a list. `keyword-autopilot unenroll`,
  `budget-autopilot include` and `budget-autopilot reset-target` send no body and the server answer is empty; the CLI
  prints a short acknowledgement and returns it under `--json` (`{"keyword_id": ..., "unenrolled": true}`,
  `{"campaign_id": ..., "included": true}` and `{"adam_id": ..., "country_or_region": ..., "reset": true}`);
  a replay of any of them prints the same line after "Already applied earlier".
- There is no delete command in the `asa` topic.
