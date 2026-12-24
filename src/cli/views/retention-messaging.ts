import { renderRecord } from './record.js';

/** The suggestion lists have no pages: every item a labelled block, `---` between them. */
export const renderItems = (answer: { data: readonly object[] }): string => (answer.data.length === 0
    ? 'No suggestions.'
    : answer.data.map(item => renderRecord(item)).join('\n---\n'));

/** What a write answers: one line that says what was done, then the message. */
export const renderWritten = (line: string) => (answer: { data: object }): string => `${line}\n${renderRecord(answer.data)}`;

/** The sentence that each question of the topic ends with: an agent shows the text and waits for a yes. */
export const ASK_THE_USER = 'Show this text to the user and wait for a clear yes before you re-run with --yes.';

const LOCALE_FORMAT = 'locale is an App Store Connect locale code, exact case. Most languages are the language code '
    + 'alone (ru, ja, it, ko, pl, sv); a region or a script is part of the code only when App Store Connect lists it (de-DE, '
    + 'pt-BR, en-GB, zh-Hant).';

const LOCALE_LIST = 'The full list:\n'
    + 'https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes';

/** The help paragraph on the locale of a localization: the server holds the list and refuses any other code. */
export const LOCALE_RULE = `${LOCALE_FORMAT} The server refuses any other code, and its error lists the supported codes. ${LOCALE_LIST}`;

/** The same paragraph for a discard, which leaves the message as it is when it has no edit in that locale. */
export const DISCARD_LOCALE_RULE = `${LOCALE_FORMAT} ${LOCALE_LIST}`;

/** The help paragraph on the way from a problem to the command that fixes it: the user chooses, never the CLI. */
export const CHOOSE_AN_ACTION = 'How to choose: read the message first (`messages get`). When a send failed (send_failed), '
    + '`messages retry` first. When Apple rejected a text or an image (rejected), the user chooses: `messages update` to correct '
    + 'the content, `messages resubmit` when the content is right, or `messages discard-locale` or `messages discard-images` to '
    + 'keep the live version. When a language waits for a rejected image (blocked_by_image), fix the image, not the text. After '
    + 'each action, read the message again before the next one.';

/** The help sentence on what a Live A/B test locks. */
export const LIVE_TEST_LOCK = 'While a Live A/B test uses the message, the change is refused (409 retention_ab_test_locked): stop the '
    + 'test first.';

/** The help paragraph that the four actions share: the question, the answer and a lost answer. */
export const ACTION_RULE = 'It asks first in both modes, sandbox and production (--yes; exit 6 when nobody can answer, exit 1 '
    + 'on no); a yes is for this one action on this one message. The answer is the message as it is now: when there was nothing '
    + 'to fix, nothing changes and it is no error, so compare the statuses before you report a result. The action is sent once. '
    + 'If its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: read the message, do not repeat. '
    + LIVE_TEST_LOCK;

/** The help paragraph on a write of the audience list, which each such command shares. */
export const AUDIENCE_WRITE_RULE = 'It asks first in both modes, sandbox and production (--yes; exit 6 when nobody can answer, exit 1 '
    + 'on no). --list-version is the version of the list that you read in `audiences list`. When the list changed after that read '
    + '(409 audience_list_version_conflict), nothing is written: read the list again, check the change against it and ask again. '
    + 'The answer is the whole list with its new version. The write is sent once; if its answer is lost (exit 5, or 4 on a 5xx), '
    + 'the result is unknown: read the list, do not repeat.';

/** The help paragraph on the variants of an A/B test, which its create and its update share. */
export const VARIANTS_RULE = '--variants is a JSON array. The first variant is the message that the audience serves now, and it cannot '
    + 'change. "message_id": null is the variant "Without this audience": its subscribers go on to the next audience that answers, '
    + 'or the default message; a variant with no "message_id" key is refused, never read as null. Each message is in the test '
    + 'once. The weights are whole percents that sum to 100; with no weight at all the split is even.';
