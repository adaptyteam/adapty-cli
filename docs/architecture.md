# Architecture

Two layers. `src/sdk` knows the Adapty API and nothing else; `src/cli` knows oclif, the terminal
and the machine it runs on. The arrow points one way — the sdk never imports the cli — which is
what lets the same product code run under another adapter (an MCP server) later.

```
src/
├── sdk/
│   ├── core/         # transport and primitives, no Adapty knowledge
│   ├── adapty/       # the Developer API: paths, shapes, rules
│   ├── attribution/  # the Attribution backend: catalog, report, values
│   └── asa/          # the Apple Search Ads service: the budget advisor
└── cli/              # oclif adapter: flags, views, exit codes, env
```

## The dependency rule

| Layer | May import |
| --- | --- |
| `sdk/core` | itself |
| `sdk/adapty` | `sdk/core` |
| `sdk/attribution` | `sdk/core` |
| `sdk/asa` | `sdk/core` |
| `src/cli` | all of them |

Products stand side by side on core and never import each other: attribution shares the bearer
token with the Developer API, not its code. Their adapters under `cli/base/<product>/` keep the same
distance: what they share, the token and the session file, lives in `cli/base/session.ts`.

Plus two more: `sdk/core/http` is a module with a single door (`core/http/index.js`), and inside it
the transport depends only on `core/errors` and `core/clock`.

`no-restricted-imports` zones in `eslint.config.mjs` enforce all of this, so a wrong import fails
`pnpm lint` rather than review.

## sdk/core

Everything here would be the same for any HTTP API.

- `http/` — the transport: base URL, bearer token, JSON both ways, responses mapped to sdk errors,
  retry for idempotent requests. Error parsing (`policies.ts`) and the retry rule are parameters,
  because services word rejections differently. `Http.stream()` hands a 2xx body over unread, for
  answers too large to parse; it sends exactly one request, never retried.
- `errors.ts` — the error taxonomy. Every error has a stable `kind` and carries no user-facing text
  and no exit code; assigning both is the adapter's job.
- `session.ts` — `SessionStore` is a port; `createFileSessionStore(dir)` is the file implementation.
  The directory comes from the caller: the sdk touches neither `HOME` nor `process.env`.
- `clock.ts` — time as a dependency, so retry and device flow are testable without waiting.
- `poll.ts` — `pollUntil`: read, then re-read on an interval until a predicate holds or the budget runs
  out; `WaitOptions` and the default budget every `--wait` shares.
- `auth/device-flow.ts` — RFC 8628 orchestration with every effect outside it: network behind a
  port, time behind `Clock`, cancellation behind a signal.
- `validation.ts` — `assertValid(issues)`, the only place a rule's problems become a throw.
- `dates.ts` — the `YYYY-MM-DD` day and the inclusive day-range rule that every product with a period shares.
- `testing.ts` — the fakes (`createFakeClock`, `createScriptedFetch`) any consumer's tests can use.

## sdk/adapty

The Developer API assembled on top of core. `createAdapty(options)` builds one transport and hangs
resources off it (`abTests`, `apps`, `auth`, `accessLevels`, `analytics`, `fallbacks`, `feedback`, `flows`, `fonts`, `hypotheses`, `migrations`, `placements`, `productGroups`, `productOffers`, `productPrices`, `products`, `profiles`, `refundSaver`, `segments`, `stores`, `virtualCurrencies`).

A resource owns everything about its entity: paths, request/response shapes, and its business
rules as pure functions returning `Issue[]`. Rules return lists instead of throwing, so a table
test walks them without an environment and the user sees every problem at once.

A resource with nothing but paths and shared shapes is one file (`access-levels.ts`). One whose
operations carry knowledge of their own — an input shape, a rule, a request body, a protocol
step — becomes a directory, cut by operation rather than by kind of code, so that a change to
"creating an app" stays inside one file:

```
apps/
├── index.ts      # the door: re-exports only, and only what a consumer uses
├── model.ts      # what the operations share: the entity as the server sends it
├── create.ts     # input shape, rules and request body of one operation
├── update.ts
└── resource.ts   # the endpoint map: paths, and the rule check before each write
```

A `types.ts` or a `lib/` would be the other cut, by kind, and it costs what this one buys: three
files open to read one operation, request shapes exported only to be moved, and a directory named
after nothing. Outside the resource nobody sees either way — imports go through `index.ts`.

`analytics/` is the same cut: one file per operation (`chart`, `conversion`, `funnel`, `retention`, `ltv`,
`cohort`, `values`) with its input, rule, request body and answer type; `catalog.ts` the catalog as the server
sends it; `query.ts` and `renewal-periods.ts` what several operations share; `model.ts` the one answer shape
(segments, total first); `resource.ts` the endpoint map with the envelope check; `index.ts` the door.

`auth/` is the same shape with one difference worth knowing: a device flow step is its path and
the reading of its answer together, so `device-code.ts` and `poll-token.ts` keep their own paths,
and `resource.ts` holds only what the resource *is* — the `DeviceAuthApi` port it satisfies, plus
`me` and `revokeToken`. The endpoint map is a property of `apps`, not a law.

