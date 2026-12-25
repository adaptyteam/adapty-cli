# Flow quiz answers: agent guide

How the users of a flow answered its quiz questions, as the Answers tab of the Adapty dashboard shows it, and how a
flow starts collecting the answers. The reads are `adapty flows answers catalog`, `adapty flows answers get` and
`adapty flows funnel get` with `--answer` / `--split-by-answer`; they change nothing. Turning collection on is a write
of the flow draft and a publish: ask the user first.

## Commands

| Command | Flags | What it answers |
|---------|-------|-----------------|
| `flows answers catalog <flow_id>` | `--app`; `--flow-version-id` | The questions of one version (the published one when omitted), in screen order: `fact_key`, `question_type`, `title`, `screen_caption`, `options` (`id`, `title`), `tracked` and `untracked_reason`, `reach`. Also `collect_answers` and `has_catalog` of the version. |
| `flows answers get <flow_id>` | `--app`, `--date-from`, `--date-to`, `--date-type purchase_date\|profile_install_date` (required); `--flow-version-id`, `--filter key=value[,value]`, `--answer <fact_key>=<value>[,<value>]`, `--timezone` | Per question: `reached`, `answered`, `defaulted`, `skipped`, `respondents`, `response_rate`, `reached_outcome`, `respondent_outcome`, `number_stats`; per answer (`options[]`): `answered`, `defaulted`, `share_of_respondents`, `outcome`. Also `entered`, `screens[]` and, with `--answer`, `baseline`. |
| `flows funnel get <flow_id>` | the funnel flags, plus `--answer` and `--split-by-answer <fact_key>` | The screen funnel of the users with these answers; with the split, the funnel of each answer (`fact_segments[]`, each with its `value` and `title`), what each segment bought (`outcome`) and the question itself (`group_by_question`). |

`--filter` takes the keys and values of `adapty flows funnel values` (platform, store, country, attribution, placement
audience, subscription state); the answers report and the funnel share them.

## Workflow

1. `adapty flows answers catalog FLOW --app APP --json`. Check `has_catalog`, `collect_answers` (it tells
   something only with `has_catalog: true`) and each question's `tracked`. If the flow collects nothing yet, see
   "Collecting answers" below; there is nothing to read until a version that collects is published and used.
2. Take each `fact_key` from the catalog of the version you read: the same `--flow-version-id`, or none for the
   published version. **Never build a key** (`flow_answer:<flow_id>:<question_id>` is how it looks, not a rule to rely
   on). The server refuses a key that is not a counted question of the version: see "Refusals". A question that users
   answered but the catalog does not list, and every question of a version without a catalog, has its key in
   `questions[].fact_key` of `flows answers get --json` without `--answer`.
