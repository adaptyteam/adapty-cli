import { buildUserAgent } from '../../../lib/client-from-config.js';
import { createAsa } from '../../../sdk/asa/index.js';

import type { Asa } from '../../../sdk/asa/index.js';
import type { CommandContext } from '../base-command.js';
import type { ResolvedSession } from '../session.js';

/** Mirrors the Adapty build: one retry, announced on stderr. */
export const build = (session: ResolvedSession, context: CommandContext): Asa => createAsa({
    baseUrl: session.apiUrl,
    onRetry: ({ attempt, delayMs }) => {
        context.warn(`Request failed, retrying in ${delayMs / 1000}s (attempt ${attempt + 1})`);
    },
    signal: context.signal,
    token: session.token,
    userAgent: buildUserAgent(context.config),
});
