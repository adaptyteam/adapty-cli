import { Flags } from '@oclif/core';

import { AdaptyCommand, flowIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { uuidParser } from '../../input/uuid.js';
import { copiedToAppLines, duplicatedLine } from '../../views/flow-versions.js';

import type { Flow, FlowCopyToApp } from '../../../sdk/adapty/index.js';

export default class FlowsDuplicate extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Copy a flow to a new flow "<name>_copy" with one unpublished draft: the content of '
        + '--version, else of the current version (the draft, else the live one). The source flow does not change. '
        + 'With --to-app, copy it to another app of the same company instead: a new unpublished flow with the source '
        + 'name and the content of the current version; the answer lists what to check before the publish';

    static override examples = [
        '<%= config.bin %> flows duplicate FLOW_UUID --app APP_UUID',
        '<%= config.bin %> flows duplicate FLOW_UUID --app APP_UUID --version VERSION_UUID',
        '<%= config.bin %> flows duplicate FLOW_UUID --app SOURCE_APP_UUID --to-app TARGET_APP_UUID',
    ];

    static override flags = {
        ...appIdFlag,
        'to-app': Flags.string({
            description: 'Copy the flow to this app (UUID), another app of the same company. The copy takes the current '
                + 'version, so --version is refused with it',
            exclusive: ['version'],
            parse: uuidParser('Invalid app ID format. Run `adapty apps list` to find your app ID.'),
        }),
        'version': Flags.string({
            description: 'The version to copy (UUID), as `flows versions list` shows it; the current version when omitted',
            exclusive: ['to-app'],
            parse: uuidParser('Invalid flow version ID format. Run `adapty flows versions list FLOW_ID --app <app>` to find it.'),
        }),
    };

    async run(): Promise<Flow | FlowCopyToApp> {
        const { args, flags } = await this.parse(FlowsDuplicate);

        if (flags['to-app'] !== undefined) {
            const copy = await this.adapty.flows.copyToApp(flags.app, args.flow_id, flags['to-app']);

            this.render(copy, copiedToAppLines);

            return copy;
        }

        const flow = await this.adapty.flows.duplicate(flags.app, args.flow_id, flags.version);

        this.render(flow, duplicatedLine);

        return flow;
    }
}
