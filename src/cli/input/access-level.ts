import { Args, Flags } from '@oclif/core';

import { uuidParser } from './uuid.js';

const ACCESS_LEVEL_ID_HINT = 'Invalid access level ID format. Run `adapty access-levels list --app <app>` to find it.';

export const accessLevelIdArg = {
    access_level_id: Args.string({
        description: 'Access level ID (UUID)',
        parse: uuidParser(ACCESS_LEVEL_ID_HINT),
        required: true,
    }),
};

export const accessLevelIdFlag = {
    'access-level': Flags.string({
        description: 'Access level ID (UUID), as `access-levels list` shows it',
        parse: uuidParser(ACCESS_LEVEL_ID_HINT),
        required: true,
    }),
};
