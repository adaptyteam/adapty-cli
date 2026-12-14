import { join } from 'node:path';

import { Config, loadHelpClass } from '@oclif/core';
import { captureOutput } from '@oclif/test';
import { expect } from 'chai';

const ROOT = join(import.meta.dirname, '..', '..');

const TABLE = 'https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes';

describe('command help at 80 columns', () => {
    for (const id of ['retention-messaging:messages:create', 'retention-messaging:messages:update']) {
        it(`${id} keeps the link to Apple's locale table on one line`, async () => {
            const config = await Config.load(ROOT);
            const Help = await loadHelpClass(config);
            const command = config.findCommand(id, { must: true });
            const help = new Help(config, { maxWidth: 80 });

            const { stdout } = await captureOutput(async () => help.showCommandHelp(command, []));

            expect(stdout.split('\n').map(line => line.trim())).to.include(TABLE);
        });
    }
});