`product-offers/` is the apps shape too, except that `update` reads the stored offer first: the
server replaces the whole offer, so `validateMergedProductOffer` checks the merge after the read and
before the write. `products` does the same for its update, and `product-prices` previews before it saves: the CLI
decides on the preview (`decideSave`) and saves the rows of the preview answer. `product-offers` `push.ts` is the push of
an offer into the store, the same preview then write: the request body is the server's shape and goes out as given (every
rule on the offer and its prices is the server's), and only the store, a part of the path, is checked here. `store-products.ts` is
the type of a store product of an existing product, as the dashboard reads and writes it: the upsert body goes out as
given and the answers come back as the server sends them, with no rule of the CLI; the commands ask with a fixed text and
read nothing first. The app,
the product and the store come only from required flags. `price-points.ts` is the read of the App Store price points for the
rows of that push: its body goes out as given too, and its rows go into the push file unchanged (`product-prices set` also requires `--app` and `--product`,
`products push` also requires `--app` and `--store`), so no value has two sources; the command adds no text of its own
to a failure row of the answer. `products/push.ts` is the push of a product into a store (`pushStores`: the App
Store, Google Play and FunnelFox Billing): each store-specific field belongs to one store (`FIELD_STORES`), and a field
of another store is refused before the question, as the server would ignore it; FunnelFox Billing requires the price ID.

`hypotheses/` is the apps shape. Every write is sent as idempotent, so it is retried like a read: a create is keyed by
its client-minted `hypothesis_id` (`withHypothesisIds` mints the missing ones, and the caller keeps them), and a
transition the row has already made answers 200 unchanged. `create` always posts to the batch route, so each item
answers with its own 201 or 200.

`retention-messaging/` is the apps shape, cut by operation: `create.ts` (the create file, whose bullet points name their
icon by `image_path`), `change.ts` and `conflicts.ts` (the change of an update and the rules that need no read),
`update.ts` (the merge onto the message as read, and the rules after the read), `form.ts` (the multipart form: each icon
part gets the next index and its bullet point that `image_index`), and `image.ts` with `png.ts` and `png-pixels.ts` (the
image rules on its own PNG reader over `node:zlib`, no decoder dependency). The server replaces the whole message, so the
command reads it and sends it back merged; the create and the update are never retried, and a lost answer says so.
`messages retry`, `resubmit`, `discard-locale` and `discard-images` are POSTs with no body, never retried either. Their
answer is the message and does not say whether the action changed it, so the CLI prints the message as it is now and claims
no change. `realtime-url configure`, `messages create`, `messages update`, `messages set-status` and these four ask first
(exit 6 when nobody can answer). `report.ts` is the report of a period (`retention-messaging report`), one whole answer with no
pages: a GET with no effect, retried like every read except on a 504, which says that the server stopped a report that is too
long. A success without the rows or the `meta` fields that the CSV needs is a `malformed_response`. The columns come from
`meta.group_by`, so a report with no rows has its header too (`cli/views/retention-report.ts`).
`audiences.ts` and `ab-tests.ts` hold the audience list and the A/B tests of the audiences: the shapes, the bodies and the
endpoint map of each, hung off `resource.ts` as `audiences` and `abTests`. Each audience write, and a create with `show_to`,
sends the list version that the user gave as `--list-version`; the CLI never reads it for them, and on the 409
`audience_list_version_conflict` its hint says to read the list again. Who an audience takes is always said
(`--everyone`, or `--segment` and `--template`). `ab-tests start` and `stop` read the test first, so that the question names
the split and the outcome; a stop takes exactly one of `--winner` and `--no-winner`. No write is retried.

`profiles/` is the apps shape, reads only: `get.ts` and `list.ts` (the query of each read: a value is sent only when
given, as given; the server masks the personal data, cuts the events, owns the limits and the defaults), `model.ts` and
`resource.ts`. A profile has two reads, `get` by profile id and `getByCustomerUserId`; the command picks one by its flag.
The list and the exact search are one route; the search is the list with `filter[search]`.

`virtual-currencies/` is the apps shape: `create.ts`, `update.ts` (the read and both fields: the server clears the
description on null), `mappings.ts` (the form of a mapping file, and the upsert body), `transactions.ts` (the ledger
query, the profile address: exactly one of the profile id and the customer user id), `adjustment.ts` (the body and the
idempotency key header of a manual credit or debit of one profile) and `resource.ts`. The update sends
the `updated_at` of its read as `expected_updated_at`; the two mapping writes send `--expected-updated-at` when it is
given (`--yes` needs it and then skips the read), else the `updated_at` of the read the user confirmed. A change in
between is a 409. The create has no read and sends no token. The adjustment sends the caller's idempotency key (the
command mints a UUID v4 when none is given and prints it to stderr before the send); a repeat with that key gives the
first answer. No write is retried. The ledger lists page by cursor
(`cursorPageFlags` in `cli/input/pagination.ts`), one page for each call.

