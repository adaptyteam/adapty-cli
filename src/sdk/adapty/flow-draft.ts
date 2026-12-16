import { ApiError } from '../core/errors.js';
import { assertValid } from '../core/validation.js';

import type { Issue } from '../core/errors.js';
import type { Http } from '../core/http/index.js';

/**
 * The draft of a flow with every layout: the shared content, each layout with its metadata and its screens, the
 * remote configs and one token. A write is the whole draft: each stored layout is in `layouts` or in
 * `deleted_layout_ids`, and the server refuses a write that leaves one out. The server owns every layout rule
 * (one default, one layout for each platform, device and size, the same screens in each layout), so this module
 * checks only what a command builds itself.
 */

export const layoutPlatforms = ['universal', 'ios', 'android'] as const;
export const layoutDevices = ['phone', 'tablet', 'custom'] as const;
export const layoutSizes = ['small', 'large'] as const;

export type FlowLayoutPlatform = (typeof layoutPlatforms)[number];
export type FlowLayoutDevice = (typeof layoutDevices)[number];
export type FlowLayoutSize = (typeof layoutSizes)[number];

/** The metadata of a layout. A key that the server does not name is kept as it is, so a write sends it back. */
export type FlowLayoutBreakpoint = {
    [key: string]: unknown;
    device: FlowLayoutDevice;
    /** The smallest screen width of a `custom` layout, in points; null for a phone or tablet layout. */
    minWidth?: null | number;
    name: string;
    platform: FlowLayoutPlatform;
    size?: FlowLayoutSize | null;
};

export type FlowDraftLayout = {
    /** Null on a flow whose only layout has no metadata (a flow of the old builder). */
    breakpoint: FlowLayoutBreakpoint | null;
    /** The builder config of the layout: its screens and their meta, with no breakpoint in it. */
    config: Record<string, unknown>;
    flow_version_layout_id: string;
    is_default: boolean;
    /** Read only: the last content change of the layout in milliseconds. */
    updated_at: number;
};

export type FlowDraftRemoteConfig = {
    data: string;
    locale: string;
};

/** The draft read. `updated_at` is the token of the whole draft: a write sends it as `expected_updated_at`. */
export type FlowDraft = {
    flow_version_id: string;
    /** Every layout of the version, the default one first. */
    layouts: FlowDraftLayout[];
    remote_configs: FlowDraftRemoteConfig[];
    shared_config: Record<string, unknown>;
    /** `live` when the flow has no draft: the first write makes one from the live version. */
    state: 'draft' | 'live';
    updated_at: number;
    version: number;
};

/** The saved draft, and the id that each layout has now by the id that the write sent (new ids after a fork). */
export type FlowDraftWrite = FlowDraft & {
    layout_id_map: Record<string, string>;
};

export type FlowDraftWriteLayout = {
    breakpoint?: FlowLayoutBreakpoint;
    config?: Record<string, unknown>;
    /** A new layout only: the id of a layout of the same write whose config the new layout gets. */
    copy_of?: string;
    flow_version_layout_id?: string;
    is_default: boolean;
};

export type FlowDraftWriteRequest = {
    deleted_layout_ids: string[];
    expected_updated_at: number;
    layouts: FlowDraftWriteLayout[];
    remote_configs: FlowDraftRemoteConfig[];
    shared_config: Record<string, unknown>;
};

/** One problem of a draft check, with the layout it names (null for the whole draft). */
export type FlowDraftIssue = {
    code: null | string;
    layout: null | { id: null | string; index: null | number; name: null | string };
    message: string;
    path?: null | string;
};

/** The draft check stores nothing: `valid` is true exactly when the draft would save and publish. */
export type FlowDraftValidation = {
    issues: FlowDraftIssue[];
    valid: boolean;
    warnings: FlowDraftIssue[];
};

export type NewLayoutInput = {
    /** The layout whose screens the new one gets; the default layout when not given. */
    copyOf?: string | undefined;
    device: FlowLayoutDevice;
    minWidth?: number | undefined;
    name?: string | undefined;
    platform: FlowLayoutPlatform;
    size?: FlowLayoutSize | undefined;
};

/** The keys of a draft read that a write does not take: the server refuses a key it does not know. */
const READ_ONLY_KEYS = new Set(['flow_version_id', 'layout_id_map', 'state', 'updated_at', 'version']);

