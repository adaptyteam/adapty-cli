import { Flags } from '@oclif/core';

import { ApiError } from '../../../../sdk/core/errors.js';
import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { readBodyFile } from '../../../input/json.js';

import type { RenderOrder } from '../../../../sdk/adapty/index.js';

// Raised before the render service is called: the order surely does not exist.
const NOTHING_ORDERED = new Set(['flow_lab_not_configured', 'flow_native_screenshot_transformer_unavailable']);

export default class FlowsRendersCreate extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Queue one native iOS and Android screenshot pair without saving or publishing. '
        + 'Uses the current config (draft first) unless --config-file is given. Keep the ID and resume with flows renders get. '
        + 'Each call costs a slot. Do not repeat if the response is lost. Renders the default layout only, on a 402x874 phone '
        + 'in the light theme: the first viewport, no scrolling. Android video is a poster.';

    static override examples = [
        '<%= config.bin %> flows renders create FLOW_UUID --app APP_UUID --screen scr_abc --json',
        '<%= config.bin %> flows renders create FLOW_UUID --app APP_UUID --screen scr_abc --config-file flow.json --locale fr',
    ];

    static override flags = {
        ...appIdFlag,
        'config-file': Flags.string({ description: 'Unsaved Builder config or flows config get --json output, not flows draft get (use - for stdin)' }),
        'locale': Flags.string({
            description: 'Two-letter code (en, de, pt), defaults to the flow locale. A locale the flow does not have renders '
                + 'the default language without a warning',
        }),
        'screen': Flags.string({ description: 'Screen ID in the flow', required: true }),
    };

    async run(): Promise<RenderOrder> {
        const { args, flags } = await this.parse(FlowsRendersCreate);
        const file = flags['config-file'];

        const source = file === undefined
            ? (await this.adapty.flows.config.get(flags.app, args.flow_id)).config
            : await readBodyFile(file);

        const config = file !== undefined && !Array.isArray(source.screens)
            && typeof source.config === 'object' && source.config !== null && !Array.isArray(source.config)
            ? source.config as Record<string, unknown>
            : source;

        const order = await this.adapty.flows.renders.create(
            flags.app, args.flow_id, config, flags.screen, flags.locale,
        ).catch((error: unknown) => {
            if (error instanceof ApiError && NOTHING_ORDERED.has(error.code ?? '')) {
                throw error;
            }

            throw withUnknownResult(error, 'The render may have been queued and has no ID to read. Do not order it again '
                + `automatically: check \`adapty flows renders capacity ${args.flow_id} --app ${flags.app}\` and ask the user `
                + 'before one new order.');
        });

        this.render(order, ({ id, position, status }) => [
            `${status}${position === null ? '' : ` (position ${position})`}`,
            `adapty flows renders get ${args.flow_id} ${id} --app ${flags.app} --wait`,
        ].join('\n'));

        return order;
    }
}
