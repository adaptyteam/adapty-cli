import { validateProfileAddress } from '../../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { attributeIdArg, profileAddress, profileAddressFlags } from '../../../input/profiles.js';
import { attributeDeleteQuestion } from '../../../views/profiles/questions.js';
import { renderDeletion } from '../../../views/removal.js';

import type { Deletion } from '../../../../sdk/adapty/index.js';

export default class ProfilesAttributesDelete extends AdaptyCommand {
    static override args = { ...attributeIdArg };

    static override description = 'Delete a custom attribute of one profile. It asks first. The profile by --profile or by '
        + '--customer-user-id, exactly one of them. An attribute ID that the profile does not have is a success too';

    static override examples = [
        '<%= config.bin %> profiles attributes delete ATTRIBUTE_UUID --app APP_UUID --customer-user-id user-42',
        '<%= config.bin %> profiles attributes delete ATTRIBUTE_UUID --app APP_UUID --profile PROFILE_UUID --yes --json',
    ];

    static override flags = { ...appIdFlag, ...profileAddressFlags, ...yesFlag };

    async run(): Promise<Deletion> {
        const { args, flags } = await this.parse(ProfilesAttributesDelete);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        await confirmAction({
            effect: attributeDeleteQuestion(address, args.attribute_id),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;

        const deletion = await (profileId === undefined
            ? this.adapty.profiles.deleteAttributeByCustomerUserId(flags.app, customerUserId, args.attribute_id)
            : this.adapty.profiles.deleteAttribute(flags.app, profileId, args.attribute_id));

        this.render(deletion, renderDeletion('Deleted custom attribute'));

        return deletion;
    }
}