`stores/` is the apps shape: `model.ts` (the status with the FunnelFox Billing connection, missing from the answer of an
older server; the write answer with the server's `written`, the check and the test answers; no answer holds a key),
`catalog.ts` (the store catalog: the products of a store to link, told apart by `product_type`, read and printed as
the server sends them), `write.ts` (the input, the rules and the body of each key write) and `resource.ts`. A key travels with its IDs in one write. No write, check or test request is retried: each calls Apple
or Google. The server decides what a write fills and whether it replaces a stored key; the CLI reads nothing before a
write. It reads each key from a file or stdin (`cli/input/secret.ts`), never from a flag value, and its errors never
print what was given; on the 409 `store_key_already_set` of a write it asks a second yes with the server text, then
sends the write again with `replace` (`cli/input/stores.ts`).

`flows`, `paywalls` and `placements` hold only `metrics` (`list`, `get` and `values`) for now (`flows` also holds `funnel`, below),
and the writes that take an object away: `flows.archive` and `restore`, `paywalls.archive` and `restore`, and
`placements.delete`. `flows.archive` and the two restores answer with the object read back. `paywalls.archive`,
`placements.delete`, `products.delete`, `segments.delete` (the only operation of `segments.ts`) and
`accessLevels.delete` answer `{ id, deleted: true }` (`Deletion` in `deletion.ts`). The other operations of these entities still live in the old stack
and move into the resource when their topic is ported. What the three
share sits beside them, like `pagination.ts`: `metrics.ts` has the input shape, the request body (only the keys the
caller set), the timezone header and the answer types (27 metrics on a flow tree, 21 on a paywall tree, which has no `level` on its nodes). The server owns every value list (`based_on`, `period_unit`,
`date_type`, `segmentation_by`, the placement `type`), so the sdk checks only that a day range has both ends. `--based-on` (every `get` command) and `--date-type` (`flows metrics get` and `paywalls metrics get`) are required flags, which oclif checks; the rest (a flow placement range needs `date_type`; a paywall or paywall placement needs a day range) is the server's 400. The two
analytics POSTs are never retried, like `attribution report`.

`flows.draft` (`flow-draft.ts`) is the draft with every layout: the read, the write of the whole draft and the check
that stores nothing. A draft answer, read or write, that is not the whole draft (an integer `updated_at`, the shared
config, the layouts, the remote configs; a write also `layout_id_map`) is a `malformed_response`, because a command
writes back what it read. The write is never retried. The module builds three bodies: the draft file of
`flows draft update` (the `get --json` output: `updated_at` becomes `expected_updated_at`, the read-only keys go,
every other key goes as given for the server to check), and the reads of `flows layouts add` and `delete` written back
with one layout more (a `copy_of` of the default layout or of `--copy-of`) or less (in `deleted_layout_ids`). Every
layout rule is the server's; the module checks only the metadata flags of a new layout and that a named layout is in
the draft.

`flows` also holds the read and the write of the builder config and the publish of `flows publish`. A config answer,
read or write, that is not an object with the config and an integer `updated_at` is a `malformed_response`, and
`requireWritableConfig` refuses to write back a read without `remote_configs`. A copy-to-app answer
without the new flow or its `checklist` list is a `malformed_response` too, never an empty checklist. Before the publish, `flow-fonts.ts`
rebuilds the `_meta.fonts` copy of a config from the app fonts, as the server's own refresh writes it
(`refreshFlowFonts`); the command saves the config only when the copy changed (entries compare by family id, in any
order). A reference it cannot match with certainty is a `FontReferenceIssue`: the reason, the reference and the family
ids; the command adds the way out and what was written.

`fonts/` is the apps shape: `model.ts` (families, faces, the upload result, the usage), `upload.ts` (the multipart form
of one file and the conflict of a refused upload), `face.ts` (the face edit, the file replace, and finding the family
of a face in the font list), `resource.ts` (the endpoint map). An answer without a list the caller acts on is a
`malformed_response` that names the field (`FontAnswerError`, with `missing`), never read as empty; the CLI words for
it are in `cli/errors/fonts.ts`. A file write is never retried.

`flows.funnel` (`get`, `csv`, `values`) is the screen funnel of one flow version. Its input, request body and answer
types are in `flow-funnel.ts`, beside `metrics.ts`; the time zone header is the one of `metrics.ts`. The request
has no `based_on` and no granularity, so it does not reuse the metrics body: `date_type`, `filters` (with `date`)
and `flow_version_id` only when given. `csv` is the same POST with `?format=csv` and `accept: text/csv`; the server
writes the CSV (the dashboard file) and the sdk returns its text, so the CLI builds none. The POSTs are never retried.
The answer filters (`fact_filters`, one entry per question in the order given, a question given twice merged) and the
split (`group_by_fact`) are in the body only when given, so a funnel without them sends what it always sent.

`flows.answers` (`catalog`, `get`) is the quiz answers of one flow version (`flow-answers.ts`): `catalog` a GET of the
questions with their `fact_key`, `get` the answers report, a POST of the funnel's body without the split, never
retried. A question is named by the catalog's `fact_key` only; the sdk never builds or checks one. A refusal of an
answer filter or of the split names the part in `errors` (`fact_filters.<i>.fact_key`, `group_by_fact`), while
`error_code` is specific only for one refused key: the CLI puts the flag in place of each `errors` key
(`cli/errors/flow-answers.ts`) and keeps the server's reason; a code of its own gets its hint in `cli/errors/hints.ts`.

Responses pass through in the server's snake_case (that is what `--json` has always printed);
input is camelCase, because that side is our API, not the server's.

`AdaptyOptions` is deliberately narrower than `HttpOptions`: the transport seams are product
knowledge, and two adapters overriding them would read the same answers differently.

## sdk/attribution

The UA attribution backend (`https://api-ua.adapty.io/api/v1/cli`), a second product on the same
core. `createAttribution(options)` builds one transport — no trailing slash, the backend's
`errors[]` envelope as the error parser — and hangs the four endpoints off it: `metrics` and
`dimensions` (the catalog, GETs, not scoped to an app), `report` and `values` (POSTs scoped by
`appId`).

Its seams are the product's own: the attribution backend words a rejection as
`{ errors: [{ message, error_code, status_code, field_name }] }`, so an `ApiError` carries the
first item's `error_code`. `report` and `values` run analytics queries and are sent as
non-idempotent — never retried, the server's `Retry-After` left on the error for the caller.
Validation covers what needs no catalog (ISO days in order, a metric and a grouping, a granularity
exactly when grouping by date); which names exist is the backend's knowledge. A success without the
service's `{ success, data }` envelope becomes an `ApiError` coded `malformed_response`, so a proxy
page never passes for an answer.

## sdk/asa

The Apple Search Ads service (`https://api-asa-admin.adapty.io/api/v1/cli`), the third product on the same core.
Its other commands are still on the legacy stack (`lib/asa-client.ts`); the budget advisor is the first part moved.
`createAsa(options)` builds one transport — trailing slash, the service's error shapes (`errors[]` with `error_code`
or Apple's `apple_error_code`, FastAPI's `detail`) as the error parser, one more attempt after a network failure or a
429/503 that names a wait of at most a minute, never a `cli_cooldown_active` — and hangs `budgetAdvisor` off it.

