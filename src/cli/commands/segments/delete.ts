import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { segmentIdArg } from '../../input/segment.js';
import { CACHE_NOTE, renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class SegmentsDelete extends AdaptyCommand {
    static override args = { ...segmentIdArg };

    static override description = 'Delete a segment and its audiences; its filters are deleted for good. There is no restore. '
        + 'It asks first';

    static override examples = [
        '<%= config.bin %> segments delete --app UUID SEGMENT_ID',
        '<%= config.bin %> segments delete --app UUID SEGMENT_ID --yes',
    ];

    static override flags = { ...appIdFlag, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(SegmentsDelete);

        await confirmAction({
            effect: `Delete segment ${args.segment_id} and its audiences. Its filters are deleted for good. ${CACHE_NOTE} `
                + 'A deleted segment cannot be restored.',
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const deletion = await this.adapty.segments.delete(flags.app, args.segment_id);

        this.render(deletion, renderDeletion('Deleted segment'));

        return deletion;
    }
}
