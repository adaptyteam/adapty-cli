import { CommandHelp, Help } from '@oclif/core';

const URL_LINE = /^https:\/\/\S+$/;

class AdaptyCommandHelp extends CommandHelp {
    override wrap(body: string, spacing?: number): string {
        return body.split('\n').map(line => (URL_LINE.test(line) ? line : super.wrap(line, spacing))).join('\n');
    }
}

export default class AdaptyHelp extends Help {
    protected override CommandHelpClass = AdaptyCommandHelp;
}
