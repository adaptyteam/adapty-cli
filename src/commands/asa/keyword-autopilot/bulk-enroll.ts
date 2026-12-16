import { readFile } from 'node:fs/promises';

import { Command, Flags } from '@oclif/core';

import { asaWrite, createAsaClient, noteReplay } from '../../../lib/asa-client.js';
import { idempotencyFlags, positiveDecimalFlag, shareFlag } from '../../../lib/asa-flags.js';
import { confirmFlags, confirmMutation } from '../../../lib/confirm.js';
import { isValidUuid } from '../../../lib/flags.js';

import { operationLines } from './bulk-status.js';

import type { ApiClient } from '../../../lib/api-client.js';
import type { AsaKeywordEnrollmentOperationDTO } from '../../../lib/asa-schemas.js';

const COUNTRY_REGEX = /^[a-z]{2}$/i;
const TERMINAL_STATUSES = new Set(['failed', 'succeeded']);

export default class AsaKeywordAutopilotBulkEnroll extends Command {
    static override description
        = 'Enroll every eligible keyword of an ad group or a campaign, or a list of keywords each with its own cap and target, into the keyword autopilot as one background operation; the autopilot then changes their bids';

    static override enableJsonFlag = true;
    static override examples = [
        '<%= config.bin %> asa keyword-autopilot bulk-enroll --ad-group UUID --target-cpp 12.50',
        '<%= config.bin %> asa keyword-autopilot bulk-enroll --campaign UUID --target-cpp 12.50 --country US --yes --no-wait',
        '<%= config.bin %> asa keyword-autopilot bulk-enroll --keywords-file keywords.json --target-cpp 12.50',
        '<%= config.bin %> asa keyword-autopilot bulk-enroll --keywords-file keywords.json --target-cpp 12.50 --cr2-prior 0.35 --cr3-country 0.4',
    ];

    static override flags = {
        ...confirmFlags,
        ...idempotencyFlags,
        'aggressiveness': positiveDecimalFlag(
            'Multiplier of the bid cap the autopilot computes for every keyword (server default 1.0)',
        ),
        'ad-group': Flags.string({
            description: 'Ad group to enroll (UUID, the internal_id printed by asa ad-groups list); give this, --campaign or --keywords-file',
            exactlyOne: ['ad-group', 'campaign', 'keywords-file'],
        }),
        'campaign': Flags.string({
            description: 'Campaign to enroll (UUID, the internal_id printed by asa campaigns list); give this, --ad-group or --keywords-file',
            exactlyOne: ['ad-group', 'campaign', 'keywords-file'],
        }),
        'country': Flags.string({
            description: 'Two-letter country code, applied to every keyword; needed when the keywords have no country of their own',
            parse: input => Promise.resolve(input).then((value) => {
                if (!COUNTRY_REGEX.test(value)) {
                    throw new Error('Country must be a two-letter code, e.g. US.');
                }

                return value.toUpperCase();
            }),
        }),
        'cr2-prior': shareFlag(
            'Your own share of installs that start a trial, for every listed keyword; give it together with --cr3-country and --keywords-file. Every keyword then stands on these two numbers and needs a cap of its own, or it is skipped as cap_required',
            ['cr3-country', 'keywords-file'],
        ),
        'cr3-country': shareFlag(
            'Your own share of trials that become paid, for every listed keyword; give it together with --cr2-prior and --keywords-file',
            ['cr2-prior', 'keywords-file'],
        ),
        'keywords-file': Flags.string({
            description: 'JSON file (or - for stdin) with a list of 1 to 200 keywords, each {"targeting_keyword_internal_id": UUID, "cap"?: amount, "target_cpp"?: amount}; give this, --ad-group or --campaign. '
                + 'A cap is used as given; a keyword without one gets the computed cap only when it stands on its own country data, otherwise it is skipped as cap_required; a keyword without target_cpp gets --target-cpp',
            exactlyOne: ['ad-group', 'campaign', 'keywords-file'],
        }),
        'poll-interval': Flags.integer({ default: 5, description: 'Seconds between progress polls' }),
        'target-cpp': positiveDecimalFlag(
            'Target cost per paying user for every keyword without a target_cpp of its own, in the currency of your Apple Ads account (nothing is converted)',
            { required: true },
        ),
        'timeout': Flags.integer({ default: 900, description: 'Max seconds to wait for the operation to finish' }),
        'wait': Flags.boolean({
            allowNo: true,
            default: true,
            description: 'Poll the operation until it finishes; --no-wait returns the operation id immediately',
        }),
    };

