import { isSdkError } from '../../sdk/core/errors.js';
import { CliError, exitCode } from '../errors.js';

/**
 * A server without the store routes answers 404 with no error code of its own: that server does not support the
 * `stores` commands yet, which a person reads better than "not found". A 404 with a code keeps its own words.
 */
const unsupported = (error: unknown): CliError | undefined => {
    if (!isSdkError(error) || error.kind !== 'api' || error.status !== 404) {
        return undefined;
    }

    if (error.code !== undefined && !error.code.startsWith('http_')) {
        return undefined;
    }

    return new CliError(
        'This Adapty server does not support the stores commands yet. Nothing was read or written. '
        + 'Set the store settings in the Adapty dashboard, or retry after the server update.',
        exitCode.api,
        'stores_not_supported',
        { cause: error, json: { status: 404, status_code: 404 } },
    );
};

/** One store request, with the 404 of an older server in words. */
export const storesCall = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
        return await call();
    } catch (error) {
        throw unsupported(error) ?? error;
    }
};
