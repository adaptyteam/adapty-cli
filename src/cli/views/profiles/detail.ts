import { renderRecord } from '../record.js';
import { leftTable } from '../table.js';

import type { ProfileAccessLevels, ProfileAnswer, ProfileEvent } from '../../../sdk/adapty/index.js';

/**
 * One profile as text: its fields as labelled lines (a masked field, null, is left out), then the events as a table.
 * `--json` is the answer of the server as it is.
 */

const cell = (value: null | string | undefined): string => value ?? '';

const eventRow = (event: ProfileEvent): string[] =>
    [cell(event.created_at), cell(event.event_type), cell(event.vendor_product), cell(event.transaction_id)];

const renderEvents = (events: readonly ProfileEvent[]): string => (events.length === 0
    ? 'No events.'
    : `Events, newest first (${events.length}):\n${
        leftTable([['Created', 'Event', 'Product', 'Transaction ID'], ...events.map(event => eventRow(event))])}`);

const NO_ACCESS_LEVELS = 'No access levels.';

const hasAccessLevels = (levels: ProfileAccessLevels): boolean => Object.values(levels).some(list => list.length > 0);

/** The access levels alone, the answer to a write of one; an empty list is said in words. */
export const renderAccessLevels = (levels: ProfileAccessLevels): string =>
    (hasAccessLevels(levels) ? renderRecord(levels) : NO_ACCESS_LEVELS);

export const renderProfile = (answer: ProfileAnswer): string => {
    const { events, ...profile } = answer.data;

    return [renderRecord(profile), ...(hasAccessLevels(profile.access_levels) ? [] : [NO_ACCESS_LEVELS]), renderEvents(events)].join('\n\n');
};
