import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { renderLayouts } from '../../../views/flow-draft.js';

import type { FlowDraftLayout } from '../../../../sdk/adapty/index.js';

export default class FlowsLayoutsList extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'List the layouts of the draft of a flow (the live version when the flow has no draft), '
        + 'the default layout first: the name, platform, device, min width, size, default mark and id of each. --json '
        + 'gives the layouts as `flows draft get --json` has them';

    static override examples = [
        '<%= config.bin %> flows layouts list FLOW_UUID --app APP_UUID',
        '<%= config.bin %> flows layouts list FLOW_UUID --app APP_UUID --json',
    ];

    static override flags = { ...appIdFlag };

    async run(): Promise<FlowDraftLayout[]> {
        const { args, flags } = await this.parse(FlowsLayoutsList);

        const draft = await this.adapty.flows.draft.get(flags.app, args.flow_id);

        this.render(draft.layouts, renderLayouts);

        return draft.layouts;
    }
}
