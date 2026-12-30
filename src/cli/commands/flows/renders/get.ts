import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Flags } from '@oclif/core';

import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { CliError, errorCode, exitCode, toCliError, usageError } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { renderIdArg } from '../../../input/flow-renders.js';
import { timeoutFlag } from '../../../input/wait.js';

import type { RenderPlatform, RenderResult } from '../../../../sdk/adapty/index.js';

type Saved = { bytes: number; media_type: string; path: string; platform: RenderPlatform };
type Missed = { message: string; platform: RenderPlatform };

const PLATFORMS: RenderPlatform[] = ['ios', 'android'];

const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const writeError = (path: string, cause: unknown): CliError =>
    new CliError(`Could not create ${path} (${errorCode(cause) ?? 'unknown error'}).`, 1, 'write_failed', { cause });

export default class FlowsRendersGet extends AdaptyCommand {
    static override args = { ...flowIdArg, ...renderIdArg };
    static override description = 'Read native screenshots by ID. Exit 4 when the render failed or was cancelled. A wait timeout '
        + 'returns the last status with timed_out and exits 0: resume with the same ID, do not order again. Check each platform '
        + 'even when completed. With --output-dir, save the captured images of a finished render. '
        + 'A platform with status technical will not finish. PLATFORM_OFFLINE is an outage: keep the config, order again later. '
        + 'Any other code: do not order the same config again more than once, change it or tell the user the code and the '
        + 'render ID. Prices, periods and product titles are test data '
        + '(random USD prices, every product yearly, no trial or offer): do not judge or report them, and do not change '
        + 'products because of them.';

    static override examples = [
        '<%= config.bin %> flows renders get FLOW_UUID RENDER_ID --app APP_UUID --wait --timeout 1m --output-dir renders/home --json',
    ];

    static override flags = {
        ...appIdFlag,
        'output-dir': Flags.string({
            description: 'A new or empty folder. Once finished, save each captured image here as ios.<ext> and android.<ext>',
        }),
        'timeout': timeoutFlag,
        'wait': Flags.boolean({ description: 'Poll every 3s until completed, failed, cancelled or the deadline' }),
    };

    async run(): Promise<RenderResult & { files?: Saved[]; missing?: Missed[]; timed_out?: boolean }> {
        const { args, flags } = await this.parse(FlowsRendersGet);
        const dir = flags['output-dir'];
        const { renders } = this.adapty.flows;

        // A bad or used folder fails here, before the wait
        if (dir !== undefined) {
            try {
                await mkdir(dir, { recursive: true });
            } catch (error) {
                throw writeError(dir, error);
            }

            if ((await readdir(dir)).length > 0) {
                throw usageError(`${dir} is not empty. Use a new folder for each render.`);
            }
        }

        const result = await renders.get(flags.app, args.flow_id, args.render_id, flags.wait
            ? {
                    onPoll: ({ status }) => {
                        if (this.interactive) {
                            process.stderr.write(`${status}\n`);
                        }
                    },
                    signal: this.signal,
                    timeoutMs: flags.timeout,
                }
            : undefined);

        const finished = result.status !== 'queued' && result.status !== 'running';
        const files: Saved[] = [];
        const missing: Missed[] = [];

        if (dir !== undefined && finished) {
            const captured = PLATFORMS.filter(platform => result.platforms[platform]?.image_url);

            const downloads = await Promise.all(captured.map(platform =>
                renders.image(flags.app, args.flow_id, args.render_id, platform).then(
                    image => ({ image, platform }),
                    (error: unknown) => ({ error, platform }),
                )));

            for (const download of downloads) {
                const { platform } = download;

                if ('error' in download) {
                    missing.push({ message: toCliError(download.error).message, platform });
                    continue;
                }

                const { bytes, mediaType } = download.image;
                const path = join(dir, `${platform}.${extensions[mediaType]}`);

                try {
                    await writeFile(path, bytes, { flag: 'wx', mode: 0o600 });
                } catch (error) {
                    throw writeError(path, error);
                }

                files.push({ bytes: bytes.length, media_type: mediaType, path, platform });
            }
        }

        const timedOut = flags.wait && !finished;

        const output = {
            ...result,
            ...(dir === undefined ? {} : { files, missing }),
            ...(flags.wait ? { timed_out: timedOut } : {}),
        };

        this.render(output, ({ id, platforms, status }) => [
            `${status} ${id}`,
            ...Object.entries(platforms).flatMap(([platform, item]) => [
                `${platform}: ${item.status}${item.sdk_version ? ` (SDK ${item.sdk_version})` : ''}`,
                ...[item.error, ...item.warnings].flatMap(note => note ? [`  ${note.code}: ${note.message}`] : []),
            ]),
            ...files.map(file => `${file.path} (${file.media_type}, ${file.bytes} bytes)`),
            ...missing.map(miss => `${miss.platform}: image not saved (${miss.message}). Run get again into a new folder.`),
            ...timedOut ? [`Timed out while ${status}. Run get again later with the same ID. Do not order a new render.`] : [],
        ].join('\n'));

        if (missing.length > 0 || result.status === 'failed' || result.status === 'cancelled') {
            process.exitCode = exitCode.api;
        }

        return output;
    }
}
