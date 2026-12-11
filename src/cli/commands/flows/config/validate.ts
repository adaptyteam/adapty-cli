import { Flags } from '@oclif/core';

import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { parseJson, readJsonFile } from '../../../input/json.js';
import { renderRecord } from '../../../views/record.js';

import type { FlowConfigValidation } from '../../../../sdk/adapty/index.js';

const verdictLines = (result: FlowConfigValidation): string => [
    result.valid ? 'Config is publishable.' : 'Config is NOT publishable.',
    renderRecord(result),
].filter(line => line !== '').join('\n');

export default class FlowsConfigValidate extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Check whether a builder config is publishable (advisory; does not save). Exits 1 '
        + 'when the server checked the config and it is not publishable; when the check was not made, exits 3 '
        + '(authorization), 4 (the server refused or gave no verdict) or 5 (no answer); exits 2 for bad input, before any '
        + 'request';

    static override examples = [
        '<%= config.bin %> flows config validate --app UUID FLOW_UUID --config-file config.json',
        'cat config.json | <%= config.bin %> flows config validate --app UUID FLOW_UUID --config-file -',
        '<%= config.bin %> flows config validate --app UUID FLOW_UUID --config \'{"screens":[],"locales":[]}\'',
    ];

    static override flags = {
        ...appIdFlag,
        'config': Flags.string({
            description: 'Builder config as a JSON string',
            exactlyOne: ['config', 'config-file'],
        }),
        'config-file': Flags.string({
            description: 'JSON file with the builder config, or - to read stdin',
            exactlyOne: ['config', 'config-file'],
        }),
    };

    async run(): Promise<FlowConfigValidation> {
        const { args, flags } = await this.parse(FlowsConfigValidate);

        // Sent as written, like the old command: the server owns every rule on the config
        const config = (flags.config === undefined
            ? await readJsonFile(flags['config-file'] ?? '-')
            : parseJson(flags.config, '--config')) as Record<string, unknown>;

        const result = await this.adapty.flows.config.validate(flags.app, args.flow_id, config);

        this.render(result, verdictLines);

        // Only a verdict of the server: a check that was not made fails with the exit code of its error
        if (!result.valid) {
            process.exitCode = 1;
        }

        return result;
    }
}
