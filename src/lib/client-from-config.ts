import { detectCodingAgent } from '../cli/context/coding-agent.js';

import { ApiClient, REGION_API_URLS } from './api-client.js';
import { resolveLegacySession } from './auth.js';
import { AuthRequiredError } from './errors.js';

import type { Config } from '@oclif/core';

export function buildUserAgent(config: Config): string {
    const userAgent = `adapty-cli/${config.version} node/${process.version} ${process.platform}/${process.arch}`;
    const agent = detectCodingAgent(process.env);

    return agent === undefined ? userAgent : `${userAgent} agent/${agent}`;
}

export async function createAuthenticatedClient(config: Config): Promise<ApiClient> {
    const { region, token } = await resolveLegacySession(config);

    if (!token) {
        throw new AuthRequiredError();
    }

    return new ApiClient({
        // Apart from the override: ADAPTY_API_URL still wins, and its warning still compares with the US default
        regionBaseUrl: REGION_API_URLS[region],
        token,
        userAgent: buildUserAgent(config),
    });
}