    async run(): Promise<AsaKeywordEnrollmentOperationDTO | { operation_id: string }> {
        const { flags } = await this.parse(AsaKeywordAutopilotBulkEnroll);

        const keywordsFile = flags['keywords-file'];
        let scope: Record<string, unknown>;
        let target: string;

        if (keywordsFile === undefined) {
            scope = flags['ad-group'] === undefined
                ? { campaign_internal_id: flags.campaign }
                : { ad_group_internal_id: flags['ad-group'] };

            const scopeId = flags['ad-group'] ?? flags.campaign;

            if (scopeId === undefined || !isValidUuid(scopeId)) {
                this.error('Invalid ad group or campaign ID format. Run `adapty asa ad-groups list` or `adapty asa campaigns list` to find it.', { exit: 2 });
            }

            target = flags['ad-group'] === undefined ? 'campaign' : 'ad group';
        } else {
            scope = { keywords: await this.readKeywords(keywordsFile) };
            target = 'listed';
        }

        const body = {
            ...scope,
            target_cpp: flags['target-cpp'],
            ...(flags['cr2-prior'] === undefined ? {} : { cr2_prior: flags['cr2-prior'] }),
            ...(flags['cr3-country'] === undefined ? {} : { cr3_country: flags['cr3-country'] }),
            ...(flags.country === undefined ? {} : { country: flags.country }),
            ...(flags.aggressiveness === undefined ? {} : { aggressiveness: flags.aggressiveness }),
        };

        await confirmMutation(
            this,
            {
                body,
                method: 'POST',
                path: '/keyword-autopilot/enrollment-operations/',
                summary: (target === 'listed'
                    ? `Connect the listed keywords, each with its own cap when it has one, to the keyword autopilot${flags['cr2-prior'] === undefined ? '' : `, starting from the conversions you state (install to trial ${flags['cr2-prior']}, trial to paid ${flags['cr3-country']})`}`
                    : `Connect every eligible keyword of the ${target} to the keyword autopilot`)
                + ', which then changes their bids and can pause them. '
                + 'Places are limited by the company limit and go to the keywords with the highest 28-day spend. '
                + 'Once started the operation has no cancel, and keywords are taken off one by one with unenroll',
            },
            flags.yes,
        );

        const client = await createAsaClient(this);

        const { replayed, result } = await asaWrite<AsaKeywordEnrollmentOperationDTO>(
            client,
            'post',
            '/keyword-autopilot/enrollment-operations',
            { body, idempotencyKey: flags['idempotency-key'] },
        );

        noteReplay(replayed, this.log.bind(this));
        this.log(`Operation accepted: ${result.operation_id}`);

        if (!flags.wait) {
            this.log(`Check progress with: adapty asa keyword-autopilot bulk-status ${result.operation_id}`);

            return { operation_id: result.operation_id };
        }

        const operation = await this.waitForCompletion(client, result.operation_id, flags['poll-interval'], flags.timeout);

        for (const line of operationLines(operation)) {
            this.log(line);
        }

        if (operation.status === 'failed') {
            this.error('Enrollment operation failed.', { exit: 1 });
        }

        return operation;
    }

    private async readKeywords(source: string): Promise<unknown[]> {
        let raw: string;

        if (source === '-') {
            const chunks: Buffer[] = [];

            for await (const chunk of process.stdin) {
                chunks.push(chunk as Buffer);
            }

            raw = Buffer.concat(chunks).toString('utf8');
        } else {
            try {
                raw = await readFile(source, 'utf8');
            } catch {
                this.error(`Cannot read file: ${source}`, { exit: 2 });
            }
        }

        let parsed: unknown;

        try {
            parsed = JSON.parse(raw);
        } catch {
            this.error('The keywords file is not valid JSON.', { exit: 2 });
        }

        if (!Array.isArray(parsed) || parsed.length === 0) {
            this.error('The keywords file must hold a non-empty JSON array of {"targeting_keyword_internal_id": UUID, "cap"?: amount, "target_cpp"?: amount}.', { exit: 2 });
        }

        return parsed as unknown[];
    }

    private async waitForCompletion(
        client: ApiClient,
        operationId: string,
        pollIntervalSeconds: number,
        timeoutSeconds: number,
    ): Promise<AsaKeywordEnrollmentOperationDTO> {
        const startedAt = Date.now();
        let lastStatus = '';
        let operation = await client.get<AsaKeywordEnrollmentOperationDTO>(`/keyword-autopilot/enrollment-operations/${operationId}`);

        for (;;) {
            if (operation.status !== lastStatus) {
                this.log(`Status: ${operation.status}`);
                lastStatus = operation.status;
            }

            if (TERMINAL_STATUSES.has(operation.status)) {
                return operation;
            }

            if ((Date.now() - startedAt) / 1000 >= timeoutSeconds) {
                this.warn(`Still ${operation.status} after ${timeoutSeconds}s. Operation ${operationId} keeps running; read it later with: adapty asa keyword-autopilot bulk-status ${operationId}`);

                return operation;
            }

            await new Promise((resolve) => {
                setTimeout(resolve, pollIntervalSeconds * 1000);
            });

            operation = await client.get<AsaKeywordEnrollmentOperationDTO>(`/keyword-autopilot/enrollment-operations/${operationId}`);
        }
    }
}
