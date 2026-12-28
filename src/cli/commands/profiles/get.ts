import { Flags } from '@oclif/core';

import { validateProfileAddress } from '../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { profileAddress, profileAddressFlags, showPersonalData, showPersonalDataFlag } from '../../input/profiles.js';
import { renderProfile } from '../../views/profiles/detail.js';

import type { ProfileAnswer } from '../../../sdk/adapty/index.js';

export default class ProfilesGet extends AdaptyCommand {
    static override description = 'Get one profile of an end user: the subscription state, the access levels (own, '
        + 'inherited, shared), the custom attributes, the attribution, the integration IDs, the test user flag and the '
        + 'newest events. The profile by --profile or by --customer-user-id, exactly one of them. The API masks the '
        + 'personal data unless --show-personal-data is given, and returns its default number of events unless '
        + '--events-limit is given';

    static override examples = [
        '<%= config.bin %> profiles get --app APP_UUID --customer-user-id user-42',
        '<%= config.bin %> profiles get --app APP_UUID --profile PROFILE_UUID --events-limit 10 --json',
    ];

    static override flags = {
        ...appIdFlag,
        ...profileAddressFlags,
        'events-limit': Flags.integer({
            description: 'The number of the newest events in the answer; the server default when omitted',
        }),
        ...showPersonalDataFlag,
    };

    async run(): Promise<ProfileAnswer> {
        const { flags } = await this.parse(ProfilesGet);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;
        const options = { eventsLimit: flags['events-limit'], showPersonalData: showPersonalData(flags) };

        const profile = await (profileId === undefined
            ? this.adapty.profiles.getByCustomerUserId(flags.app, customerUserId, options)
            : this.adapty.profiles.get(flags.app, profileId, options));

        this.render(profile, renderProfile);

        return profile;
    }
}
