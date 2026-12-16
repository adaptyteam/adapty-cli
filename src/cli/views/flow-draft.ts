import type { FlowDraft, FlowDraftLayout, FlowDraftWrite } from '../../sdk/adapty/index.js';

/**
 * The draft of a flow as text: one row for each layout with its metadata and its id, the default layout first.
 * The configs are long: `--json` has them.
 */

const HEADER = ['Name', 'Platform', 'Device', 'Min width', 'Size', 'Default', 'Layout ID'];
const NONE = '—';

/** Every column left-aligned: the cells are words and ids. */
const leftTable = (rows: readonly string[][]): string => {
    const widths = HEADER.map((_, column) => Math.max(...rows.map(row => row[column]?.length ?? 0)));

    return rows.map(row => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ').trimEnd()).join('\n');
};

const cell = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : NONE);

const layoutRow = (layout: FlowDraftLayout): string[] => {
    const { breakpoint } = layout;

    return [
        breakpoint === null ? '(no metadata)' : cell(breakpoint.name),
        cell(breakpoint?.platform),
        cell(breakpoint?.device),
        cell(breakpoint?.minWidth),
        cell(breakpoint?.size),
        layout.is_default ? 'yes' : '',
        layout.flow_version_layout_id,
    ];
};

export const renderLayouts = (layouts: readonly FlowDraftLayout[]): string =>
    leftTable([HEADER, ...layouts.map(layout => layoutRow(layout))]);

const versionLine = (draft: FlowDraft): string => (draft.state === 'draft'
    ? `Draft, version ${draft.version} (${draft.flow_version_id}), updated_at ${draft.updated_at}.`
    : `No draft: the live version ${draft.version} (${draft.flow_version_id}), updated_at ${draft.updated_at}. `
        + 'The first write makes a draft from it.');

export const renderDraft = (draft: FlowDraft): string => [
    versionLine(draft),
    '',
    renderLayouts(draft.layouts),
    '',
    '--json prints the whole draft (the shared config, the config of each layout and the remote configs); '
    + 'edit that output and send it with `flows draft update --file`.',
].join('\n');

/** The ids that changed: a write on a live flow makes a draft, and each layout of the draft has a new id. */
const movedIds = (write: FlowDraftWrite): string[] =>
    Object.entries(write.layout_id_map).filter(([sent, saved]) => sent !== saved).map(([sent, saved]) => `  ${sent} -> ${saved}`);

export const renderSavedDraft = (write: FlowDraftWrite): string => {
    const moved = movedIds(write);

    return [
        `Saved the draft, version ${write.version} (${write.flow_version_id}), updated_at ${write.updated_at}. Nothing is published.`,
        '',
        renderLayouts(write.layouts),
        ...(moved.length === 0 ? [] : ['', 'The write made a new draft from the live version; the layouts have new ids:', ...moved]),
    ].join('\n');
};

const layoutLabel = (layout: FlowDraftLayout): string =>
    `'${layout.breakpoint?.name ?? '(no metadata)'}' (${layout.flow_version_layout_id})`;

/** What a delete does, before its question. */
export const deleteLayoutEffect = (draft: FlowDraft, layoutId: string): string => {
    const layout = draft.layouts.find(item => item.flow_version_layout_id === layoutId);
    const label = layout === undefined ? layoutId : layoutLabel(layout);

    return `Delete the layout ${label} and its screens from the draft of the flow. `
        + (draft.state === 'live' ? 'The flow has no draft: the write makes one from the live version. ' : '')
        + 'Nothing is published.';
};

const ids = (value: unknown): string[] =>
    (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/** What a draft write from a file does, before its question. */
export const updateDraftEffect = (path: string, body: Record<string, unknown>): string => {
    const layouts = Array.isArray(body.layouts) ? body.layouts.length : 0;
    const remoteConfigs = Array.isArray(body.remote_configs) ? body.remote_configs.length : 0;
    const deleted = ids(body.deleted_layout_ids);

    return `Replace the draft of the flow with ${path}: ${layouts} layout(s), ${remoteConfigs} remote config(s)`
        + `${deleted.length === 0 ? '' : `, and delete ${deleted.join(', ')}`}. `
        + 'A stored remote config that the file leaves out is deleted. '
        + 'A flow with no draft gets a new one from the live version. Nothing is published.';
};

/** The new layout is the one that the write did not name: it has no entry in `layout_id_map`. */
export const addedLayoutLine = (write: FlowDraftWrite): string => {
    const named = new Set(Object.values(write.layout_id_map));
    const added = write.layouts.find(layout => !named.has(layout.flow_version_layout_id));

    return added === undefined ? renderSavedDraft(write) : `Added the layout ${layoutLabel(added)}.\n\n${renderSavedDraft(write)}`;
};