Every write of the service is a POST with an `Idempotency-Key` (`writes.ts`, `idempotentPost`): sent as idempotent,
so the transport repeats it with the same key, and answered with `{ answer, replayed }` from the
`Idempotency-Replayed` header. The key is the adapter's: it announces it before the send.

The advisor rules live next to the operations (`budget-advisor/apply.ts`, `dismiss.ts`): `planApply` and
`planDismiss` take the card as read and the input, and return the body to send or the refusal the server would give,
under the server's own codes. A write names the version of the card it was worked out from (`refreshed_at`,
`version.ts`, compared to the microsecond); a version that is no longer the card's is refused first, with what the
write would do now. A confirmed apply must also find the card as it was shown: a new apply where none is unfinished,
or the unfinished apply it names (`resume`), since the server finishes an unfinished apply with that apply's rules;
a confirmed dismissal, the unfinished apply it ends (`abandon`). What an apply sets is the server's to work out: the
plan is the request only, and the budgets and rules a person confirms come from the apply preview
(`budgetAdvisor.preview`, a read of the same body); the sdk repeats no formula of the service. The adapter reads
the card again after a person answers the question, so the answer confirms the card as it is when the request goes.
A refusal whose next command sends the very body asked keeps a key the caller chose (`sameBody`): the server tells a
repeat from a new call by the key and the body bytes. `answers.ts` checks each answer field by field against the
service's DTOs, for every field a view reads: a success that does not fit is `malformed_response` in the human view
and under --json alike, never a printed success or a view broken half way
(`test/cli/views/budget-advisor-answers.test.ts` changes each field of each answer and holds the two to that).

## src/cli

The adapter. It resolves the environment, builds the sdk, turns flags into inputs and results into
text or JSON.

- `base/base-command.ts` — output channel, `SIGINT` → abort signal, error mapping, `render()`.
  It owns no product SDK or session, so another product such as ASA can reuse it directly.
- `base/session.ts` — what every product's session shares: picks the config dir from oclif, lets
  `ADAPTY_TOKEN` win over the stored session, resolves the region of the command, and returns the
  token, its source, the user, the region and the store to write through (`loadSession`). It also
  holds the `ResolvedSession` and `AuthenticatedSession` types. A product adapter adds only where to
  talk. The region is `us` or `eu` (parsed in `cli/input/region.ts`): `auth login --region` (hidden),
  then `ADAPTY_REGION`, then the region saved in the session file, then `us`. Token and region are
  resolved independently: the file is read for its region also when `ADAPTY_TOKEN` gives the token,
  and is skipped only when both come from the environment. A file the region must come from but that
  cannot be trusted — not JSON, a region of the wrong shape or an unknown one — stops the command with
  the damaged-file error (exit 3), in both stacks; a file the OS does not let the CLI read stops it
  with its own text (exit 3), as deleting it is not the cure. `auth login` with a region named
  (`--region` or `ADAPTY_REGION`) needs nothing from the file it replaces, so a damaged one does not
  stop it (`SessionChoice.replacesFile`). `ResolvedSession.region` is the effective region of the
  command, and `auth status` shows that one: what the next command will use, not what the file says.
