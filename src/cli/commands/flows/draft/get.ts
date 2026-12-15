import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { renderDraft } from '../../../views/flow-draft.js';

import type { FlowDraft } from '../../../../sdk/adapty/index.js';

export default class FlowsDraftGet extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Show the draft of a flow with every layout: the name, platform, device, min width, size '
        + 'and default mark of each layout. --json prints the whole draft (the shared config, the config of each layout, '
        + 'the remote configs and updated_at, the token of a write), as `flows draft update --file` takes it. '
        + 'Nothing changes';

    static override examples = [
        '<%= config.bin %> flows draft get FLOW_UUID --app APP_UUID',
        '<%= config.bin %> flows draft get FLOW_UUID --app APP_UUID --json > draft.json',
    ];

    static override flags = { ...appIdFlag };

    async run(): Promise<FlowDraft> {
        const { args, flags } = await this.parse(FlowsDraftGet);

        const draft = await this.adapty.flows.draft.get(flags.app, args.flow_id);

        this.render(draft, renderDraft);

        return draft;
    }
}
