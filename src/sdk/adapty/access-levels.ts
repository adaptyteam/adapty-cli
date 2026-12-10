import type { Deletion } from './deletion.js';
import type { Http } from '../core/http/index.js';

export type AccessLevel = {
    id: string;
    sdk_id: string;
    title: null | string;
};

/** Not paginated: this endpoint answers with a bare `items` list, and may omit it entirely. */
export type AccessLevelList = {
    items?: AccessLevel[];
};

/** The read `apps create` needs and the delete; the rest arrives with the access-levels commands. */
export const accessLevels = (http: Http) => ({
    /** The access level is deleted: a new one with the same SDK id brings it back. */
    delete: (appId: string, accessLevelId: string) => http.delete<Deletion>(`/apps/${appId}/access-levels/${accessLevelId}`),

    list: (appId: string) => http.get<AccessLevelList>(`/apps/${appId}/access-levels`),
});

export type AccessLevelsApi = ReturnType<typeof accessLevels>;
