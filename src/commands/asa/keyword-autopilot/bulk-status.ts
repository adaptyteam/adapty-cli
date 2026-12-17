import { Args, Command } from '@oclif/core';

import { createAsaClient } from '../../../lib/asa-client.js';
import { isValidUuid } from '../../../lib/flags.js';

import type { AsaKeywordEnrollmentOperationDTO } from '../../../lib/asa-schemas.js';

export const FAILED_BY_AGE_NOTE
    = 'An operation that has not finished 90 minutes after it was created also reads as failed.';

export function operationLines(operation: AsaKeywordEnrollmentOperationDTO): string[] {
    const lines = [`Operation ${operation.operation_id}: ${operation.status}`, `Scope: ${operation.scope_id === null ? operation.scope_type : `${operation.scope_type} ${operation.scope_id}`}`];

    if (operation.status === 'failed') {
        lines.push(`The operation failed. ${FAILED_BY_AGE_NOTE} Keywords it connected before that stay connected.`);
    }

    const { summary } = operation;

    if (summary === null) {
        lines.push('No summary yet.');

        return lines;
    }

    lines.push(
        `Considered: ${summary.considered}`,
        `Enrolled: ${summary.enrolled}`,
        `Ranked without spend: ${summary.ranked_without_spend}`,
        `Company limit: ${summary.company_limit}`,
        `Connected in total: ${summary.connected_total}`,
    );

    for (const [reason, count] of Object.entries(summary.skipped)) {
        lines.push(`Skipped, ${reason}: ${count}`);
    }

    return lines;
}

export default class AsaKeywordAutopilotBulkStatus extends Command {
    static override args = {
        'operation-id': Args.string({ description: 'Operation ID printed by keyword-autopilot bulk-enroll', required: true }),
    };

    static override description
        = 'Read one background enrollment: status, how many keywords were considered and enrolled, and how many were skipped for each reason';

    static override enableJsonFlag = true;
    static override examples = ['<%= config.bin %> asa keyword-autopilot bulk-status 660e8400-e29b-41d4-a716-446655440001'];

    async run(): Promise<AsaKeywordEnrollmentOperationDTO> {
        const { args } = await this.parse(AsaKeywordAutopilotBulkStatus);
        const operationId = args['operation-id'];

        if (!isValidUuid(operationId)) {
            this.error('Invalid operation ID format.', { exit: 2 });
        }

        const client = await createAsaClient(this);
        const operation = await client.get<AsaKeywordEnrollmentOperationDTO>(`/keyword-autopilot/enrollment-operations/${operationId}`);

        for (const line of operationLines(operation)) {
            this.log(line);
        }

        return operation;
    }
}
