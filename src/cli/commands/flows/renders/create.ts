import { Flags } from '@oclif/core';

import { ApiError, NetworkError } from '../../../../sdk/core/errors.js';
import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { CliError, toCliError } from '../../../errors.js';
import { appIdFlag } from '../../../input/app.js';
import { readBodyFile } from '../../../input/json.js';

import type { RenderOrder } from '../../../../sdk/adapty/index.js';

// Raised before Flow Lab is called: the order surely does not exist.
const NOTHING_ORDERED = new Set(['flow_lab_not_configured', 'flow_native_screenshot_transformer_unavailable']);

const orderFailure = (error: unknown): never => {
    const uncertain = error instanceof NetworkError
        || (error instanceof ApiError && error.status >= 500 && !NOTHING_ORDERED.has(error.code ?? ''));

    if (!uncertain) {
        throw error;
    }

    const failure = toCliError(error);

    if (!(failure instanceof CliError)) {
        throw failure;
    }

    const message = 'The render may have been queued. Do not order it again automatically.';

    throw new CliError(message, failure.exitCode, failure.code, { cause: error, json: { ...failure.json, message } });
};

export default class FlowsRendersCreate extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Queue one native iOS and Android screenshot pair without saving or publishing. '
        + 'Uses the current config (draft first) unless --config-file is given. Keep the ID and resume with flows renders get. '
        + 'Each call costs a slot. Do not repeat if the response is lost.';

    static override examples = [
        '<%= config.bin %> flows renders create FLOW_UUID --app APP_UUID --screen scr_abc --json',
        '<%= config.bin %> flows renders create FLOW_UUID --app APP_UUID --screen scr_abc --config-file flow.json --locale fr',
    ];

    static override flags = {
        ...appIdFlag,
        'config-file': Flags.string({ description: 'Unsaved Builder config or flows config get --json output (use - for stdin)' }),
        'locale': Flags.string({ description: 'Locale of the screenshot, defaults to the flow locale' }),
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
        ).catch(orderFailure);

        this.render(order, ({ id, position, status }) => [
            `${status}${position === null ? '' : ` (position ${position})`}`,
            `adapty flows renders get ${args.flow_id} ${id} --app ${flags.app} --wait`,
        ].join('\n'));

        return order;
    }
}