- `base/adapty/index.ts` — the public entry point: commands import `AdaptyCommand`,
  `MigrationCommand`, `build`, `openSession` and session types from here. Implementation files
  import each other directly.
- `base/adapty/openSession.ts` — adds `ADAPTY_API_URL` (or the host of the region) to the shared
  session and returns where to talk, as whom, and the store to write through. Its table holds the
  developer API host of each region; the old `ApiClient` keeps a copy next to its US default
  (`REGION_API_URLS` in `lib/api-client.ts`) and takes it as its `regionBaseUrl` option through
  `lib/client-from-config.ts`. A `lib` file does not import the adapter: `build.ts` imports
  `lib/client-from-config.ts`, so that import would be a cycle. `ADAPTY_API_URL` wins over any
  region; `openSession(config)` warns only when it is set and differs from the US default, and a host
  that comes from the region prints no warning.
- `base/adapty/build.ts` — `build(session, context)` assembles the SDK with cancellation,
  User-Agent and retry warnings. Both authenticated commands and auth commands use it. The User-Agent
  of every client comes from `buildUserAgent` in `lib/client-from-config.ts`, which adds the name of the
  coding agent.
- `base/adapty/adapty-command.ts` — resolves an Adapty session and lazily builds its SDK. "Needs
  authorization" is expressed in what a command extends, not re-checked inside `run()` bodies.
- `base/adapty/migration-command.ts` — `AdaptyCommand` plus `this.currentMigration`. "Works on the
  saved migration" is the second thing a command says by what it extends.
- `base/adapty/fonts-command.ts` — `FontsCommand`, `AdaptyCommand` plus what the `fonts` commands share: a package
  sent file by file with its per-file report and exit code, and the flows that need a publish after a change of a
  family they use. Commands import it through `index.ts`.
- `base/adapty/retention-write-command.ts` — `RetentionWriteCommand`, `AdaptyCommand` plus one write of
  `retention-messaging`: the question, the one send with the advice on a lost answer, and the print.
- `base/adapty/retention-action-command.ts` — `RetentionActionCommand`, `RetentionWriteCommand` plus what the four
  `retention-messaging messages` actions that fix a message share: the question, the one send with the advice on a lost
  answer, and the neutral result. Commands import it through `index.ts`.
- `base/adapty/retention-audience-command.ts` — `RetentionAudienceCommand`, `RetentionWriteCommand` plus what the four
  `retention-messaging audiences` writes share: the advice on a lost answer, and the list with its new version.
- `base/adapty/metrics-flags.ts` — the flags and arguments only the metrics commands take (`--ids`, `--type`,
  `--csv`, `--depth` and the optional period flags), built on the shared `--filter` parser and `--timezone` of
  `flags.ts`, and `metricsInput`, where they meet the sdk's field names. Commands import them through `index.ts`.
- `base/attribution/` — the same four files for the attribution backend, plus its flags.
  `openSession.ts` adds `ADAPTY_ATTRIBUTION_API_URL` (or the default) to the shared session and warns
  only about a non-default attribution URL; `ADAPTY_API_URL` does not move it. The service has no EU
  host: with the region `eu` it refuses before any request (`regionNotSupported` in `cli/errors.ts`,
  exit 2, code `region_not_supported`), whatever the URL variable says; `createAsaClient` in
  `lib/asa-client.ts` refuses the same way for Apple Search Ads. `AttributionCommand`
  mirrors `AdaptyCommand`. `flags.ts` holds the flags only attribution commands take: `periodFlags`
  for an inclusive `--date-from`/`--date-to` day range, `revenueBasisFlag`, and `periodParams`. The
  `--filter` parser of `report` (values trimmed, an empty one dropped) stays in that command.
- `base/asa/` — the same four files for the Apple Search Ads service, plus its flags and `confirm.ts`.
  `openSession.ts` adds `ADAPTY_ASA_API_URL` (or the default) and refuses the region `eu` like attribution.
  `AsaCommand` mirrors `AttributionCommand`. `confirm.ts` is the confirmation of an asa write: the change in words, the
  request and its body; with nobody to answer, or `--yes` without the version of the card it confirms, exit 2
  `confirm_required` with the command that confirms this change.
- `base/adapty/flags.ts` — the flags the analytics commands share (`periodFlags`, `compareFlags`,
  `filterFlags` with `--filter` values exactly as written, `groupByFlag`, `granularityFlag`,
  `revenueBasisFlag`, `renewalPeriodFlags`, `csvFlag`) and `queryParams`.
- `errors.ts` — the single `SdkError` → CLI error mapping. The switch has no default, so a new
  error kind fails to compile until it is given a message and an exit code.
