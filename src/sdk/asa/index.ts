import { ApiError, NetworkError } from '../core/errors.js';
import { createHttp, defaultRetryPolicy } from '../core/http/index.js';

import { budgetAdvisor } from './budget-advisor/index.js';
import { asaErrorParser } from './errors.js';

import type { Clock } from '../core/clock.js';
import type { RetryAttempt, RetryPolicy, ShouldRetry } from '../core/http/index.js';

export * from './budget-advisor/index.js';
export { asaErrorParser } from './errors.js';
export type { WriteResult } from './writes.js';

/** Exported because the adapter compares the resolved URL with it and warns when they differ. */
export const DEFAULT_ASA_API_URL = 'https://api-asa-admin.adapty.io/api/v1/cli';

/**
 * Narrower than HttpOptions on purpose, like AdaptyOptions: the error parser, the retry rule and the path style are
 * product knowledge, not something an adapter should override.
 */
export type AsaOptions = {
    baseUrl?: string | undefined;
    clock?: Clock | undefined;
    fetch?: typeof globalThis.fetch | undefined;
    onRetry?: ((info: RetryAttempt) => void) | undefined;
    signal?: AbortSignal | undefined;
    /** The Adapty developer token: the service scopes every call to its company. */
    token?: string | undefined;
    /** Comes from the adapter, so server logs can tell the CLI from an MCP server. */
    userAgent?: string | undefined;
};

/** The longest wait the service may ask for that is still sat out; a longer one reaches the caller as an error. */
const MAX_RETRY_AFTER_MS = 60_000;

/**
 * One more attempt, as the asa commands of the old stack make: after a network failure, or after a 429 or 503 that
 * names a wait of at most a minute. A cooldown (`cli_cooldown_active`, minutes to hours) is never sat out.
 */
const retryPolicy: RetryPolicy = { ...defaultRetryPolicy, attempts: 2 };

const shouldRetry: ShouldRetry = (error) => {
    if (error instanceof NetworkError) {
        return {};
    }

    if (
        error instanceof ApiError
        && (error.status === 429 || error.status === 503)
        && error.code !== 'cli_cooldown_active'
        && error.retryAfterMs !== undefined
        && error.retryAfterMs <= MAX_RETRY_AFTER_MS
    ) {
        return { delayMs: error.retryAfterMs };
    }

    return false;
};

/**
 * A write of the budget advisor: its 503 may come after Apple took a budget (an answer lost, a deadline), and the 5xx
 * releases the key, so a repeat would run the write again unseen. It is never repeated on its own, whatever wait a
 * proxy names; the person reads the card first. A network failure and a 429 are repeated as above.
 */
const shouldRetryAdvisorWrite: ShouldRetry = (error, attempt) =>
    error instanceof ApiError && error.status === 503 ? false : shouldRetry(error, attempt);

/** The assembly point of the Apple Search Ads service: one transport, the resources on top of it. */
export const createAsa = (options: AsaOptions = {}) => {
    const http = createHttp({
        baseUrl: options.baseUrl ?? DEFAULT_ASA_API_URL,
        clock: options.clock,
        fetch: options.fetch,
        headers: options.userAgent === undefined ? undefined : { 'user-agent': options.userAgent },
        onRetry: options.onRetry,
        parseError: asaErrorParser,
        retry: retryPolicy,
        shouldRetry,
        signal: options.signal,
        token: options.token,
    });

    return { budgetAdvisor: budgetAdvisor(http, shouldRetryAdvisorWrite) };
};

export type Asa = ReturnType<typeof createAsa>;
