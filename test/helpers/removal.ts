import { join } from 'node:path';

import { run } from '@oclif/core';
import { captureOutput } from '@oclif/test';

import { exitCode } from '../../src/cli/errors.js';

import { mockFetch, mockFetchSteps, requestOf, restoreFetch, TEST_APP_ID, TEST_RESOURCE_ID } from './mock-fetch.js';
import { useStreams } from './retention-messaging.js';

import type * as sinon from 'sinon';

/**
 * The checks of the archive, restore and delete commands of flows, paywalls, placements, products, segments and access
 * levels (external: the exit codes, the requests that are sent or not sent, and the output that a script or a person
 * reads). Each check returns its failures; an empty list is a pass. The caller sets ADAPTY_TOKEN.
 */

const ROOT = join(import.meta.dirname, '..', '..');
const API = 'https://api-admin.adapty.io/api/v1/developer';
const ID = TEST_RESOURCE_ID;
const APP = TEST_APP_ID;

const runCli = (args: readonly string[]) => captureOutput(async () => run([...args], { root: ROOT }));

/** Under --json oclif prints the error as JSON on stdout and sets the process exit code instead of throwing. */
type JsonRun = { exit: null | number | string | undefined; output: Record<string, unknown> };

const runJson = async (args: readonly string[]): Promise<JsonRun> => {
    process.exitCode = undefined;

    const { stdout } = await runCli([...args, '--json']);
    const exit = process.exitCode;

    process.exitCode = undefined;

    return { exit, output: JSON.parse(stdout) as Record<string, unknown> };
};

const sentRequests = (stub: sinon.SinonStub): string[] =>
    stub.getCalls().map((_, index) => {
        const { method, url } = requestOf(stub, index);

        return `${method ?? 'GET'} ${url.replace(API, '')}`;
    });

export type Removal = {
    /** The answer of the server to the DELETE. */
    answer: Record<string, unknown>;
    /** The words of the command, before the id and the flags. */
    command: string[];
    /** The first line that a person reads after the DELETE. */
    done: string;
    /** A fact of the question that the command asks first. */
    effect: string;
    path: string;
};

/**
 * --yes sends one DELETE and prints the result; --json with no --yes is exit 6 and sends nothing; a person at a
 * terminal who answers "n" gets exit 1 and nothing is sent.
 */
export const removalFailures = async (removal: Removal): Promise<string[]> => {
    const failures: string[] = [];
    const args = [...removal.command, ID, '--app', APP];
    const name = removal.command.join(' ');
    let restoreStreams = useStreams({ terminal: false });

    let fetchStub = mockFetch([removal.answer]);
    const withYes = await runCli([...args, '--yes']);

    if (withYes.error !== undefined) {
        failures.push(`${name} --yes: ${withYes.error.message}`);
    }

    if (JSON.stringify(sentRequests(fetchStub)) !== JSON.stringify([`DELETE ${removal.path}`])) {
        failures.push(`${name} --yes sent ${JSON.stringify(sentRequests(fetchStub))}`);
    }

    if (withYes.stdout.split('\n')[0] !== removal.done) {
        failures.push(`${name} --yes printed "${withYes.stdout.split('\n')[0]}"`);
    }

    restoreFetch(fetchStub);

    fetchStub = mockFetch([removal.answer]);
    const json = await runJson(args);
    const jsonError = json.output.error as { code?: string; message?: string } | undefined;

    if (json.exit !== exitCode.confirmRequired || jsonError?.code !== 'confirm_required') {
        failures.push(`${name} --json: exit ${String(json.exit)}, code ${String(jsonError?.code)}`);
    }

    if (!jsonError?.message?.includes(removal.effect)) {
        failures.push(`${name} --json: the message has no "${removal.effect}"`);
    }

    if (fetchStub.callCount !== 0) {
        failures.push(`${name} --json sent ${JSON.stringify(sentRequests(fetchStub))}`);
    }

    restoreFetch(fetchStub);

    fetchStub = mockFetch([removal.answer]);
    restoreStreams();
    restoreStreams = useStreams({ terminal: true, typed: 'n' });
    const answeredNo = await runCli(args);

    restoreStreams();

    if (answeredNo.error?.oclif?.exit !== 1 || answeredNo.error.message !== 'Cancelled, nothing was sent.') {
        failures.push(`${name} "n": ${String(answeredNo.error?.oclif?.exit)} ${String(answeredNo.error?.message)}`);
    }

    if (!answeredNo.stderr.includes(removal.effect) || !answeredNo.stderr.includes('Apply? [y/N]')) {
        failures.push(`${name} "n": the question has no "${removal.effect}"`);
    }

    if (fetchStub.callCount !== 0) {
        failures.push(`${name} "n" sent ${JSON.stringify(sentRequests(fetchStub))}`);
    }

    restoreFetch(fetchStub);

    return failures;
};