- `input/` — flags and args that several commands or products take, one module per concern: the
  app id UUID as a positional and as `--app` (`appIdArg`, `appIdFlag` in `input/app.ts`),
  pagination (`input/pagination.ts`), the migration id, the product, offer, segment and access level ids (`input/product.ts`,
  `input/offer.ts`, `input/segment.ts`, `input/access-level.ts`) on the UUID parser of `input/uuid.ts`, the A/B test arms, audience and stop flags
  (`input/ab-tests.ts`), the hypothesis id, list filters, accept flags and create file (`input/hypotheses.ts`), the `--yes` flag with the one confirmation of an action that cannot be undone or takes an object away
  (`input/confirm.ts`) and the one-answer prompt it stands on (`input/prompt.ts`); and the one place flag
  names meet sdk field names. Legacy commands take `--app` from `input/app.ts` too. What attribution and analytics share:
  the date parser and the day-range flag factory that takes the time-zone text (`input/period.ts`), and
  the split of `dimension=value[,value]` (`input/filter.ts`); each product's adapter decides what an
  empty or padded value means.
- `context/coding-agent.ts` — which coding agent runs the CLI, from the environment. The first match in
  the table wins, so a fork stands before the agent whose variables it also sets.
- `context/migration/` — CLI-owned migration selection in `context.json` beside credentials.
  `model.ts` defines and validates the record and token fingerprint; `store.ts` owns file I/O and
  storage errors; `resolve.ts` chooses an ID by source priority. `current.ts` binds those three
  into the object the door exports: `openCurrentMigration({ configDir, session, env })` answers
  `get`, `require`, `set`, `clear`, `clearFor` and `overridden`. A command asks that object a
  question; it never assembles a store, a session and an environment variable of its own, and
  `ADAPTY_MIGRATION` is read here and nowhere else. Files within the module import each other
  directly, and a test may open any of them.
  The store replaces records atomically; the resolver checks the effective token fingerprint
  and reads the file only when no explicit ID is supplied. API URL is not part of the context.
  Its two error codes are stable, but the texts are per operation: a read, a write and a removal
  are fixed in three different places, so each says which failed and names the errno. The message
  never repeats the underlying one — it may quote the record, and the record carries a token
  fingerprint — so the original travels as `cause`.
  `migrations use` verifies access before saving; `current` resolves the selection locally;
  `unuse` removes it without authentication and without a session. Migration operations resolve
  once after input validation, using flag > environment > saved context; polling and mutations
  retain that captured ID. `create` saves by default, with `--no-select` to opt out; local save
  failures warn without failing creation. The SDK remains unaware of this local selection.
