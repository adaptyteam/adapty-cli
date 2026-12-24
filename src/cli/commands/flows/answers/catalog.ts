import { Flags } from '@oclif/core';

import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { withAnswerFlags } from '../../../errors/flow-answers.js';
import { appIdFlag } from '../../../input/app.js';
import { uuidParser } from '../../../input/uuid.js';
import { renderAnswersCatalog } from '../../../views/flow-answers.js';

import type { FlowAnswersCatalogAnswer } from '../../../../sdk/adapty/index.js';

export default class FlowsAnswersCatalog extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'List the quiz questions of a flow version: the fact_key that `flows answers get` and '
        + '`flows funnel get` take with --answer, the answers of each question, and whether it is counted';

    static override examples = [
        '<%= config.bin %> flows answers catalog FLOW_UUID --app APP_UUID',
        '<%= config.bin %> flows answers catalog FLOW_UUID --app APP_UUID --flow-version-id VERSION_UUID --json',
    ];

    static override flags = {
        ...appIdFlag,
        'flow-version-id': Flags.string({
            description: 'Flow version ID (UUID) to read; the published version when omitted',
            parse: uuidParser('Invalid flow version ID format.'),
        }),
    };

    async run(): Promise<FlowAnswersCatalogAnswer> {
        const { args, flags } = await this.parse(FlowsAnswersCatalog);
        const versionId = flags['flow-version-id'];

        const catalog = await this.adapty.flows.answers.catalog(flags.app, args.flow_id, versionId)
            .catch((error: unknown) => {
                throw withAnswerFlags(error);
            });

        this.render(catalog, value => renderAnswersCatalog(value, versionId !== undefined));

        return catalog;
    }
}
