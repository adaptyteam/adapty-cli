import { ApiError } from '../../core/errors.js';

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

const isRecordWith = (value: unknown, check: (fields: Fields) => boolean): boolean => isRecord(value) && check(value);

/** The least each answer must carry for a view and a caller to read it; the rest is passed on as it came. */
const SHAPES = {
    apply: (body: Fields) => typeof body.outcome === 'string'
        && isRecordWith(body.action, action => Array.isArray(action.legs))
        && isRecordWith(body.recommendation, isRecommendation)
        && Array.isArray(body.warnings),
    detail: (body: Fields) => isRecordWith(body.recommendation, isRecommendation) && Array.isArray(body.managed_by),
    dismiss: (body: Fields) => isRecommendation(body),
    journal: (body: Fields) => Array.isArray(body.data) && isRecordWith(body.meta, meta => isRecord(meta.pagination)),
    list: (body: Fields) => Array.isArray(body.data),
    summary: (body: Fields) => isRecord(body.headline) && isRecord(body.period) && Array.isArray(body.counts)
        && isRecord(body.company),
};

function isRecommendation(body: Fields): boolean {
    return typeof body.recommendation_id === 'string' && typeof body.status === 'string' && isRecord(body.card)
        && Array.isArray(body.variants);
}

export type AnswerKind = keyof typeof SHAPES;

const WRITES: ReadonlySet<AnswerKind> = new Set(['apply', 'dismiss']);

/**
 * The transport hands back whatever a success body parsed to: a cut-off JSON or a proxy page arrives as text. Passed
 * on, a view would print a success it cannot know and exit 0, so an answer without the fields of its kind is an error.
 * For a write it says that the outcome is unknown: the write may have been done.
 */
export const expectAnswer = async <T>(kind: AnswerKind, pending: Promise<unknown>): Promise<T> => {
    const body = await pending;

    if (isRecord(body) && SHAPES[kind](body)) {
        return body as T;
    }

    const outcome = WRITES.has(kind)
        ? 'Whether the change was made is unknown: read the recommendation again before anything else.'
        : 'Nothing was read.';

    throw new ApiError({
        code: 'malformed_response',
        details: body,
        message: 'The Apple Search Ads service answered with a success status but not with a whole answer, so it was cut '
            + `short or came from something in between. ${outcome}`,
        // The transport keeps the status of an error only; a success the answer cannot be read from has none to keep
        status: 200,
    });
};