- `views/` — plain functions, value in, string out. `views/analytics/` turns the one answer shape of the
  analytics operations into the CSV (`segments.ts`), reading the fields from the answer itself, so a field the
  API adds is never dropped, and into the human table (`human.ts`, its table in `views/table.ts`): one row per group, total first, the main
  numbers that each operation names and one column per point; it says under the table when `--json` and `--csv`
  give more fields. `views/metrics.ts` prints the metrics tree and rows (table,
  CSV; the CSV `level` cell is `root` for the root row, the node's `level` or empty for a child) and the filter values.
  `views/flow-funnel.ts` prints the screen funnel (summary, steps, and the screens of a
  step that has more than one; split by an answer: what each segment bought, then each segment's users per step).
  `views/flow-answers.ts` prints the answers catalog (one row per question) and the answers report (one table per
  question).
- `output/` — plain functions for a command whose stdout is a file: stream bytes to stdout, send the
  `--json` error object to stderr, check the raw argv for a flag (`output/file-to-stdout.ts`).
- `commands/` — one class per command.

### The shape of a command

A command is one file for as long as it fits in one: `commands/apps/get.ts`. When it outgrows that,
it becomes a directory of three parts, and `test/cli/command-layout.test.ts` holds them apart:

```text
commands/migrations/status/
├── command.ts    # the class oclif runs
├── index.ts      # the door: `export { default } from './command.js';` and nothing else
└── lib/          # this command's own helpers, private to it
```

The door exists because the re-export under `src/commands` names a directory, and Node.js ESM
resolves a directory only through its `index.js`. Keeping the class out of it means one spelling for
"where does this command begin": `command.ts`, whether or not the directory has grown a `lib/`.

A `lib/` belongs to the command beside it, never to a topic: a helper two commands need is not a
helper any more, and moves to `cli/input` or `cli/views` (adapter) or to `sdk/adapty` (product).
Eslint blocks the import of a stranger's `lib/`; the layout test covers what a specifier pattern
cannot see.

### Command bases and imports

```text
base/
├── base-command.ts
├── session.ts
├── adapty/
│   ├── index.ts
│   ├── adapty-command.ts
│   ├── fonts-command.ts
│   ├── metrics-flags.ts
│   ├── migration-command.ts
│   ├── retention-action-command.ts
│   ├── retention-audience-command.ts
│   ├── retention-write-command.ts
│   ├── build.ts
│   ├── flags.ts
│   └── openSession.ts
├── attribution/
│   ├── index.ts
│   ├── attribution-command.ts
│   ├── build.ts
│   ├── flags.ts
│   └── openSession.ts
└── asa/
    ├── index.ts
    ├── asa-command.ts
    ├── build.ts
    ├── confirm.ts
    ├── flags.ts
    └── openSession.ts
```

A flag that only one product's commands take goes to that product's adapter,
`base/<product>/flags.ts`, and commands import it through the adapter's `index.ts`. `cli/input/`
keeps only what several products share, so a command never loads another product's sdk for a flag.

Commands that can run without authorization extend `BaseCommand`; it neither opens a session nor
requires a token. This includes `auth login`, `auth status`, `auth logout` and `auth revoke`.
They call `openSession()` and `build()` explicitly when needed. `build()` accepts a session without
a token, as required by login.

Commands that require Adapty authorization extend `AdaptyCommand`. It resolves the session during
`init()`, then checks the token when `this.session` or `this.adapty` is accessed. Parse and validate
input before that access so input errors take precedence over a missing token. Commands of the
attribution backend extend `AttributionCommand` (`this.attribution`) under the same rule, and those of the Apple
Search Ads service moved so far (`asa budget-advisor`) extend `AsaCommand` (`this.asa`).

Commands that work on the saved migration extend `MigrationCommand`, a file in the same adapter that
adds one lazy getter, `this.currentMigration`, over `AdaptyCommand`. Selection is one topic out of
ten, so it stays out of `AdaptyCommand`, where all 75 commands would pay for it.
The two commands that answer without credentials — `current` and `unuse` — stay on `BaseCommand`
and call `openCurrentMigration` themselves, as `auth logout` and `auth revoke` do for their cleanup.

`this.resolvedSession` exposes the same captured session without requiring a token, for local
input resolution before authentication. It does not build the SDK or make a network request.

Commands import the Adapty adapter through its public entry point:

```ts
import { AdaptyCommand, build, openSession } from '../../base/adapty/index.js';
```

`index.ts` contains explicit re-exports of the public API and session types. Files inside the module
import each other directly to avoid cycles through the entry point. Tests of internal helpers may
also import their implementation files directly.

The project uses Node.js ESM and TypeScript `nodenext`. Relative imports include the emitted `.js`
extension even in TypeScript source. Directory imports spell out `/index.js`: Node.js does not
resolve `../../base/adapty` to its index automatically. See
[Node.js: mandatory file extensions](https://nodejs.org/api/esm.html#mandatory-file-extensions).

### Exit codes

| Code | Meaning |
| --- | --- |
| 2 | usage — bad input (oclif's own parse errors too) |
| 3 | auth — no token, expired, or authorization refused |
| 4 | api — the server rejected a well-formed request |
| 5 | network — no whole answer came: the server was not reached, or the connection broke before the end of the answer body (a write can have gone through) |
| 6 | confirm — nothing was done: the action cannot be undone or takes an object away, and needs `--yes` (`migrations run`, `ab-tests start`, `stop`, `replace`, `archive`, `products push`, `product-prices set`, `product-offers push`, `flows versions restore` over a draft, `flows versions get --output` over a file, `flows draft update`, `flows layouts delete`, `hypotheses resolve`, `reresolve`, `fonts faces replace`, `virtual-currencies create`, `mappings upsert`, `mappings delete`, `profiles transactions create`, `flows archive`, `paywalls archive`, `placements delete`, `products delete`, `products store-products upsert`, `delete`, `segments delete`, `access-levels delete`, `retention-messaging messages retry`, `resubmit`, `discard-locale`, `discard-images`, `retention-messaging audiences create`, `update`, `delete`, `order`, `retention-messaging ab-tests start`, `stop`, the `stores` writes, also over a stored key with `--yes` and no `--replace`; the two mapping writes also with `--yes` and no `--expected-updated-at`) |
| 130 | cancelled — Ctrl+C (128 + SIGINT) |

### The `--json` contract

`run()` returns the data and `render()` prints it, so the return type *is* the JSON contract,
checked by the compiler: change a shape in the sdk and the command stops compiling instead of
quietly changing what users parse.

One exception: `fallbacks get` without `--output` writes the server's document to stdout itself and
`run()` returns `undefined`, so oclif prints nothing after it. The document is up to hundreds of
megabytes and the SDK needs the server's bytes unchanged, so it is streamed, never parsed into a value
`run()` could return. For the same reason the command overrides `logJson()`, which sends its `--json` error
object to stderr. Both halves, the streaming and the error, are plain functions in
`cli/output/file-to-stdout.ts`, for any command whose stdout is a file.

## Where a change goes

| Change | Place |
| --- | --- |
| New endpoint | a resource module in `sdk/adapty`, or in the product it belongs to (`sdk/attribution`, `sdk/asa`) |
| New rule ("X is required when Y") | next to the operation it constrains, in `sdk/adapty` |
| New command | `cli/commands/...` + a re-export in `src/commands/...` |
| New flag or argument | the command (or its `lib/flags.ts` for complex parsing); `cli/base/<product>/flags.ts` if shared within a product; `cli/input/<concern>.ts` if shared across products |
| New error kind | `sdk/core/errors.ts` + `cli/errors.ts` (the compiler insists) |
| Token and session file (`ADAPTY_TOKEN`, config dir) | `cli/base/session.ts` |
| Adapty base URL environment variable, region hosts | `cli/base/adapty/openSession.ts` |
| Region values (`ADAPTY_REGION`, `auth login --region`) | `cli/input/region.ts` |
| Attribution base URL environment variable | `cli/base/attribution/openSession.ts` |
| Apple Search Ads base URL environment variable (new stack) | `cli/base/asa/openSession.ts`, and its legacy copy in `lib/asa-client.ts` |
| `ADAPTY_MIGRATION`, or anything about the saved selection | `cli/context/migration/current.ts` |
| User-Agent of every client | `lib/client-from-config.ts` |
| `AI_AGENT` and the variables that name a coding agent | `cli/context/coding-agent.ts` |
| oclif hook (`command_not_found`, `init`) | `cli/hooks/<event>.ts` + `oclif.hooks` in `package.json` |

Shared input modules group declarations, private parsers and SDK parameter mapping by concern
(for example, `cli/input/pagination.ts`). Import each module directly; there is no barrel index.
Keep command-specific input local until another command needs it, and export only what consumers
use. Global flags belong to the base command; shared subsets stay composable objects.

## Migration state

The pre-sdk stack (`src/lib` + the commands written against it) is still there and still serves
most topics. The new stack serves `ab-tests`, `analytics`, `apps`, `asa budget-advisor`, `attribution`, `auth`, `cross-ab-tests`, `fallbacks`, `feedback`, `flows draft`, `flows duplicate`, `flows answers`, `flows funnel`, `flows layouts`, `flows metrics`, `flows publish`, `flows versions`, `fonts`, `hypotheses`, `migrations`,
`paywalls metrics`, `placements metrics`, `product-groups`, `product-offers`, `product-prices`, `products create|get|update|push|store-products`, `profiles`, `refund-saver`,
`skills`, `stores`, `virtual-currencies`, and the archive, restore and delete commands: `flows archive|restore`,
`paywalls archive|restore`, `placements delete`, `products delete`, `segments delete` and `access-levels delete`.

oclif discovers commands only under `src/commands`, so a migrated command keeps a one-line file
there re-exporting the real class from `src/cli/commands`.

Both stacks read and write the same session file — `{ "access_token", "user", "region" }`, mode
0600 — and `test/cli/legacy-compat.test.ts` holds that contract in both directions for as long as they
coexist. `region` (`us` or `eu`) is optional: `auth login` writes it, a file without it (written by an
older CLI) is a US session, and an older CLI ignores it. The old stack reads the token and the region
through the shared `loadSession` (`lib/auth.ts`), so both stacks resolve them, and fail on a damaged
file, the same way.

`auth revoke` now revokes the effective token (`ADAPTY_TOKEN` takes precedence), whereas the old
command targeted only the token in the file. It removes the stored session only if its token matches
the revoked one; a different stored token remains usable. With no effective token, it keeps the old
successful no-op and `{ "status": "not_authenticated" }` JSON result.

`auth/logout/` and `auth/revoke/` keep command classes in `command.ts` and local cleanup in
`lib/cleanup.ts`. Logout opens the session store and the migration context directly, so it can
remove malformed credentials and an orphaned selection without resolving a usable session. Revoke
removes the selection through `clearFor(token)` — only when its fingerprint matches the revoked
token, independently of the stored credentials; the comparison itself lives with the record. Both commands
attempt both cleanup operations; failures become exit 1 with `auth_cleanup_failed` and one line per
file that survived, naming why. Redaction is about foreign text, not about diagnostics: an error of
ours contributes its own message, a stranger's contributes its errno alone, and the original travels
as `cause` (`describeCleanupFailures` in `cli/errors.ts`). Revoke errors explicitly distinguish
successful server revocation from failed local cleanup. Credentials stay in the SDK session store;
migration cleanup belongs to the CLI.

The apps adapter runs the SDK's pure validation rules before requiring a token; `ab-tests create`, `update` and
`replace` follow the same order, before the read of the test and before the question. The SDK also keeps
its own validation so other adapters cannot bypass the rules.

### The old stack is frozen

Nothing new goes into `src/lib` or into a hand-written command. Two guards, because they catch
different mistakes:

- `test/architecture/frozen-legacy.test.ts` inventories both directories against a committed list.
  A new file in `src/lib`, or a file under `src/commands` that is neither on the list nor a
  re-export, fails the test. The lists are also the migration's remaining scope: a line leaves when
  the module is ported, and the test insists on that too, so they cannot drift into fiction.
- The eslint zone for `src/cli` names the only three modules it may still borrow — `output.js`,
  `app-url.js`, `client-from-config.js`. A fourth bridge means porting the helper into the sdk, or
  editing `eslint.config.mjs` on purpose. (`src/sdk` may not touch `src/lib` at all.)

## Tests

`test/` mirrors `src/`. Sdk tests use `sdk/core/testing.ts` and never touch the network or the
clock; cli tests run commands through oclif and assert on output and exit codes.