/**
 * A restore makes nothing unavailable, so it does not ask, also under --json or with no terminal; a person reads the
 * done line and the object.
 */
export const restoreFailures = async (
    topic: string,
    answer: Record<string, unknown>,
    done: string,
): Promise<string[]> => {
    const failures: string[] = [];
    const args = [topic, 'restore', ID, '--app', APP];
    const expected = JSON.stringify([`POST /apps/${APP}/${topic}/${ID}/restore/`]);
    const restoreStreams = useStreams({ terminal: false });

    let fetchStub = mockFetch([answer]);
    const { exit, output } = await runJson(args);

    if (exit !== undefined && exit !== 0) {
        failures.push(`${topic} restore --json: exit ${String(exit)}`);
    }

    if (JSON.stringify(output) !== JSON.stringify(answer)) {
        failures.push(`${topic} restore --json printed ${JSON.stringify(output)}`);
    }

    if (JSON.stringify(sentRequests(fetchStub)) !== expected) {
        failures.push(`${topic} restore --json sent ${JSON.stringify(sentRequests(fetchStub))}`);
    }

    restoreFetch(fetchStub);

    fetchStub = mockFetch([answer]);
    const text = await runCli(args);

    if (text.error !== undefined) {
        failures.push(`${topic} restore: ${text.error.message}`);
    }

    if (text.stdout.split('\n')[0] !== done) {
        failures.push(`${topic} restore printed "${text.stdout.split('\n')[0]}"`);
    }

    if (JSON.stringify(sentRequests(fetchStub)) !== expected) {
        failures.push(`${topic} restore sent ${JSON.stringify(sentRequests(fetchStub))}`);
    }

    restoreFetch(fetchStub);
    restoreStreams();

    return failures;
};

export type Refusal = {
    args: string[];
    body: { data?: Record<string, unknown>; error_code: string; errors: Record<string, string[]>; status_code: number };
    exit: number;
    id: string;
    /** The text mode is checked once for each status. */
    text?: string;
};

/**
 * The refusal of the server keeps its code, its field messages and its `data`, with the exit code of the API refusal.
 * The text mode prints the server message only.
 */
export const refusalFailures = async (refusal: Refusal): Promise<string[]> => {
    const failures: string[] = [];
    const step = { body: refusal.body, status: refusal.body.status_code };
    const restoreStreams = useStreams({ terminal: false });

    if (refusal.text !== undefined) {
        const fetchStub = mockFetchSteps([step]);
        const text = await runCli(refusal.args);

        restoreFetch(fetchStub);

        if (text.error?.oclif?.exit !== refusal.exit || text.error.message !== refusal.text) {
            failures.push(`${refusal.id} text: exit ${String(text.error?.oclif?.exit)}, "${String(text.error?.message)}"`);
        }
    }

    const fetchStub = mockFetchSteps([step]);
    const json = await runJson(refusal.args);

    restoreFetch(fetchStub);
    restoreStreams();

    const error = json.output.error as Record<string, unknown> | undefined;

    if (json.exit !== refusal.exit) {
        failures.push(`${refusal.id} --json: exit ${String(json.exit)}`);
    }

    if (error?.error_code !== refusal.body.error_code || error.status !== refusal.body.status_code
        || JSON.stringify(error.errors) !== JSON.stringify(refusal.body.errors)
        || JSON.stringify(error.data) !== JSON.stringify(refusal.body.data)) {
        failures.push(`${refusal.id} --json printed ${JSON.stringify(error)}`);
    }

    return failures;
};
