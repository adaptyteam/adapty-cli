/**
 * What the auth operations share: the shapes a successful login yields, and the name this client
 * gives itself. An input shape belongs to its operation, not here.
 */

import type { SessionUser } from '../../core/session.js';

/**
 * The user of the token answer, as the server sends it: `email` is null for an account with no email,
 * and absent from an older server. The one copy of this shape: a field the server adds later passes
 * through to the saved session without a change here.
 */
export type AuthUser = {
    email?: null | string;
    name: string;
};

export type IssuedToken = {
    accessToken: string;
    expiresInSec: number;
    /** The server user with no null email: the session holds an email only when there is one. */
    user: SessionUser;
};

/** The device flow identifies the client rather than authenticating it: there is no secret. */
export const CLIENT_ID = 'adapty-cli';
