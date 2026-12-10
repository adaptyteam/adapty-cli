import { AdaptyCommand, flowIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { renderRecord } from '../../views/record.js';

import type { Flow } from '../../../sdk/adapty/index.js';

export default class FlowsRestore extends AdaptyCommand {
    static override args = { ...flowIdArg };

    static override description = 'Bring an archived flow back from the archive; a flow that was published keeps its published version. '
        + 'It does not ask: it makes nothing unavailable';

    static override examples = ['<%= config.bin %> flows restore --app UUID FLOW_ID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<Flow> {
        const { args, flags } = await this.parse(FlowsRestore);
        const flow = await this.adapty.flows.restore(flags.app, args.flow_id);

        this.log(`Restored flow "${flow.name}".`);
        this.render(flow, renderRecord);

        return flow;
    }
}
