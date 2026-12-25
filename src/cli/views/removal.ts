import type { Deletion } from '../../sdk/adapty/index.js';

/**
 * Shared by the archive and delete commands of flows, paywalls, placements, products, segments, access levels and
 * profiles. Each command keeps its own question; the command reads nothing before it asks, so the question names the
 * object by its id.
 */

export const CACHE_NOTE = 'SDK answers can stay in caches for up to 20 minutes after it.';

/**
 * The server answers the archive of a paywall and each delete only with the id: `done` is "Archived paywall" or
 * "Deleted product".
 */
export const renderDeletion = (done: string) => (deletion: Deletion): string => `${done} ${deletion.id}.`;
