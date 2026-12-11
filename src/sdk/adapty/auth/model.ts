/**
 * What the auth operations share: the shapes a successful login yields, and the name this client
 * gives itself. An input shape belongs to its operation, not here.
 */

import type { SessionUser } from '../../core/session.js';

export type IssuedToken = {
    accessToken: string;
    expiresInSec: number;
    user: SessionUser;
};

/** The device flow identifies the client rather than authenticating it: there is no secret. */
export const CLIENT_ID = 'adapty-cli';
