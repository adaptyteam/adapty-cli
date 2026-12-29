import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { renderFavorites } from '../../views/favorites.js';

import type { Favorites } from '../../../sdk/adapty/index.js';

export default class FavoritesList extends AdaptyCommand {
    static override description = 'List the IDs of your favorite flows, paywalls, placements and A/B tests in an app. '
        + 'Favorites are personal: the items you starred in the dashboard, which other members do not see. '
        + 'A deleted or archived item stays in the list. '
        + 'For names, use --favorites of flows list, paywalls list, placements list, ab-tests list or cross-ab-tests list';

    static override examples = ['<%= config.bin %> favorites list --app UUID'];

    static override flags = { ...appIdFlag };

    async run(): Promise<Favorites> {
        const { flags } = await this.parse(FavoritesList);
        const favorites = await this.adapty.favorites.list(flags.app);

        this.render(favorites, renderFavorites);

        return favorites;
    }
}
