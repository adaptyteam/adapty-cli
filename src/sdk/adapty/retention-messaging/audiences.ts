import type { RetentionAbTestStatus } from './ab-tests.js';
import type { RetentionMode } from './model.js';
import type { Issue } from '../../core/errors.js';
import type { Http } from '../../core/http/index.js';

export const segmentTemplates = ['free_trial', 'paying', 'new_users'] as const;

export type SegmentTemplate = { days: number; template: 'new_users' } | { template: 'free_trial' | 'paying' };

/** Both lists empty is every subscriber; a subscriber in any one of the segments or templates is in the audience. */
export type AudienceWho = {
    segmentIds: readonly string[];
    templates: readonly SegmentTemplate[];
};

export type RetentionAudience = {
    ab_test: null | {
        ab_test_id: string;
        leader_p2bb: null | number;
        leader_variant_id: null | string;
        name: string;
        status: RetentionAbTestStatus;
        variants_count: number;
    };
    audience_id: string;
    paused: boolean;
    segment_ids: string[];
    serves: { message_id: string; type: string };
    title: string;
    warnings: string[];
};

/** Audiences are top first. `enabled` false: the app is not on audiences, and every write is refused. */
export type RetentionAudienceList = {
    audiences: RetentionAudience[];
    enabled: boolean;
    messages: { live: boolean; message_id: string; name: string; products: string[]; state: string; type: string }[];
    products: { default_message_id: null | string; store_id: string; title: string }[];
    version: number;
};

export type RetentionAudienceListAnswer = { data: RetentionAudienceList };

export type RetentionAudienceCreatedAnswer = RetentionAudienceListAnswer & { audience_id: string };

/** The version is the one of the list that the user read: the server refuses a write over a newer list. */
export type AudienceWriteScope = { mode: RetentionMode; version: number };

export type CreateAudienceInput = AudienceWriteScope & {
    messageId: string;
    paused: boolean;
    title: string;
    who: AudienceWho;
};

/** Only the fields given change; `who` replaces the whole Who. */
export type AudienceChange = {
    messageId?: string | undefined;
    paused?: boolean | undefined;
    title?: string | undefined;
    who?: AudienceWho | undefined;
};

export const showToTypes = ['everyone', 'some', 'nobody'] as const;

/** Who sees a new message: an audience for everyone, one for some subscribers, or none yet. */
export type ShowTo = {
    listVersion?: number | undefined;
    segment?: readonly string[] | undefined;
    template?: readonly SegmentTemplate[] | undefined;
    type: (typeof showToTypes)[number];
};

export const isEveryone = (who: AudienceWho): boolean => who.segmentIds.length === 0 && who.templates.length === 0;

const whoBody = (who: AudienceWho) => ({
    segment_ids: who.segmentIds,
    ...(who.templates.length === 0 ? {} : { templates: who.templates }),
});

const serves = (messageId: string) => ({ message_id: messageId, type: 'message' });

export const validateAudienceChange = (change: AudienceChange): Issue[] =>
    (Object.values(change).every(value => value === undefined) ? [{ message: 'nothing to change: give a new title, message, pause or who the audience is for' }] : []);

/** `messageType` is the type in the create file: a default message has no audience. */
export const validateShowTo = (showTo: ShowTo, messageType: unknown): Issue[] => {
    const issues: Issue[] = [];
    const picks = [...showTo.segment ?? [], ...showTo.template ?? []];

    if (showTo.type !== 'nobody' && messageType === 'default') {
        issues.push({ message: 'a default message has no audience: leave it out', path: 'showTo' });
    }

    if (showTo.type !== 'nobody' && showTo.listVersion === undefined) {
        issues.push({
            fields: ['listVersion', 'showTo'],
            message: `{showTo} ${showTo.type} changes the audience list: give {listVersion}, the version of the list that you read`,
        });
    }

    if (showTo.type === 'some' && picks.length === 0) {
        issues.push({ fields: ['segment', 'showTo', 'template'], message: '{showTo} some needs at least one {segment} or {template}' });
    }

    if (showTo.type !== 'some' && picks.length > 0) {
        issues.push({ fields: ['segment', 'showTo', 'template'], message: '{segment} and {template} go only with {showTo} some' });
    }

    return issues;
};

export const showToBody = (showTo: ShowTo): Record<string, unknown> => ({
    type: showTo.type,
    ...(showTo.listVersion === undefined ? {} : { version: showTo.listVersion }),
    ...(showTo.type === 'some' ? whoBody({ segmentIds: showTo.segment ?? [], templates: showTo.template ?? [] }) : {}),
});

/** The audience list of one mode. Each write is sent once and answers with the whole list and its new version. */
export const retentionAudiences = (http: Http, base: (appId: string) => string) => {
    const audiencePath = (appId: string, audienceId: string): string => `${base(appId)}/audiences/${audienceId}`;

    return {
        list: (appId: string, mode: RetentionMode) =>
            http.get<RetentionAudienceListAnswer>(`${base(appId)}/audiences`, { query: { mode } }),

        create: (appId: string, { messageId, mode, paused, title, version, who }: CreateAudienceInput) =>
            http.post<RetentionAudienceCreatedAnswer>(`${base(appId)}/audiences`, {
                mode, paused, serves: serves(messageId), title, version, ...whoBody(who),
            }),

        update: (appId: string, audienceId: string, { mode, version }: AudienceWriteScope, change: AudienceChange) =>
            http.patch<RetentionAudienceListAnswer>(audiencePath(appId, audienceId), {
                mode,
                version,
                ...(change.title === undefined ? {} : { title: change.title }),
                ...(change.who === undefined ? {} : whoBody(change.who)),
                ...(change.messageId === undefined ? {} : { serves: serves(change.messageId) }),
                ...(change.paused === undefined ? {} : { paused: change.paused }),
            }),

        delete: (appId: string, audienceId: string, { mode, version }: AudienceWriteScope) =>
            http.delete<RetentionAudienceListAnswer>(audiencePath(appId, audienceId), { query: { mode, version } }),

        order: (appId: string, { mode, version }: AudienceWriteScope, audienceIds: readonly string[]) =>
            http.put<RetentionAudienceListAnswer>(`${base(appId)}/audiences/order`, { audience_ids: audienceIds, mode, version }),
    };
};
