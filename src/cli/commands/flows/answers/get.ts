import { Flags } from '@oclif/core';

import {
    AdaptyCommand,
    answerFlag,
    explainAnswerRefusal,
    filterFlags,
    flowIdArg,
    metricsCsvFlag,
    parseExactFilter,
    periodFlags,
    requiredDateTypeFlag,
} from '../../../base/adapty/index.js';
import { appIdFlag } from '../../../input/app.js';
import { uuidParser } from '../../../input/uuid.js';
import { answersReportCsv, renderAnswersReport } from '../../../views/flow-answers.js';

import type { AnalyticsFilter, FlowAnswersAnswer, FlowAnswersInput } from '../../../../sdk/adapty/index.js';

export default class FlowsAnswersGet extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Show how the users of a flow answered its quiz questions: per question who reached it, '
        + 'answered or skipped it, and per answer its users, share and conversions (the Answers tab of the dashboard)';

    static override examples = [
        '<%= config.bin %> flows answers get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date',
        '<%= config.bin %> flows answers get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type purchase_date '
        + '--answer flow_answer:FLOW_UUID:goal=lose_weight,sleep_better --filter platform=iOS',
        '<%= config.bin %> flows answers get FLOW_UUID --app APP_UUID --date-from 2026-11-01 --date-to 2026-11-30 --date-type profile_install_date --csv > answers.csv',
    ];

    static override flags = {
        ...appIdFlag,
        ...periodFlags,
        ...requiredDateTypeFlag,
        ...answerFlag,
        ...metricsCsvFlag,
        'filter': Flags.custom<AnalyticsFilter>({
            description: 'Keep the users with these values of a filter key: key=value[,value], as `flows funnel values` lists them '
                + '(repeatable; `\\,` for a comma inside a value; values exactly as written)',
            multiple: true,
            parse: parseExactFilter,
        })(),
        'flow-version-id': Flags.string({
            description: 'Flow version ID (UUID) to read; the published version when omitted',
            parse: uuidParser('Invalid flow version ID format.'),
        }),
        'timezone': filterFlags.timezone,
    };

    async run(): Promise<FlowAnswersAnswer> {
        const { args, flags } = await this.parse(FlowsAnswersGet);

        const input: FlowAnswersInput = {
            answers: flags.answer,
            dateFrom: flags['date-from'],
            dateTo: flags['date-to'],
            dateType: flags['date-type'],
            filters: flags.filter,
            flowVersionId: flags['flow-version-id'],
            timezone: flags.timezone,
        };

        const answer = await this.adapty.flows.answers.get(flags.app, args.flow_id, input).catch((error: unknown) => {
            throw explainAnswerRefusal(error, { answers: input.answers });
        });

        if (flags.csv) {
            this.render(answer, answersReportCsv);
        } else {
            this.render(answer, value => renderAnswersReport(value, {
                dateFrom: input.dateFrom,
                dateTo: input.dateTo,
                dateType: input.dateType,
                versionGiven: input.flowVersionId !== undefined,
            }));
        }

        return answer;
    }
}
