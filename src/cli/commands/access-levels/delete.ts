import { AdaptyCommand } from '../../base/adapty/index.js';
import { accessLevelIdArg } from '../../input/access-level.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { CACHE_NOTE, renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class AccessLevelsDelete extends AdaptyCommand {
    static override args = { ...accessLevelIdArg };

    static override description = 'Delete an access level; a new access level with the same SDK ID brings it back. '
        + 'It asks first';

    static override examples = [
        '<%= config.bin %> access-levels delete --app UUID ACCESS_LEVEL_ID',
        '<%= config.bin %> access-levels delete --app UUID ACCESS_LEVEL_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(AccessLevelsDelete);

        await confirmAction({
            effect: `Delete access level ${args.access_level_id}. ${CACHE_NOTE} To bring it back, create an access level with the same SDK ID.`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const deletion = await this.adapty.accessLevels.delete(flags.app, args.access_level_id);

        this.render(deletion, renderDeletion('Deleted access level'));

        return deletion;
    }
}
