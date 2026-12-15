import { defaultErrorParser } from '../core/http/index.js';

import type { ErrorParser } from '../core/http/index.js';

type ListedError = {
    apple_error_code?: unknown;
    apple_error_message?: unknown;
    error_code?: unknown;
    field_name?: unknown;
    input_ref?: unknown;
    message?: unknown;
    validation_error_code?: unknown;
    validation_error_message?: unknown;
};

type ValidationItem = { loc?: unknown; msg?: unknown };

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const codeOf = (item: ListedError): string | undefined =>
    text(item.error_code) ?? text(item.apple_error_code) ?? text(item.validation_error_code);

/** One item of the `errors[]` envelope: "field: reason (item N)", the reason falling back to its code. */
const describeItem = (item: ListedError): string => {
    const reason = text(item.message) ?? text(item.apple_error_message) ?? text(item.validation_error_message)
        ?? codeOf(item) ?? 'rejected';

    const position = typeof item.input_ref === 'number' ? ` (item ${item.input_ref + 1})` : '';
    const field = text(item.field_name);

    return `${field === undefined ? '' : `${field}: `}${reason}${position}`;
};

/** FastAPI's own 422: `detail` is a list of `{ loc: ['body', 'field'], msg }`. */
const describeValidation = (items: readonly unknown[]): string | undefined => {
    const parts: string[] = [];

    for (const item of items) {
        if (!isRecord(item)) {
            continue;
        }

        const { loc, msg } = item as ValidationItem;
        const message = text(msg);

        if (message === undefined) {
            continue;
        }

        const field = Array.isArray(loc) ? loc.slice(1).join('.') : '';

        parts.push(`${field === '' ? 'body' : field}: ${message}`);
    }

    return parts.length > 0 ? parts.join('; ') : undefined;
};

/**
 * How the Apple Search Ads service words a rejection. Its own errors come as `{ errors: [{ error_code, message,
 * field_name, input_ref, apple_error_code, ... }] }`: the code is the first item's, the message joins every item, so
 * a batch says which item failed and why. FastAPI's own answers are `{ detail: '...' }` or, for a malformed body,
 * `{ detail: [{ loc, msg }] }`. Anything else is read the default way.
 *
 * A 401 never gets here: the transport turns it into AuthRequiredError whatever the body says.
 */
export const asaErrorParser: ErrorParser = (status, body) => {
    if (!isRecord(body)) {
        return {};
    }

    const { detail, error, error_code: errorCode, errors } = body;

    if (Array.isArray(errors) && errors.length > 0) {
        const items = (errors as unknown[]).filter(isRecord) as ListedError[];
        const [first] = items;

        if (first !== undefined) {
            return { code: codeOf(first), message: items.map(item => describeItem(item)).join('; ') };
        }
    }

    if (text(errorCode) !== undefined) {
        return { code: text(errorCode), message: text(detail) ?? text(body.message) };
    }

    if (text(error) !== undefined) {
        return { code: text(error), message: text(detail) ?? text(body.message) };
    }

    if (Array.isArray(detail)) {
        return { message: describeValidation(detail) };
    }

    if (typeof detail === 'string') {
        return { message: detail };
    }

    return defaultErrorParser(status, body);
};
