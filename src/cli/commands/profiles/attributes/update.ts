import { validateProfileAddress } from '../../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import {
    attributeFlags,
    attributeIdArg,
    attributeInput,
    profileAddress,
    profileAddressFlags,
} from '../../../input/profiles.js';
import { renderRecord } from '../../../views/record.js';

import type { ProfileAttributeAnswer } from '../../../../sdk/adapty/index.js';

export default class ProfilesAttributesUpdate extends AdaptyCommand {
    static override args = { ...attributeIdArg };

    static override description = 'Change the name and the value of a custom attribute of one profile; both are required. '
        + 'The profile by --profile or by --customer-user-id, exactly one of them. A new name gives the attribute a new '
        + 'ID: the answer has it';

    static override examples = [
        '<%= config.bin %> profiles attributes update ATTRIBUTE_UUID --app APP_UUID --customer-user-id user-42 '
        + '--name plan_source --value partner',
        '<%= config.bin %> profiles attributes update ATTRIBUTE_UUID --app APP_UUID --profile PROFILE_UUID '
        + '--name plan_origin --value partner --json',
    ];

    static override flags = { ...appIdFlag, ...profileAddressFlags, ...attributeFlags };

    async run(): Promise<ProfileAttributeAnswer> {
        const { args, flags } = await this.parse(ProfilesAttributesUpdate);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;
        const input = attributeInput(flags);

        const answer = await (profileId === undefined
            ? this.adapty.profiles.updateAttributeByCustomerUserId(flags.app, customerUserId, args.attribute_id, input)
            : this.adapty.profiles.updateAttribute(flags.app, profileId, args.attribute_id, input));

        this.render(answer, ({ data }) => renderRecord(data));

        return answer;
    }
}
