import { validateProfileAddress } from '../../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { attributeFlags, attributeInput, profileAddress, profileAddressFlags } from '../../../input/profiles.js';
import { renderRecord } from '../../../views/record.js';

import type { ProfileAttributeAnswer } from '../../../../sdk/adapty/index.js';

export default class ProfilesAttributesCreate extends AdaptyCommand {
    static override description = 'Create a custom attribute of one profile; a name that the profile has already gets the '
        + 'new value. The profile by --profile or by --customer-user-id, exactly one of them. The answer has the '
        + 'attribute ID that `profiles attributes update` and `delete` take';

    static override examples = [
        '<%= config.bin %> profiles attributes create --app APP_UUID --customer-user-id user-42 --name plan_source --value promo',
        '<%= config.bin %> profiles attributes create --app APP_UUID --profile PROFILE_UUID --name score --value 42 --json',
    ];

    static override flags = { ...appIdFlag, ...profileAddressFlags, ...attributeFlags };

    async run(): Promise<ProfileAttributeAnswer> {
        const { flags } = await this.parse(ProfilesAttributesCreate);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;
        const input = attributeInput(flags);

        const answer = await (profileId === undefined
            ? this.adapty.profiles.createAttributeByCustomerUserId(flags.app, customerUserId, input)
            : this.adapty.profiles.createAttribute(flags.app, profileId, input));

        this.render(answer, ({ data }) => renderRecord(data));

        return answer;
    }
}
