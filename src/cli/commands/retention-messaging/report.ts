import { Flags } from '@oclif/core';

import { retentionReportBreakdowns, validateRetentionReport } from '../../../sdk/adapty/retention-messaging/index.js';
import { assertValid } from '../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../base/adapty/index.js';
import { appIdFlag } from '../../input/app.js';
import { dayRangeFlags } from '../../input/period.js';
import { modeFlag } from '../../input/retention-messaging.js';
import { uuidParser } from '../../input/uuid.js';
import { renderRetentionReport, retentionReportCsv } from '../../views/retention-report.js';

import type { RetentionReport } from '../../../sdk/adapty/retention-messaging/index.js';

export default class RetentionMessagingReport extends AdaptyCommand {
    static override summary = 'Report on the retention messages for a period, split by message, product, country and day';

    static override description = [
        'The metrics of the messages, counted as the dashboard counts them, in any combination of the four breakdowns; with no '
        + '--group-by, one total row. The first day is at most 6 months ago. It prints a table, or the whole report as CSV (--csv) or JSON (--json). It asks no question, '
        + 'changes no message and sends nothing to Apple.',
        'shown = retained + churned + pending. retention_rate = retained / (retained + churned), save_rate = saved_users / matured '
        + '(the shows older than 24 hours), both in percent. A rate with a zero divisor is empty (null in JSON), not 0. '
        + 'saved_revenue is in USD before the Apple commission and is not rounded: round only a sum.',
        'Outcomes are as of the request (calculated_at), so the same days can give other numbers later. A show belongs to its UTC '
        + 'day, to the product of the last show of that day, and to the country of the last purchase before the show, else of the '
        + 'nearest event of the subscription, else Unknown. The country can be wrong when the subscriber changed the store country. In '
        + 'sandbox, outcomes can be missing: Adapty imports only production transactions for analytics.',
        'By message, the report has each message of the mode, realtime texts too, also with no shows (zeros, and no product, '
        + 'country or date). message_started_at can be later than the first show. promo_offer_id and plan_switch_product_id are '
        + 'lists in JSON and are joined with ; in CSV.',
        'Limits: 5 requests in 10 seconds and one running report for an app. When the service is busy, the command waits and tries '
        + 'again, at most 3 attempts. A report that takes more than 7 seconds is stopped with no data: use a shorter period or '
        + 'fewer breakdowns.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging report --app UUID --mode production --date-from 2026-11-02 --date-to 2026-11-08 --group-by message --group-by product',
        '<%= config.bin %> retention-messaging report --app UUID --mode production --date-from 2026-11-02 --date-to 2026-11-08 --group-by message --group-by date --group-by country --csv > report.csv',
        '<%= config.bin %> retention-messaging report --app UUID --mode production --date-from 2026-11-01 --date-to 2026-11-30 --message-id UUID --json',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the messages'),
        ...dayRangeFlags('UTC'),
        'csv': Flags.boolean({
            description: 'Print CSV instead of the table: a header, then one line for each row; no rows: only the header',
            exclusive: ['json'],
        }),
        'group-by': Flags.option({
            description: 'Split the metrics by this breakdown (repeatable); one total row when omitted',
            multiple: true,
            options: retentionReportBreakdowns,
        })(),
        'message-id': Flags.string({
            description: 'Only this retention message (UUID); all messages of the mode when omitted',
            parse: uuidParser('Invalid message ID format. Run this command with `--group-by message` to find it.'),
        }),
    };

    async run(): Promise<RetentionReport> {
        const { flags } = await this.parse(RetentionMessagingReport);

        const input = {
            dateFrom: flags['date-from'],
            dateTo: flags['date-to'],
            groupBy: flags['group-by'],
            messageId: flags['message-id'],
            mode: flags.mode,
        };

        // Before this.adapty: bad input is exit 2 even without a token
        assertValid(validateRetentionReport(input));

        const report = await this.adapty.retentionMessaging.report(flags.app, input);

        this.render(report, flags.csv ? retentionReportCsv : renderRetentionReport);

        return report;
    }
}
