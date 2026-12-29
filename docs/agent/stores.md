# Stores — Status, Keys, Checks, Test Notifications

The `stores` topic connects one app to the App Store and Google Play: it shows the store connection as the dashboard
does, with the notification URLs, writes the store keys, checks the stored keys with Apple or Google, and sends a test
notification. Every command takes `--app` (the app UUID from `adapty apps list`) and prints the API answer with
`--json`. No answer holds a key: a key is a set mark and its IDs.

## Commands

| Command | Flags | Notes |
|---|---|---|
| `stores status` | `--app` | For each store: the bundle ID, the IDs of each key and whether it is set, the valid mark of the shared secret and the Google key, and the notification state with its URL: `app_store.notifications.url` is the App Store server notification URL (set it as both the Production Server URL and the Sandbox Server URL of App Store Server Notifications, Version 2, in App Store Connect), `play_store.notifications.url` the Google Play push URL. `funnelfox_billing`: the FunnelFox Billing connection and the web checkout settings (see "FunnelFox Billing" below). It gives no next step: the setup order is in the agent skill. Start here. |
| `stores catalog` | `--app`, `--store` (`app_store` / `play_store` / `funnelfox-billing`), `--period` (the period of the product to link) | The products of the store to link, read from the store, all in one page; writes nothing. Link an item with `products store-products upsert`. |
| `stores funnelfox-billing set` | `--app`, `--template` (`express` / `wallet-first` / `tiles` / `classic`), `--app-return-url <url>` or `--no-app-return-url`; `--yes` | Writes the web checkout template and the "Back to the app" URL in one request: both are required, and the CLI never fills one in from the stored settings. |
| `stores app-store set` | `--app`; at least one of `--apple-app-id`, `--in-app-purchase-key-file` (with `--in-app-purchase-issuer-id` and `--in-app-purchase-key-id`), `--shared-secret-file`, `--promotional-offers-key-file` (with `--promotional-offers-key-id`), `--app-store-connect-key-file` (with `--app-store-connect-issuer-id` and `--app-store-connect-key-id`); `--replace`, `--yes` | Writes only the given settings, in one request. With no `--promotional-offers-key-file`, Adapty also saves the In-App Purchase key as the promotional offers key when the app has none or one with the same key ID; another promotional offers key is kept. Adapty checks the In-App Purchase key with Apple (it needs the Apple bundle ID of the app) and the format of the shared secret and the promotional offers key; when a check fails, nothing is saved. The App Store Connect API key is saved as the dashboard saves it, with no check with Apple. Answers the status and `written`: each place that the write saved or kept. |
| `stores app-store check` | `--app` | Checks the stored App Store keys: one row each for the In-App Purchase key, the shared secret and the promotional offers key. The App Store Connect API key has no check. Writes nothing. |
| `stores app-store test-notification` | `--app` | Asks Apple to send a test App Store server notification. Answers `pending` with `test_notification_token` and `requested_at`, or `not_received` at once with the `cause`. Needs the In-App Purchase key. |
| `stores app-store test-result` | `--app`, `--token`, `--requested-at` | The result of the test: `received`, `pending` (read again later, for a few minutes after the request) or `not_received` with the `cause`. |
| `stores play-store set` | `--app`, `--service-account-key-file`; `--replace`, `--yes` | Writes the Google service account key after a Google check. Then Adapty creates the Pub/Sub topic and the Adapty push subscription in the project of the key, as the dashboard does; `play_store.notifications.topic` of the answer is the topic to paste into Play Console, and `topic_created` says whether Adapty created it. When the service account may not create them, the key stays saved and `topic_created` is false. Needs the Google bundle ID of the app. |
| `stores play-store create-topic` | `--app`; `--yes` | Creates the Pub/Sub topic and the Adapty push subscription again, as the dashboard repeat create does: run it after the service account got the Pub/Sub rights. Answers the status with `topic_created`. |
| `stores play-store check` | `--app` | Checks the stored Google service account key. Writes nothing. |
| `stores play-store test-notification` | `--app` | Publishes a test message to the topic of the Adapty push subscription. Answers `pending` with `requested_at`, and a `note`. |
| `stores play-store test-result` | `--app`, `--requested-at` | The result of the test: `received`, `pending` or `not_received` with the `cause`. It proves the delivery from the topic to Adapty, not the Play Console setting: use the test button of Real-time developer notifications in Play Console for that. |

A check row has `setting`, `result` (`valid`, `not_valid`, `not_set` or `unavailable`: Apple or Google did not
answer, retry) and `detail`. The shared secret and the promotional offers key get a format check only. A check, a
test request and a test result exit 0 whatever the result: read `result` or `status` in `--json`.

```sh
adapty stores status --app APP_UUID --json
adapty stores app-store set --app APP_UUID --in-app-purchase-key-file AuthKey_ABC123DEFG.p8 --in-app-purchase-issuer-id ISSUER_UUID --in-app-purchase-key-id ABC123DEFG --yes
adapty stores app-store set --app APP_UUID --app-store-connect-key-file AuthKey_XYZ987WVUT.p8 --app-store-connect-issuer-id ISSUER_UUID --app-store-connect-key-id XYZ987WVUT --yes
adapty stores app-store test-notification --app APP_UUID --json
adapty stores app-store test-result --app APP_UUID --token TOKEN --requested-at 2026-12-01T10:00:00Z --json
adapty stores play-store set --app APP_UUID --service-account-key-file service-account.json --yes
adapty stores play-store test-notification --app APP_UUID --json
```

