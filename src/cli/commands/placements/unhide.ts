import { AdaptyCommand, placementIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { renderRecord } from '../../views/record.js';

import type { Placement } from '../../../sdk/adapty/index.js';

export default class PlacementsUnhide extends AdaptyCommand {
    static override args = { ...placementIdArg };

    static override description = 'Show a hidden placement again: it is back in the dashboard list, and an A/B test can start on it. '
        + 'It does not ask: it makes nothing unavailable';

    static override examples = ['<%= config.bin %> placements unhide --app UUID PLACEMENT_ID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<Placement> {
        const { args, flags } = await this.parse(PlacementsUnhide);
        const placement = await this.adapty.placements.setVisibility(flags.app, args.placement_id, false);

        this.log(`Placement "${placement.title}" is shown again.`);
        this.render(placement, renderRecord);

        return placement;
    }
}
