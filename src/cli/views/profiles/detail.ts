import { renderRecord } from '../record.js';
import { leftTable } from '../table.js';

import type { ProfileAnswer, ProfileEvent } from '../../../sdk/adapty/index.js';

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

export const renderProfile = (answer: ProfileAnswer): string => {
    const { events, ...profile } = answer.data;
    const hasAccessLevels = Object.values(profile.access_levels).some(levels => levels.length > 0);

    return [renderRecord(profile), ...(hasAccessLevels ? [] : ['No access levels.']), renderEvents(events)].join('\n\n');
};
