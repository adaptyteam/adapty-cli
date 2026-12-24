import { Flags } from '@oclif/core';

import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { showPersonalData, showPersonalDataFlag } from '../../input/profiles.js';
import { renderProfileList } from '../../views/profiles/list.js';

import type { ProfileList } from '../../../sdk/adapty/index.js';

export default class ProfilesList extends AdaptyCommand {
    static override description = 'List the newest profiles of an app, one page for each call, optionally only those '
        + 'of some countries. A flag left out sends nothing: the API picks the page and its size. With --country, '
        + 'the total and the page count are those of all profiles of the app';

    static override examples = [
        '<%= config.bin %> profiles list --app APP_UUID',
        '<%= config.bin %> profiles list --app APP_UUID --country US --country DE --page 2 --page-size 50 --json',
    ];

    static override flags = {
        ...appIdFlag,
        'country': Flags.string({
            description: 'Only the profiles of this store country, or of this IP country when a profile has no store country: '
                + 'an ISO 3166-1 alpha-2 code such as US. Repeat it for more countries',
            multiple: true,
        }),
        'page': Flags.integer({ description: 'Page number; the first page when omitted' }),
        'page-size': Flags.integer({ description: 'Items per page; the server default when omitted' }),
        ...showPersonalDataFlag,
    };

    async run(): Promise<ProfileList> {
        const { flags } = await this.parse(ProfilesList);

        const page = await this.adapty.profiles.list(flags.app, {
            countries: flags.country,
            page: flags.page,
            pageSize: flags['page-size'],
            showPersonalData: showPersonalData(flags),
        });

        this.render(page, answer => renderProfileList(answer, 'No profiles.'));

        return page;
    }
}
