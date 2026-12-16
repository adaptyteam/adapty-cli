import { Args } from '@oclif/core';

import { deleteLayoutRequest } from '../../../../sdk/adapty/index.js';
import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { withDraftWriteHints } from '../../../errors/flow-draft.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { uuidParser } from '../../../input/uuid.js';
import { deleteLayoutEffect, renderSavedDraft } from '../../../views/flow-draft.js';

import type { FlowDraftWrite } from '../../../../sdk/adapty/index.js';

export default class FlowsLayoutsDelete extends AdaptyCommand {
    static override args = {
        ...flowIdArg,
        layout_id: Args.string({
            description: 'Layout ID (UUID), as `flows layouts list` shows it',
            parse: uuidParser('Invalid layout ID format. Run `adapty flows layouts list FLOW_ID --app <app>` to find it.'),
            required: true,
        }),
    };

    static override description = 'Delete a layout and its screens from the draft of a flow, in one write that keeps every '
        + 'other layout. It asks first. On a flow with no draft the write makes one from the live version. Nothing is '
        + 'published';

    static override examples = [
        '<%= config.bin %> flows layouts delete FLOW_UUID LAYOUT_UUID --app APP_UUID',
        '<%= config.bin %> flows layouts delete FLOW_UUID LAYOUT_UUID --app APP_UUID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<FlowDraftWrite> {
        const { args, flags } = await this.parse(FlowsLayoutsDelete);

        const draft = await this.adapty.flows.draft.get(flags.app, args.flow_id);

        const body = deleteLayoutRequest(draft, args.layout_id);

        await confirmAction({
            effect: deleteLayoutEffect(draft, args.layout_id),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const read = `adapty flows layouts list ${args.flow_id} --app ${flags.app}`;

        const saved = await this.adapty.flows.draft.update(flags.app, args.flow_id, body).catch((error: unknown) => {
            throw withDraftWriteHints(error, { again: 'Run this command again: it reads the draft again and asks again.', read });
        });

        this.render(saved, renderSavedDraft);

        return saved;
    }
}
