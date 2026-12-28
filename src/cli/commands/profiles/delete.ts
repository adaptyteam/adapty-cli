import { validateProfileAddress } from '../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { confirmAction, yesFlag } from '../../input/confirm.js';
import { profileAddress, profileAddressFlags } from '../../input/profiles.js';
import { profileDeleteQuestion } from '../../views/profiles/questions.js';
import { renderDeletion } from '../../views/removal.js';

import type { Deletion } from '../../../sdk/adapty/index.js';

export default class ProfilesDelete extends AdaptyCommand {
    static override description = 'Delete one profile and erase its data, for example on a GDPR request. It cannot be '
        + 'undone, so it asks first. The profile by --profile or by --customer-user-id, exactly one of them. If the app '
        + 'of this user keeps running with the same profile, the profile can become active again without its old data';

    static override examples = [
        '<%= config.bin %> profiles delete --app APP_UUID --customer-user-id user-42',
        '<%= config.bin %> profiles delete --app APP_UUID --profile PROFILE_UUID --yes --json',
    ];

    static override flags = { ...appIdFlag, ...profileAddressFlags, ...yesFlag };

    async run(): Promise<Deletion> {
        const { flags } = await this.parse(ProfilesDelete);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        await confirmAction({
            effect: profileDeleteQuestion(address),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;

        const deletion = await (profileId === undefined
            ? this.adapty.profiles.deleteByCustomerUserId(flags.app, customerUserId)
            : this.adapty.profiles.delete(flags.app, profileId));

        this.render(deletion, renderDeletion('Deleted profile'));

        return deletion;
    }
}