const PLATFORM_NAMES: Readonly<Record<FlowLayoutPlatform, string>> = { android: 'Android ', ios: 'iOS ', universal: '' };
const DEVICE_NAMES: Readonly<Record<FlowLayoutDevice, string>> = { custom: 'Custom', phone: 'Phone', tablet: 'Tablet' };
const SIZE_NAMES: Readonly<Record<FlowLayoutSize, string>> = { large: 'Large', small: 'Small' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const malformed = (answer: unknown, message: string): ApiError =>
    new ApiError({ code: 'malformed_response', details: answer, message, status: 200 });

const isLayout = (value: unknown): value is FlowDraftLayout => isRecord(value)
    && typeof value.flow_version_layout_id === 'string'
    && typeof value.is_default === 'boolean'
    && isRecord(value.config)
    && (value.breakpoint === null || isRecord(value.breakpoint));

const missingDraftFields = (answer: Record<string, unknown>): string[] => [
    ...(Number.isInteger(answer.updated_at) ? [] : ['updated_at']),
    ...(isRecord(answer.shared_config) ? [] : ['shared_config']),
    ...(Array.isArray(answer.layouts) && answer.layouts.every(layout => isLayout(layout)) ? [] : ['layouts']),
    ...(Array.isArray(answer.remote_configs) ? [] : ['remote_configs']),
];

const isDraft = (answer: Record<string, unknown>): answer is FlowDraft => missingDraftFields(answer).length === 0;

const isDraftWrite = (answer: Record<string, unknown>): answer is FlowDraftWrite =>
    isRecord(answer.layout_id_map) && isDraft(answer);

/**
 * A command writes back what it read, so a draft answer that is not the whole draft (a proxy page, a server
 * without the draft route) is `malformed_response` that names the missing fields, never read as an empty list.
 */
const draftAnswer = async (pending: Promise<unknown>): Promise<FlowDraft> => {
    const answer = await pending;

    if (!isRecord(answer)) {
        throw malformed(answer, 'The flow draft answer is not a JSON object.');
    }

    if (!isDraft(answer)) {
        throw malformed(answer, `The flow draft answer has no valid ${missingDraftFields(answer).join(', ')}.`);
    }

    return answer;
};

/** A write answer that is not the saved draft: the write may or may not be done. */
const draftWriteAnswer = async (pending: Promise<unknown>): Promise<FlowDraftWrite> => {
    const answer = await pending;

    if (!isRecord(answer) || !isDraftWrite(answer)) {
        throw malformed(answer, 'The flow draft write answer is not the saved draft; read the draft before you write again.');
    }

    return answer;
};

/** The default layout of a draft: the server keeps exactly one. */
const defaultLayout = (draft: FlowDraft): FlowDraftLayout | undefined =>
    draft.layouts.find(layout => layout.is_default);

/**
 * The name of a new layout when none is given, as the Flow Builder names a layout that it adds: "Tablet", "iOS Tablet",
 * "Android Phone Large". The Flow Builder asks for the name of a custom layout; here it is "Custom 600".
 */
export const layoutName = (input: Pick<NewLayoutInput, 'device' | 'minWidth' | 'platform' | 'size'>): string => {
    const device = input.device === 'custom' ? `${DEVICE_NAMES.custom} ${input.minWidth ?? ''}`.trimEnd() : DEVICE_NAMES[input.device];

    return `${PLATFORM_NAMES[input.platform]}${device}${input.size === undefined ? '' : ` ${SIZE_NAMES[input.size]}`}`;
};

/** The metadata rules of the server, so that a wrong flag is refused before the read. */
export const validateNewLayout = (input: NewLayoutInput): Issue[] => [
    ...(input.device === 'custom' && input.minWidth === undefined
        ? [{ message: 'A custom layout needs {minWidth}.', fields: ['minWidth'] }]
        : []),
    ...(input.device !== 'custom' && input.minWidth !== undefined
        ? [{ message: 'Only a custom layout takes {minWidth}.', fields: ['minWidth'] }]
        : []),
    ...(input.minWidth !== undefined && input.minWidth < 0 ? [{ message: 'Must be 0 or more.', path: 'minWidth' }] : []),
    ...(input.device === 'custom' && input.size !== undefined ? [{ message: 'A custom layout takes no {size}.', fields: ['size'] }] : []),
    ...(input.name?.trim() === '' ? [{ message: 'Must not be blank.', path: 'name' }] : []),
];

const newBreakpoint = (input: NewLayoutInput): FlowLayoutBreakpoint => ({
    device: input.device,
    ...(input.minWidth === undefined ? {} : { minWidth: input.minWidth }),
    name: input.name ?? layoutName(input),
    platform: input.platform,
    ...(input.size === undefined ? {} : { size: input.size }),
});

/** A layout as read, as a write sends it back: no read-only token, no metadata key when it has none. */
const writtenLayout = (layout: FlowDraftLayout): FlowDraftWriteLayout => ({
    ...(layout.breakpoint === null ? {} : { breakpoint: layout.breakpoint }),
    config: layout.config,
    flow_version_layout_id: layout.flow_version_layout_id,
    is_default: layout.is_default,
});

const wholeDraft = (draft: FlowDraft, layouts: FlowDraftWriteLayout[], deleted: string[]): FlowDraftWriteRequest => ({
    deleted_layout_ids: deleted,
    expected_updated_at: draft.updated_at,
    layouts,
    remote_configs: draft.remote_configs,
    shared_config: draft.shared_config,
});

/** A layout id that the draft does not have, as a problem of the input field `path` (none: the argument). */
const unknownLayout = (draft: FlowDraft, layoutId: string, path?: string): Issue[] =>
    (draft.layouts.some(layout => layout.flow_version_layout_id === layoutId)
        ? []
        : [{ message: `No layout ${layoutId} in the draft (version ${draft.version}).`, path }]);

/**
 * The write that adds one layout: every layout as read, and the new one as a copy of `copyOf` (the default layout
 * when not given) with its metadata. The server copies the screens; on a flow whose layouts have no metadata it
 * gives the default layout the Universal Phone metadata, as the Flow Builder does.
 */
export const addLayoutRequest = (draft: FlowDraft, input: NewLayoutInput): FlowDraftWriteRequest => {
    const source = input.copyOf ?? defaultLayout(draft)?.flow_version_layout_id;

    if (source === undefined) {
        throw malformed(draft, 'The flow draft answer has no default layout.');
    }

    assertValid([...validateNewLayout(input), ...unknownLayout(draft, source, 'copyOf')]);

    const added: FlowDraftWriteLayout = { breakpoint: newBreakpoint(input), copy_of: source, is_default: false };

    return wholeDraft(draft, [...draft.layouts.map(layout => writtenLayout(layout)), added], []);
};

/** The write that deletes one layout: every other layout as read, and the id in `deleted_layout_ids`. */
export const deleteLayoutRequest = (draft: FlowDraft, layoutId: string): FlowDraftWriteRequest => {
    assertValid(unknownLayout(draft, layoutId));

    return wholeDraft(
        draft,
        draft.layouts.filter(layout => layout.flow_version_layout_id !== layoutId).map(layout => writtenLayout(layout)),
        [layoutId],
    );
};

const withoutKeys = (record: Record<string, unknown>, keys: ReadonlySet<string>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(record).filter(([key]) => !keys.has(key)));

const LAYOUT_READ_ONLY_KEYS = new Set(['updated_at']);

/** A layout of a draft file without its read-only token; anything else goes as it is, for the server to refuse. */
const writableLayout = (layout: unknown): unknown =>
    (isRecord(layout) ? withoutKeys(layout, LAYOUT_READ_ONLY_KEYS) : layout);

/** The token of a draft file: `expected_updated_at` of a write body, else `updated_at` of a draft read. */
const fileToken = (file: Record<string, unknown>): unknown => file.expected_updated_at ?? file.updated_at;

/** The file holds no token, so the write could not say which draft it replaces. */
const validateDraftFile = (file: Record<string, unknown>): Issue[] => (Number.isInteger(fileToken(file))
    ? []
    : [{ message: 'The draft file has no updated_at: write the output of `flows draft get --json` to it and edit that.' }]);

/**
 * The body of a write from a draft file: the output of `flows draft get --json` (or of `draft update --json`)
 * with its edits. Its `updated_at` becomes `expected_updated_at`, the read-only keys go, and a file with no
 * `deleted_layout_ids` deletes nothing. Every other key goes as it is: the server checks the draft and refuses
 * a key it does not know.
 */
export const draftWriteRequest = (file: Record<string, unknown>): Record<string, unknown> => {
    assertValid(validateDraftFile(file));

    const body = withoutKeys(file, READ_ONLY_KEYS);

    return {
        ...body,
        deleted_layout_ids: body.deleted_layout_ids ?? [],
        expected_updated_at: fileToken(file),
        ...(Array.isArray(body.layouts) ? { layouts: body.layouts.map(writableLayout) } : {}),
    };
};

/**
 * The draft routes of one flow. The write is never retried: a second one after a lost answer is a 409 at best.
 * The check is a POST that stores nothing, so it is retried like a read.
 */
export const flowDraft = (http: Http, base: (appId: string, flowId: string) => string) => ({
    get: (appId: string, flowId: string) => draftAnswer(http.get(`${base(appId, flowId)}/draft`)),

    /** An answer that is not the saved draft is `malformed_response`: the write may or may not be done. */
    update: (appId: string, flowId: string, body: FlowDraftWriteRequest | Record<string, unknown>) =>
        draftWriteAnswer(http.put(`${base(appId, flowId)}/draft`, body, { idempotent: false })),

    validate: (appId: string, flowId: string, body: FlowDraftWriteRequest | Record<string, unknown>) =>
        http.post<FlowDraftValidation>(`${base(appId, flowId)}/draft/validate`, body, { idempotent: true }),
});
