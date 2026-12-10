import { AdaptyCommand, flowIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { renderRecord } from '../../views/record.js';
import { CACHE_NOTE } from '../../views/removal.js';

import type { Flow } from '../../../sdk/adapty/index.js';

export default class FlowsArchive extends AdaptyCommand {
    static override args = { ...flowIdArg };

    static override description = 'Archive a flow; `flows restore` brings it back. It asks first';

    static override examples = [
        '<%= config.bin %> flows archive --app UUID FLOW_ID',
        '<%= config.bin %> flows archive --app UUID FLOW_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Flow> {
        const { args, flags } = await this.parse(FlowsArchive);

        await confirmAction({
            effect: `Archive flow ${args.flow_id}. ${CACHE_NOTE} Bring it back with \`adapty flows restore\`.`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const flow = await this.adapty.flows.archive(flags.app, args.flow_id);

        this.log(`Archived flow "${flow.name}".`);
        this.render(flow, renderRecord);

        return flow;
    }
}