## FunnelFox Billing

`funnelfox_billing` of `stores status`: `connected`, the production and sandbox organization IDs,
`payment_provider_type`, `can_create_products` (false: a push and the sandbox copy of a link are refused with
`funnelfox_billing_key_missing`) and `checkout_settings` (`template`, `app_return_url`). The connection is made in the
Adapty Dashboard only (App settings → FunnelFox Billing): when `connected` is false, send the user there; never try to
connect it with the CLI.

In `stores catalog --store funnelfox-billing`, never link an item with `linked_in_other_app: true`: another app of the
same organization links it, and the server refuses it. `in_sandbox: false` is fine: Adapty copies it into the sandbox
on the link. To change one checkout setting with `stores funnelfox-billing set`, pass the other as `stores status`
shows it.

## One In-App Purchase key for both places

The server decides where the In-App Purchase key goes. A write with `--in-app-purchase-key-file` and no
`--promotional-offers-key-file` also saves the same key and key ID as the promotional offers key, in the same save,
when the app has no promotional offers key or one with the same key ID. When the app has another promotional offers
key, the write keeps it and saves only the In-App Purchase key. This never needs `--replace`. The answer names each
place in `written` (`setting`, `result` `saved` or `kept`, `key_id`, and `same_key_as: "in_app_purchase_key"` when the
place holds the In-App Purchase key); `--json` prints it as it came, and the text output gives one line for each row:

```text
In-App Purchase key: saved (key id ABC123DEFG)
Promotional offers key: saved, the same key as the In-App Purchase key (key id ABC123DEFG)
```

```text
In-App Purchase key: saved (key id ABC123DEFG)
Promotional offers key: kept (key id XYZ987WVUT)
```

Tell the user each place that was saved or kept. With `--promotional-offers-key-file`, each key goes to its own place.

## Keys come from files

A key comes only from its file or from stdin (`-`), never from a flag value: a key on the command line stays in the
shell history and in the process list. A key given as a flag value (`--shared-secret=...`, or a key in place of the
path) is refused with exit 2 before any request, and the error does not print it. An unknown flag or an extra
argument of any `stores` command, also a word typed before the flags, is refused the same way: the error names the
flag or the command words, never a flag value or the argument. Only one key of a command can come
from stdin. Never print the content of a key file, and never pass it in an argument.

## Confirmation and replace

`app-store set`, `play-store set`, `play-store create-topic` and `funnelfox-billing set` ask before the write. With `--json`, a pipe or the key
on stdin (also at a terminal: stdin is used up by the key) nobody can answer: they ask nothing, send nothing and exit
6 unless `--yes` is given.

The CLI reads nothing before a write: the server decides if the write replaces a stored key. Without `--replace` a
write over a stored key is refused with 409 `store_key_already_set`, and its text names each stored key (its key ID,
the `private_key_id` of a Google key, or that a shared secret is set); nothing changes. Then:

- In a terminal the CLI asks a second time, also with `--yes`: a warning that the stored key cannot be restored, and
  the server text. On a yes it sends the same write again as a replace.
- With no terminal (`--json`, a pipe, a key on stdin) it exits 6 `confirm_required` with the server text. Show the
  text to the user, get a yes to the replacement, then re-run with `--replace --yes`.

## Errors

Bad input exits 2 before anything is sent. A server refusal exits 4 with its error code and the setting it names in
`errors`; nothing of the write is saved:

- `store_key_rejected`: Apple or Google rejects the key.
- `store_setting_format_invalid`, `store_setting_empty`, `store_key_parts_missing`: the value does not fit its setting.
- `store_unavailable` (503): Apple or Google did not answer; retry.
- `store_key_already_set` (409): a key is stored and the write did not replace it; the CLI asks or exits 6 (see above).
- `store_bundle_id_missing`: set the bundle ID of that store first (`adapty apps update`).
- `store_key_not_set`: a test notification, a test result read or `play-store create-topic` needs a key that is not
  stored.
- `google_topic_create_failed`: Google refused `play-store create-topic`; the message gives the reason of Google and
  the key is not changed. Give the service account the Pub/Sub rights, then retry.
- `google_push_subscription_not_set`: `play-store test-notification` needs the Adapty push subscription; write the
  Google key (or run `play-store create-topic`) first.
- `google_publish_forbidden`: the service account may not publish the test message to the topic; give it the Pub/Sub
  Publisher role on the topic, then retry.
- `app_store_test_notification_token_invalid`: Apple refused the `--token` of `app-store test-result`; give the token
  that `app-store test-notification` answered.
- `store_settings_nothing_to_write`: the write named no setting.

## Edit rights

Every command but `status` and `catalog` needs edit rights in the company that owns the app, also the checks and the
test notifications, as they call Apple or Google with the stored keys. `status` and `catalog` need view rights. An account that can
view the app but not change it gets 403 `edit_rights_required` (exit 3), and nothing changes.
