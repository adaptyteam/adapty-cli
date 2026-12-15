import { usageError } from '../errors.js';

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export const isUuid = (value: string): boolean => value.length === 36 && UUID_PATTERN.test(value);

/**
 * Checking the shape of a value is the parser's job, so a run() never starts with one. oclif turns
 * a *flag* parser's failure into exit 2 itself but passes an *arg* parser's error through, hence
 * the explicit code. The hint is per resource: `adapty apps list` only helps for an app id.
 */
export const uuidParser = (hint: string) => (input: string): Promise<string> => (isUuid(input)
    ? Promise.resolve(input)
    : Promise.reject(usageError(hint)));

/**
 * The same check, then one spelling: lower case. The path and body of a write are part of its idempotency record, so
 * a repeat must send the ids as the first call did, whoever typed them; a server id then equals the typed one.
 */
export const canonicalUuidParser = (hint: string) => async (input: string): Promise<string> => (
    await uuidParser(hint)(input)
).toLowerCase();
