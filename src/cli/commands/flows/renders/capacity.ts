import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';

import type { RenderCapacity } from '../../../../sdk/adapty/index.js';

export default class FlowsRendersCapacity extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Check the native screenshot queue of agents, whether it takes orders, estimated wait and platform availability. '
        + 'One order renders one screen on both iOS and Android. Null means unknown. This check reserves no slot.';

    static override examples = ['<%= config.bin %> flows renders capacity FLOW_UUID --app APP_UUID --json'];
    static override flags = { ...appIdFlag };

    async run(): Promise<RenderCapacity> {
        const { args, flags } = await this.parse(FlowsRendersCapacity);
        const result = await this.adapty.flows.renders.capacity(flags.app, args.flow_id);

        this.render(result, ({ estimate, orders, platforms, queue }) => [
            `Queued: ${queue.queued ?? '?'}  Running: ${queue.running ?? '?'}  Blocked: ${queue.blocked ?? '?'}`,
            `Accepting orders: ${orders?.accepting ?? '?'}${orders?.code ? ` (${orders.code})` : ''}`,
            `Estimated wait: ${estimate.wait_seconds ?? '?'}s  Total: ${estimate.total_seconds ?? '?'}s`,
            ...Object.entries(platforms).map(([platform, info]) => `${platform} available: ${info.available ?? '?'}`),
        ].join('\n'));

        return result;
    }
}
