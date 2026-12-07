# Stores — Status, Keys, Notification URLs, Checks, Test Notifications

The `stores` topic connects one app to the App Store and Google Play: it shows the store connection and its next
missing step, writes the store keys, shows the notification URLs, checks the stored keys with Apple or Google, and
sends a test notification. Every command takes `--app` (the app UUID from `adapty apps list`) and prints the API
answer with `--json`. No answer holds a key: a key is a set mark and its IDs.

## Commands

| Command | Flags | Notes |
|---|---|---|
| `stores status` | `--app` | For each store: the bundle ID, the IDs of each key and whether it is set, the notification state and `next_step` (null when the store is connected). Start here. |
| `stores notification-urls` | `--app` | The App Store server notification URL and the Google Play push URL of the app. Set the App Store URL as both the Production Server URL and the Sandbox Server URL of App Store Server Notifications (Version 2) in App Store Connect. |
| `stores app-store set` | `--app`; at least one of `--apple-app-id`, `--in-app-purchase-key-file` (with `--in-app-purchase-issuer-id` and `--in-app-purchase-key-id`), `--shared-secret-file`, `--promotional-offers-key-file` (with `--promotional-offers-key-id`); `--replace`, `--yes` | Writes only the given settings. Adapty checks the In-App Purchase key with Apple (it needs the Apple bundle ID of the app) and the format of the shared secret and the promotional offers key; when a check fails, nothing is saved. Answers the status. |
| `stores app-store connect-key` | `--app`, `--key-file`, `--issuer-id`, `--key-id`; `--replace`, `--yes` | Writes the App Store Connect API key after an Apple check. Answers the status. |
| `stores app-store check` | `--app` | Checks the stored App Store keys: one row each for the In-App Purchase key, the App Store Connect API key, the shared secret and the promotional offers key. Writes nothing. |
| `stores app-store test-notification` | `--app` | Asks Apple to send a test App Store server notification. Answers `pending` with `test_notification_token` and `requested_at`, or `not_received` at once with the `cause`. Needs the In-App Purchase key. |
| `stores app-store test-result` | `--app`, `--token`, `--requested-at` | The result of the test: `received`, `pending` (read again later, for a few minutes after the request) or `not_received` with the `cause`. |
| `stores play-store set` | `--app`, `--service-account-key-file`; `--replace`, `--yes` | Writes the Google service account key after a Google check. Adapty creates a Pub/Sub topic and the Adapty push subscription in the project of the key; `play_store.notifications.topic` of the answer is the topic to paste into Play Console. `topic_source` says where it comes from: `push_subscription` (read from Google now) or `adapty_created` (a fallback: Google could not be read, so after a topic write it can be out of date). Needs the Google bundle ID of the app. |
| `stores play-store topic` | `--app`, `--topic`; `--yes` | Moves the Adapty push subscription of the app to a topic that you have (`projects/<project>/topics/<topic>`). Answers `topic` and `status`. |
| `stores play-store check` | `--app` | Checks the stored Google service account key. Writes nothing. |
| `stores play-store test-notification` | `--app` | Publishes a test message to the topic of the Adapty push subscription. Answers `pending` with `requested_at`, and a `note`. |
| `stores play-store test-result` | `--app`, `--requested-at` | The result of the test: `received`, `pending` or `not_received` with the `cause`. It proves the delivery from the topic to Adapty, not the Play Console setting: use the test button of Real-time developer notifications in Play Console for that. |

A check row has `setting`, `result` (`valid`, `not_valid`, `not_set` or `unavailable`: Apple or Google did not
answer, retry) and `detail`. The shared secret and the promotional offers key get a format check only. A check, a
test request and a test result exit 0 whatever the result: read `result` or `status` in `--json`.

```sh
adapty stores status --app APP_UUID --json
adapty stores app-store set --app APP_UUID --in-app-purchase-key-file AuthKey_ABC123DEFG.p8 --in-app-purchase-issuer-id ISSUER_UUID --in-app-purchase-key-id ABC123DEFG --yes
adapty stores notification-urls --app APP_UUID
adapty stores app-store test-notification --app APP_UUID --json
adapty stores app-store test-result --app APP_UUID --token TOKEN --requested-at 2026-12-01T10:00:00Z --json
adapty stores play-store set --app APP_UUID --service-account-key-file service-account.json --yes
adapty stores play-store test-notification --app APP_UUID --json
```

## Keys come from files

A key comes only from its file or from stdin (`-`), never from a flag value: a key on the command line stays in the
shell history and in the process list. A key given as a flag value (`--shared-secret=...`, or a key in place of the
path) is refused with exit 2 before any request, and the error does not print it. An unknown flag or an extra
argument of any `stores` command, also a word typed before the flags, is refused the same way: the error names the
flag or the command words, never a flag value or the argument. Only one key of a command can come
from stdin. Never print the content of a key file, and never pass it in an argument.

## Confirmation and replace

`app-store set`, `app-store connect-key`, `play-store set` and `play-store topic` ask before the write. With `--json`,
a pipe or the key on stdin (also at a terminal: stdin is used up by the key) nobody can answer: they ask nothing, send
nothing and exit 6 unless `--yes` is given; a replace then needs `--replace --yes`.

A write over a key that is stored already needs a separate yes to the replacement, as a replaced key cannot be
restored. In a terminal the CLI asks a second time and names the stored key (its key ID, the `private_key_id` of a
Google key, or that a shared secret is stored), also with `--yes`. With no terminal it sends nothing and exits 6 with
that text unless `--replace` and `--yes` are given. Show the text to the user and get a yes to the replacement before
you add `--replace`.

## Errors

Bad input exits 2 before anything is sent. A server refusal exits 4 with its error code and the setting it names in
`errors`; nothing of the write is saved:

- `store_key_rejected`: Apple or Google rejects the key.
- `store_setting_format_invalid`, `store_setting_empty`, `store_key_parts_missing`: the value does not fit its setting.
- `store_unavailable` (503): Apple or Google did not answer; retry.
- `store_key_already_set` (409): a key is stored and the write did not replace it.
- `store_bundle_id_missing`: set the bundle ID of that store first (`adapty apps update`).
- `store_key_not_set`: a test notification, a test result read or a topic write needs a key that is not stored.
- `google_pubsub_permission_denied`: the service account may not create the topic or the push subscription.
- `google_topic_not_found`, `google_topic_permission_denied`: the topic of `play-store topic` cannot be used.
- `google_push_subscription_not_set`: `play-store test-notification` needs the Adapty push subscription; write the
  Google key (or `play-store topic`) first.
- `google_publish_forbidden`: the service account may not publish the test message to the topic; give it the Pub/Sub
  Publisher role on the topic, then retry.
- `app_store_test_notification_token_invalid`: Apple refused the `--token` of `app-store test-result`; give the token
  that `app-store test-notification` answered.
- `store_settings_nothing_to_write`: the write named no setting.

A server that does not have the store routes yet answers 404: the CLI says that the server does not support the
`stores` commands yet (exit 4, `stores_not_supported`); use the Adapty dashboard.

## Edit rights

`status` and `notification-urls` need view rights. Every other command needs edit rights in the company that owns the
app, also the checks and the test notifications, as they call Apple or Google with the stored keys. An account that
can view the app but not change it gets 403 `edit_rights_required` (exit 3), and nothing changes.
