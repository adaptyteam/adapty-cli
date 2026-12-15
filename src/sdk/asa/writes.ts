import type { Http, ShouldRetry } from '../core/http/index.js';

/** The answer of a write, and whether the server replayed it from an earlier call with the same key. */
export type WriteResult<T> = {
    answer: T;
    replayed: boolean;
};

/**
 * Every write of the service carries an `Idempotency-Key`, and the server keeps the answer under it for ten minutes:
 * a repeat with the same key and the same body gets the stored answer (`Idempotency-Replayed: true`) and writes
 * nothing, another body is `422 cli_idempotency_key_reuse`, a repeat while the first call runs is
 * `409 cli_idempotency_in_progress`. That is what makes the write safe to send again, so it is sent as idempotent:
 * the transport repeats it once, with the same key, after a network failure or a refusal that names a short wait.
 * `shouldRetry` narrows that for a write whose server failure is not safe to repeat.
 */
export const idempotentPost = async <T>(
    http: Http,
    path: string,
    body: unknown,
    key: string,
    shouldRetry?: ShouldRetry,
): Promise<WriteResult<T>> => {
    let replayed = false;

    const answer = await http.post<T>(path, body, {
        headers: { 'idempotency-key': key },
        idempotent: true,
        onResponse: (headers) => {
            replayed = headers.get('idempotency-replayed') === 'true';
        },
        shouldRetry,
    });

    return { answer, replayed };
};
