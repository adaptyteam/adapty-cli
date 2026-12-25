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
        'The metrics of the messages in any combination of the four breakdowns; with no --group-by, one total row (no rows when '
        + 'the period has no shows). It prints a table, or the whole report as CSV (--csv) or JSON (--json); in CSV, '
        + 'promo_offer_id and plan_switch_product_id are joined with ;. It asks no question, changes no message and sends nothing '
        + 'to Apple.',
        'When a request is refused by a request limit or a running report, or fails with a server or network error, the command '
        + 'waits and tries again, at most 3 attempts. A report that the service stopped as too long is not repeated.',
        'How the metrics are counted, the allowed period and the limits: see "Export a message report" at\n'
        + 'https://adapty.io/docs/developer-cli-retention-messaging',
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
