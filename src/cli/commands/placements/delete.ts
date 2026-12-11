import { AdaptyCommand, placementIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { CACHE_NOTE, renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class PlacementsDelete extends AdaptyCommand {
    static override args = { ...placementIdArg };

    static override description = 'Delete a placement. The SDK stops '
        + 'returning it, so an app that requests it gets an error or its fallback; there is no restore. It asks first';

    static override examples = [
        '<%= config.bin %> placements delete --app UUID PLACEMENT_ID',
        '<%= config.bin %> placements delete --app UUID PLACEMENT_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(PlacementsDelete);

        await confirmAction({
            effect: `Delete placement ${args.placement_id}. The SDK stops returning it: an app that requests it by its developer ID `
                + `gets an error or its fallback. ${CACHE_NOTE} A deleted placement cannot be restored.`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const deletion = await this.adapty.placements.delete(flags.app, args.placement_id);

        this.render(deletion, renderDeletion('Deleted placement'));

        return deletion;
    }
}
