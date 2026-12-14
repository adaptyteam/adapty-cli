import { renderRecord } from './record.js';

/** The suggestion lists have no pages: every item a labelled block, `---` between them. */
export const renderItems = (answer: { data: readonly object[] }): string => (answer.data.length === 0
    ? 'No suggestions.'
    : answer.data.map(item => renderRecord(item)).join('\n---\n'));

/** What a write answers: one line that says what was done, then the message. */
export const renderWritten = (line: string) => (answer: { data: object }): string => `${line}\n${renderRecord(answer.data)}`;

/** The sentence that each question of the topic ends with: an agent shows the text and waits for a yes. */
export const ASK_THE_USER = 'Show this text to the user and wait for a clear yes before you re-run with --yes.';

/** The help paragraph on the locale of a localization: the server holds the list and refuses any other code. */
export const LOCALE_RULE = 'locale is an App Store Connect locale code, exact case. Most languages are the language code '
    + 'alone (ru, ja, it, ko, pl, sv); a region or a script is part of the code only when App Store Connect lists it (de-DE, '
    + 'pt-BR, en-GB, zh-Hant). The server refuses any other code, and its error lists the supported codes. The full list:\n'
    + 'https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes';
