import { DEFAULT_ASA_API_URL } from '../../../sdk/asa/index.js';
import { regionNotSupported } from '../../errors.js';
import { loadSession } from '../session.js';

import type { ResolvedSession } from '../session.js';
import type { Config } from '@oclif/core';

/**
 * The Apple Search Ads service takes the Adapty developer token, so the token, its source, the store and the user are
 * the shared session as it is. Only the destination is this product's own: ADAPTY_ASA_API_URL, independent of
 * ADAPTY_API_URL, as for the asa commands of the old stack (`lib/asa-client.ts`).
 */
export const resolveAsaSession = async (config: Config): Promise<ResolvedSession> => {
    const shared = await loadSession(config);

    // The service has no EU host: an EU token must never reach the US one, whatever the override says
    if (shared.region === 'eu') {
        throw regionNotSupported('Apple Search Ads');
    }

    return { apiUrl: process.env.ADAPTY_ASA_API_URL ?? DEFAULT_ASA_API_URL, ...shared };
};

export const openSession = async (config: Config): Promise<ResolvedSession> => {
    const session = await resolveAsaSession(config);

    if (session.apiUrl !== DEFAULT_ASA_API_URL) {
        // oclif's warn() is silent under --json; the destination warning must remain visible.
        process.stderr.write(`Warning: Using non-default Apple Search Ads API URL: ${session.apiUrl}\n`);
    }

    return session;
};
