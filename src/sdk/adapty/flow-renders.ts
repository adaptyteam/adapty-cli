import { ApiError } from '../core/errors.js';
import { pollUntil } from '../core/poll.js';
import { assertValid } from '../core/validation.js';

import type { Clock } from '../core/clock.js';
import type { Http } from '../core/http/index.js';
import type { WaitOptions } from '../core/poll.js';

export type RenderPlatform = 'android' | 'ios';
type Notice = { code: string; message: string };

export type RenderCapacity = {
    estimate: { run_seconds: number | null; total_seconds: number | null; wait_seconds: number | null };
    /** Whether the queue of agent orders takes a new one now, and the code it would refuse one with. */
    orders?: { accepting: boolean | null; code: string | null };
    platforms: Record<RenderPlatform, { available: boolean | null }>;
    queue: { blocked: boolean | null; queued: number | null; running: number | null };
};

type State = 'cancelled' | 'completed' | 'failed' | 'queued' | 'running';

export type RenderOrder = { id: string; position: number | null; status: State };
export type RenderResult = {
    id: string;
    platforms: Partial<Record<RenderPlatform, {
        error: Notice | null;
        image_url: string | null;
        sdk_version: string | null;
        status: 'captured' | 'missing' | 'pending' | 'technical';
        warnings: Notice[];
    }>>;
    status: State;
};

const path = (app: string, flow: string): string => `/apps/${app}/flows/${flow}/native-screenshots`;

const job = (app: string, flow: string, id: string): string => {
    // A Django signature can start with a dot and contains colons. Keep it in one path segment.
    const valid = /^\.?[\w:-]+$/.test(id) && id !== 'capacity';

    assertValid(valid ? [] : [{ message: 'Use the render ID returned by flows renders create.' }]);

    return `${path(app, flow)}/${id}`;
};

export const flowRenders = (http: Http, clock: Clock) => ({
    capacity: (app: string, flow: string) => http.get<RenderCapacity>(`${path(app, flow)}/capacity`),

    create: async (app: string, flow: string, config: Record<string, unknown>, screen: string, locale?: string) => {
        const order = await http.post<RenderOrder | null>(path(app, flow), {
            flow: config, locale, screen_id: screen,
        }, { idempotent: false });

        if (typeof order?.id !== 'string' || !order.id) {
            throw new ApiError({
                code: 'malformed_response',
                message: 'Missing render ID. The order may have gone through. Do not repeat automatically.',
                status: 202,
            });
        }

        return order;
    },

    get: async (app: string, flow: string, id: string, wait?: WaitOptions<RenderResult>) => {
        const url = job(app, flow, id);

        const read = async (): Promise<RenderResult> => {
            const result = await http.get<Partial<RenderResult> | null>(url);

            if (!result?.status || result.id !== id || !result.platforms) {
                throw new ApiError({ code: 'malformed_response', message: 'Incomplete render status.', status: 200 });
            }

            return result as RenderResult;
        };

        return wait === undefined
            ? read()
            : pollUntil({
                    clock,
                    done: result => result.status !== 'queued' && result.status !== 'running',
                    intervalMs: 3000,
                    read,
                }, wait);
    },

    image: async (app: string, flow: string, id: string, platform: RenderPlatform) => {
        const response = await http.stream(`${job(app, flow, id)}/image/${platform}`);
        const mediaType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();

        if (!mediaType || !['image/webp', 'image/png', 'image/jpeg'].includes(mediaType)) {
            await response.body.cancel();
            throw new ApiError({ code: 'malformed_response', message: 'Expected a native screenshot.', status: 200 });
        }

        const bytes = new Uint8Array(await new Response(response.body).arrayBuffer());

        if (!bytes.length) {
            throw new ApiError({ code: 'malformed_response', message: 'The screenshot was empty.', status: 200 });
        }

        return { bytes, mediaType };
    },
});
