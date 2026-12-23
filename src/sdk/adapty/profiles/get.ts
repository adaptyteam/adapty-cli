import type { QueryParams } from '../../core/http/index.js';

/** What a profile read asks for. Each value is sent only when given: the server owns the defaults and the limits. */
export type GetProfileOptions = {
    /** The number of the newest events in the answer. */
    eventsLimit?: number | undefined;
    /** The personal data unmasked. */
    showPersonalData?: boolean | undefined;
};

export const getQuery = (options: GetProfileOptions): QueryParams => ({
    events_limit: options.eventsLimit,
    show_personal_data: options.showPersonalData,
});
