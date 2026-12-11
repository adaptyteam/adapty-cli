import { Args } from '@oclif/core';

import { uuidParser } from './uuid.js';

export const accessLevelIdArg = {
    access_level_id: Args.string({
        description: 'Access level ID (UUID)',
        parse: uuidParser('Invalid access level ID format. Run `adapty access-levels list --app <app>` to find it.'),
        required: true,
    }),
};
