import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { favoriteArgs } from '../../input/favorites.js';
import { renderFavoriteMark } from '../../views/favorites.js';

import type { FavoriteMark } from '../../views/favorites.js';

export default class FavoritesRemove extends AdaptyCommand {
    static override args = { ...favoriteArgs };

    static override description = 'Remove a flow, a paywall, a placement or an A/B test from your favorites. '
        + 'The item itself stays. An item that is not a favorite is no error';

    static override examples = ['<%= config.bin %> favorites remove flow FLOW_ID --app UUID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<FavoriteMark> {
        const { args, flags } = await this.parse(FavoritesRemove);

        await this.adapty.favorites.remove(flags.app, args.type, args.object_id);

        const mark: FavoriteMark = { is_favorite: false, object_id: args.object_id, type: args.type };

        this.render(mark, renderFavoriteMark);

        return mark;
    }
}
