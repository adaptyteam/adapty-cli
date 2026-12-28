import { ApiError } from '../../sdk/core/errors.js';

/** The same refusal in other words: its code, status and server body stay, so --json keeps the server's `errors`. */
export const withMessage = (error: ApiError, message: string): ApiError => new ApiError({
    code: error.code,
    details: error.details,
    message,
    retryAfterMs: error.retryAfterMs,
    status: error.status,
});