3. `adapty flows answers get FLOW --app APP --date-from … --date-to … --date-type purchase_date --json`.
4. To compare groups: `--answer <fact_key>=<value>` narrows the report to the users with that answer ("among the
   users who chose X, how did they answer the rest, and did they buy"); `baseline` gives the same figures for all
   users. To see where each group leaves the flow: `flows funnel get … --split-by-answer <fact_key>`.

The values of `--answer`: an option `id` from the catalog for a choice, `true` or `false` for a toggle, a number as
text for a Number Picker (`34`, `12.5`, as the report's `options[].value` writes it). Several values of one question
are OR; several `--answer` flags are AND; the same key given twice keeps all its values. At most 10 questions.
Unlike a key, a value is not checked: one that nobody gave matches nobody, so a misspelled one gives zeros or, beside a
correct value, a count that is too low. Refused are only `__no_answer__` and `__all__` (`--answer` cannot ask for the
users without an answer), a value over 128 characters and more than 100 values of one question. A question whose id
contains `=` cannot be used with `--answer`: the key ends at the first `=`.

## Reading the numbers

- All counts are unique users (profiles) of the period: the users with a session of the version in the period
  (`purchase_date`), or the profiles installed in it (`profile_install_date`), after the filters. One population for
  every question; `entered` is its size and equals the funnel's entered for the same flags.
- `reached`: users who saw the question's screen, or answered (`reach_basis: "question"`: users who could see the
  question itself, for a question that can be hidden on its screen). The table says `Saw the screen N` or `Saw the
  question N` by `reach_basis`. `answered`: touched it. `defaulted`: left the
  default and moved on. A toggle's answers are `true` and `false` in `--json` and `--answer`; the tables show them as
  On and Off, as the dashboard does. `skipped = reached - answered - defaulted`. `respondents = answered + defaulted`;
  `response_rate = respondents / reached`.
- The answer counted is the user's latest answer to the question in that version, from any session, also one before
  the period. A default never replaces a real answer.
- Outcomes (`reached_outcome`, `respondent_outcome`, each answer's `outcome`, each funnel segment's `outcome`):
  `trials` new trials, `purchases` initial purchases net of refunds, `revenue` their gross revenue in USD, all of
  the version; `purchase_conversion` and `trial_conversion` are the users with one over `profiles`, in percent; `arpu =
  revenue / profiles`. They are exact totals of the group, never sums of the answers.
- A multi choice user counts in every chosen answer: shares can add up to more than 100%, and answer outcomes and
  funnel segments do not add up to the totals.
- `null` (`—` in the table) is a rate with nothing to divide, never 0.
- A funnel segment `__no_answer__` ("No answer" in the table) is the users with no answer to the split question,
  including a multi choice they emptied; the report counts an emptied multi choice as answered, so the two differ by
  those users.
- `screens[]` gives, per screen with questions, its exact `viewers` and `step_orders`, the steps at which the funnel of
  the same flags shows it (none or several is valid).
- A user who logs in to an existing account in the middle of the flow is two profiles, and a purchase after the login
  is not linked to the answers before it. Only a version published with collection on gets
  answers.

## Collecting answers

A flow collects answers only when its config says so, and only from the next published version on. A version
without a catalog (`has_catalog: false`) does not tell its questions, only the report lists those that were answered.
Which questions count:

- **The flow**: `analytics.collectAnswers: true` in the shared config. Absent, `false` or malformed is off: no question
  sends answers, and the catalog marks every question `flow_collection_off`.
- **A choice or toggle question** (a selectable group of a screen): counted by default when the flow collects.
  `analytics.track: false` on the group leaves it out (`disabled_by_author`); `analytics.title` is its title in the
  catalog (trimmed, at most 120 characters). The question id is the group's id; the answer ids are its options'
  `customId`s (Element ID in the Flow Builder).
- **A Number Picker** (element `type: "wheel-range-picker"`, also when `props.display` is `"stepper"`): the same keys in
  the element's `props.analytics` (`track`, `title`); the question id is `props.customId`.
- Text, email, phone, password and number fields and date or time pickers are not questions. A Number Picker with an
  empty `customId` is not a question either: it is missing from the catalog, not listed as untracked.

With the CLI, through the whole draft (every layout in one write):

1. `adapty flows draft get FLOW --app APP --json > draft.json`.
2. Set `shared_config.analytics.collectAnswers` to `true` (keep any other key of `shared_config.analytics`; when it
   is `null`, write `{"collectAnswers": true}`).
3. Per question, only where the default is not wanted: in **every** layout (`layouts[].config.screens[]`), set
   `selectableGroups[].analytics` (`{"track": false}`, or `{"title": "…"}`) for a choice or toggle group, and
   `elements.map.<element_id>.props.analytics` for a Number Picker. Keep a question's settings the same in every
   layout: the Flow Builder copies the default layout's on save, the CLI writes what you send. A question counts when
   any layout counts it.
4. `adapty flows draft update FLOW --app APP --file draft.json` (it asks first; pass `--yes` only after the user's yes).
5. `adapty flows publish FLOW --app APP` (it asks first, like the draft write; publishing changes what real users
   see). The publish runs on the server: wait until `adapty flows get FLOW --app APP` shows `published` (or
   `publication_failed`). Counting starts with this new version: the users of older versions have no answers.
6. `adapty flows answers catalog FLOW --app APP` (the published version): `collect_answers` must be on and each
   question `tracked`.

`untracked_reason` of a question that does not count:

| Reason | Meaning | Fix |
|--------|---------|-----|
| `flow_collection_off` | the flow does not collect answers | `analytics.collectAnswers: true`, publish |
| `disabled_by_author` | the question is switched off | remove `analytics.track: false` from it in every layout, publish |
| `ineligible_empty_ids` | an option of a choice question has no `customId` | give every option an Element ID, publish |
| `ineligible_duplicate_ids` | two options share an id, the group id is used on more than one screen, or two questions share an id | make the ids unique, publish |
| `ineligible_other` | an id longer than 128 characters; more than 100 options; an option id `__all__` or `__no_answer__` (reserved); a group the answers cannot be read from; a Number Picker that `flow_user_input` does not report | shorten or rename the ids, split the options, or rebuild the question, publish |

An untracked question is still listed in the report, with zeros; `--answer` and `--split-by-answer` refuse it.

## Refusals

Exit 4 with the server's text, the refused part named as the flag you typed:

- `profile_fact_key_not_of_flow`: a key of another flow, or not a flow answer key at all.
- `profile_fact_key_not_of_version`: a key of this flow whose question the version read does not have: it is not in the
  catalog of the version, and nobody answered it there. Take the key as step 2 of "Workflow" says. A question
  keeps its key across versions: after a publish that removed it, pass the `--flow-version-id` of an earlier version.
- `profile_fact_not_tracked`: the catalog has the question, but it is not counted in this version. Take another
  question, or see "Collecting answers" for the reason in `untracked_reason` and its fix.
- `profile_fact_not_groupable`: `--split-by-answer` with a number question.
- With two or more refused keys the code is `base_error`. In `--json` read `error.errors`: one entry per refused part,
  under `fact_filters.<i>.fact_key` (the i-th distinct question of your `--answer` flags, from 0) or `group_by_fact`.
  Never decide from `error_code` alone.
- The period, filters and version fail as for the funnel: no published version and no `--flow-version-id` (400), an
  unknown flow or a version of another flow (404).

## Rate limits

The answers and funnel routes have the limits of the analytics routes: 25 calls per 10 seconds per app, counted
together for `flows answers catalog` and `flows answers get`, and together for `flows funnel get` and `flows funnel
values`. A throttled call exits 4 (code `throttled`; the text says in how many seconds to call again, `retry_after_seconds` in
`--json` when the server sends it). Run the calls one after another, not in parallel, and do not put them in a retry
loop: wait the time it names, then run the command once more. `flows answers get` and `flows funnel get` are never
sent again by the CLI; `flows answers catalog` is tried up to 3 times before it fails.

## Output formats

`--csv` of `flows funnel get` is the server's file of the whole funnel and does not go with `--split-by-answer`
(exit 2). `flows answers get` has no `--csv`: `--json` has every field.

The split table of `flows funnel get --split-by-answer` shows, per step, the users who reached it and the drop rate
there, for all users and for each answer (two columns per answer, the label over them, cut at 20 characters). It grows
by one column group per answer, so a question with many answers makes a wide table: read `--json` (every segment's
`summary`, `steps` and `outcome`).
