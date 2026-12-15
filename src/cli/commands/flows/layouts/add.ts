import { Flags } from '@oclif/core';

import { addLayoutRequest, layoutDevices, layoutPlatforms, layoutSizes, validateNewLayout } from '../../../../sdk/adapty/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { withDraftWriteHints } from '../../../errors/flow-draft.js';
import { appIdFlag } from '../../../input/app.js';
import { uuidParser } from '../../../input/uuid.js';
import { addedLayoutLine } from '../../../views/flow-draft.js';

import type { FlowDraftWrite, NewLayoutInput } from '../../../../sdk/adapty/index.js';

export default class FlowsLayoutsAdd extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Add a layout to the draft of a flow as a copy of the screens of the default layout '
        + '(or of --copy-of), in one write that keeps every other layout. On a flow whose only layout has no metadata, '
        + 'that layout becomes the Universal Phone layout, as in the Flow Builder. On a flow with no draft the write '
        + 'makes one from the live version. Nothing is published';

    static override examples = [
        '<%= config.bin %> flows layouts add FLOW_UUID --app APP_UUID --device tablet',
        '<%= config.bin %> flows layouts add FLOW_UUID --app APP_UUID --device tablet --platform ios --name iPad',
        '<%= config.bin %> flows layouts add FLOW_UUID --app APP_UUID --device custom --min-width 600',
    ];

    static override flags = {
        ...appIdFlag,
        'copy-of': Flags.string({
            description: 'The layout whose screens the new layout gets, as `flows layouts list` shows it; default: the '
                + 'default layout',
            parse: uuidParser('Invalid layout ID format. Run `adapty flows layouts list FLOW_ID --app <app>` to find it.'),
        }),
        'device': Flags.option({ description: 'The devices of the layout', options: layoutDevices, required: true })(),
        'min-width': Flags.integer({
            description: 'The smallest screen width of a custom layout, in points; required with --device custom',
            min: 0,
        }),
        'name': Flags.string({
            description: 'The name of the layout in the Flow Builder; default: the name that the Flow Builder gives, '
                + 'such as "Tablet", "iOS Tablet" or "Phone Large" ("Custom 600" for a custom layout)',
        }),
        'platform': Flags.option({ default: 'universal', description: 'The platform of the layout', options: layoutPlatforms })(),
        'size': Flags.option({ description: 'The size class of a phone or tablet layout', options: layoutSizes })(),
    };

    async run(): Promise<FlowDraftWrite> {
        const { args, flags } = await this.parse(FlowsLayoutsAdd);

        const input: NewLayoutInput = {
            copyOf: flags['copy-of'],
            device: flags.device,
            minWidth: flags['min-width'],
            name: flags.name,
            platform: flags.platform,
            size: flags.size,
        };

        assertValid(validateNewLayout(input));

        const draft = await this.adapty.flows.draft.get(flags.app, args.flow_id);

        const read = `adapty flows layouts list ${args.flow_id} --app ${flags.app}`;

        const saved = await this.adapty.flows.draft.update(flags.app, args.flow_id, addLayoutRequest(draft, input))
            .catch((error: unknown) => {
                throw withDraftWriteHints(error, { again: 'Run this command again: it reads the draft again.', read });
            });

        this.render(saved, addedLayoutLine);

        return saved;
    }
}
