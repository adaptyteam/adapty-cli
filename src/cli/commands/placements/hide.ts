import { AdaptyCommand, placementIdArg } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { renderRecord } from '../../views/record.js';

import type { Placement } from '../../../sdk/adapty/index.js';

export default class PlacementsHide extends AdaptyCommand {
    static override args = { ...placementIdArg };

    static override description = 'Hide a placement: the dashboard leaves it out of the placements list by default, and a new A/B test '
        + 'on it is refused. The app still gets it; `placements unhide` shows it again. It asks first';

    static override examples = [
        '<%= config.bin %> placements hide --app UUID PLACEMENT_ID',
        '<%= config.bin %> placements hide --app UUID PLACEMENT_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Placement> {
        const { args, flags } = await this.parse(PlacementsHide);

        await confirmAction({
            effect: `Hide placement ${args.placement_id}. The dashboard leaves it out of the placements list by default, and `
                + 'a new A/B test on it is refused (`placement_is_hidden`). The app still gets the placement, and its audiences '
                + 'and running A/B tests stay. Show it again with `adapty placements unhide`.',
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const placement = await this.adapty.placements.setVisibility(flags.app, args.placement_id, true);

        this.log(`Hid placement "${placement.title}". The app still gets it; a new A/B test on it is refused until \`adapty placements unhide\`.`);
        this.render(placement, renderRecord);

        return placement;
    }
}
