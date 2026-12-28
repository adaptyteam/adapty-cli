import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { showPersonalData, showPersonalDataFlag } from '../../input/profiles.js';
import { renderProfileList } from '../../views/profiles/list.js';

import type { ProfileList } from '../../../sdk/adapty/index.js';

export default class ProfilesSearch extends AdaptyCommand {
    static override description = 'Find the profile whose profile ID, customer user ID, email or store transaction ID '
        + 'is exactly the query; no partial or case-insensitive match. Read it whole with `profiles get`';

    static override examples = [
        '<%= config.bin %> profiles search --app APP_UUID --query user@example.com',
        '<%= config.bin %> profiles search --app APP_UUID --query 2000000123456789 --json',
    ];

    static override flags = {
        ...appIdFlag,
        query: Flags.string({
            description: 'A profile ID, customer user ID, email or store transaction ID, matched exactly',
            required: true,
        }),
        ...showPersonalDataFlag,
    };

    async run(): Promise<ProfileList> {
        const { flags } = await this.parse(ProfilesSearch);

        const page = await this.adapty.profiles.search(flags.app, flags.query, {
            showPersonalData: showPersonalData(flags),
        });

        this.render(page, answer => renderProfileList(answer, 'No profile matches the query exactly.'));

        return page;
    }
}
