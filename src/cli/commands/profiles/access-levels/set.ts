import { Flags } from '@oclif/core';

import { validateProfileAddress } from '../../../../sdk/adapty/virtual-currencies/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { accessLevelIdFlag } from '../../../input/access-level.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { profileAddress, profileAddressFlags } from '../../../input/profiles.js';
import { renderAccessLevels } from '../../../views/profiles/detail.js';
import { accessLevelQuestion } from '../../../views/profiles/questions.js';

import type { ProfileAccessLevelsAnswer, SetProfileAccessLevelInput } from '../../../../sdk/adapty/index.js';

export default class ProfilesAccessLevelsSet extends AdaptyCommand {
    static override summary = 'Give, extend, shorten or end the access of one profile to an access level';

    static override description = [
        'The profile by --profile or by --customer-user-id, exactly one of them. The access lasts until the end of '
        + '--expiration-date in UTC; without the flag it is lifetime access. A date earlier than the current end shortens '
        + 'the access, and a past date takes it away at once: this is how you revoke access. The command asks each time '
        + '(--yes; exit 6 when nobody can answer).',
        'It does not change a store subscription or its payments: a later renewal can give the access again. Only the '
        + 'own access of the profile is set, not the access that it inherits from another profile.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> profiles access-levels set --app APP_UUID --customer-user-id user-42 '
        + '--access-level ACCESS_LEVEL_UUID --expiration-date 2027-01-31',
        '<%= config.bin %> profiles access-levels set --app APP_UUID --profile PROFILE_UUID '
        + '--access-level ACCESS_LEVEL_UUID --yes --json',
    ];

    static override flags = {
        ...appIdFlag,
        ...profileAddressFlags,
        ...accessLevelIdFlag,
        'expiration-date': Flags.string({
            description: 'The last day of access, inclusive (YYYY-MM-DD, in UTC); lifetime access when omitted, and a '
                + 'past date takes the access away',
        }),
        ...yesFlag,
    };

    async run(): Promise<ProfileAccessLevelsAnswer> {
        const { flags } = await this.parse(ProfilesAccessLevelsSet);
        const address = profileAddress(flags);

        assertValid(validateProfileAddress(address));

        const input: SetProfileAccessLevelInput = {
            accessLevelId: flags['access-level'],
            expirationDate: flags['expiration-date'],
        };

        // Always: only the server knows the current end, so only the server knows whether the date takes access away.
        await confirmAction({
            effect: accessLevelQuestion(address, input),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        // assertValid left exactly one of the two, so the empty default is never sent.
        const { customerUserId = '', profile: profileId } = address;

        const answer = await (profileId === undefined
            ? this.adapty.profiles.setAccessLevelByCustomerUserId(flags.app, customerUserId, input)
            : this.adapty.profiles.setAccessLevel(flags.app, profileId, input));

        this.render(answer, ({ data }) => renderAccessLevels(data));

        return answer;
    }
}
