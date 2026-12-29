import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { favoriteArgs } from '../../input/favorites.js';
import { renderFavoriteMark } from '../../views/favorites.js';

import type { FavoriteMark } from '../../views/favorites.js';

export default class FavoritesAdd extends AdaptyCommand {
    static override args = { ...favoriteArgs };

    static override description = 'Add a flow, a paywall, a placement or an A/B test to your favorites. '
        + 'Only you see the mark, and the item itself does not change. A favorite stays one';

    static override examples = [
        '<%= config.bin %> favorites add flow FLOW_ID --app UUID',
        '<%= config.bin %> favorites add ab_test AB_TEST_ID --app UUID',
    ];

    static override flags = { ...appIdFlag };

    async run(): Promise<FavoriteMark> {
        const { args, flags } = await this.parse(FavoritesAdd);

        await this.adapty.favorites.add(flags.app, args.type, args.object_id);

        const mark: FavoriteMark = { is_favorite: true, object_id: args.object_id, type: args.type };

        this.render(mark, renderFavoriteMark);

        return mark;
    }
}
