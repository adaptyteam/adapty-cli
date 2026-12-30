import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';
import * as sinon from 'sinon';

import { mockFetchFailure, TEST_APP_ID, TEST_RESOURCE_ID } from '../../../helpers/mock-fetch.js';
import { routeFetch } from '../../../helpers/route-fetch.js';

const create = `flows renders create ${TEST_RESOURCE_ID} --app ${TEST_APP_ID} --screen s --json`;
const get = `flows renders get ${TEST_RESOURCE_ID} signed --app ${TEST_APP_ID}`;

describe('flows renders', () => {
    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'test-token';
    });

    afterEach(() => {
        process.exitCode = undefined;
        sinon.restore();
        delete process.env.ADAPTY_TOKEN;
    });

    it('shows a warning and a next step after a POST timeout or 503 without inviting another order', async () => {
        const outage = 'Native screenshots are temporarily unavailable.';
        const unavailable = { error_code: 'flow_lab_unavailable', errors: { non_field_errors: [outage] } };

        const { sent } = routeFetch([
            { answers: [{ body: { config: { screens: [{ id: 's' }] }, updated_at: 10 } }], method: 'GET', path: /config\/$/ },
            { answers: [{ network: true }, { body: unavailable, status: 503 }], method: 'POST', path: /native-screenshots\/$/ },
        ]);

        for (const exit of [5, 4]) {
            process.exitCode = undefined;
            const { stdout } = await runCommand(create);
            const { error } = JSON.parse(stdout) as { error: { message: string } };

            expect(error.message).to.include('Do not order it again');
            expect(error.message).to.include('flows renders capacity').and.to.include('ask the user');
            expect(error.message.includes(outage)).to.equal(exit === 4);
            expect(process.exitCode).to.equal(exit);
        }

        expect(sent.map(r => r.method)).to.deep.equal(['GET', 'POST', 'GET', 'POST']);
    });

    it('prints both the SDK warning and the failure of the other platform', async () => {
        const ios = { sdk_version: '4.6.1', status: 'captured', warnings: [{ code: 'FONT', message: 'Fallback' }] };
        const android = { error: { code: 'RENDER', message: 'Missing frame' }, status: 'technical', warnings: [] };
        const body = { id: 'signed', platforms: { android, ios }, status: 'completed' };

        routeFetch([{ answers: [{ body }], method: 'GET', path: /native-screenshots\/signed\/$/ }]);
        const { stdout } = await runCommand(get);

        expect(stdout).to.include('ios: captured (SDK 4.6.1)');
        expect(stdout).to.include('FONT: Fallback');
        expect(stdout).to.include('RENDER: Missing frame');
    });

    it('saves each captured image, keeps the status when one image fails and refuses a used folder', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'adapty-renders-'));
        const android = { error: null, image_url: '/image', sdk_version: '4.6.0', status: 'captured', warnings: [] };
        const ios = { error: null, image_url: '/image', sdk_version: '4.6.1', status: 'captured', warnings: [] };
        const body = { id: 'signed', platforms: { android, ios }, status: 'completed' };

        const { sent } = routeFetch([
            { answers: [{ body }], method: 'GET', path: /native-screenshots\/signed\/$/ },
            { answers: [{ contentType: 'image/webp', raw: 'webp-bytes' }], method: 'GET', path: /image\/android\/$/ },
            { answers: [{ body: { error_code: 'flow_lab_unavailable' }, status: 503 }], method: 'GET', path: /image\/ios\/$/ },
        ]);

        try {
            const { stdout } = await runCommand(`${get} --output-dir ${dir} --json`);
            type Output = { files: { platform: string }[]; missing: { platform: string }[]; status: string };
            const output = JSON.parse(stdout) as Output;

            expect(output.status).to.equal('completed');
            expect(output.files.map(file => file.platform)).to.deep.equal(['android']);
            expect(output.missing.map(miss => miss.platform)).to.deep.equal(['ios']);
            expect(process.exitCode).to.equal(4);
            expect(await readFile(join(dir, 'android.webp'), 'utf8')).to.equal('webp-bytes');

            process.exitCode = undefined;
            const requests = sent.length;
            const again = await runCommand(`${get} --output-dir ${dir} --json`);

            expect((JSON.parse(again.stdout) as { error: { message: string } }).error.message).to.include('is not empty');
            expect(process.exitCode).to.equal(2);
            expect(sent).to.have.length(requests);
        } finally {
            await rm(dir, { force: true, recursive: true });
        }
    });

    it('saves the image of a render with one platform', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'adapty-renders-'));
        const ios = { error: null, image_url: '/image', sdk_version: '4.6.1', status: 'captured', warnings: [] };

        routeFetch([
            { answers: [{ body: { id: 'signed', platforms: { ios }, status: 'completed' } }], method: 'GET', path: /signed\/$/ },
            { answers: [{ contentType: 'image/webp', raw: 'webp-bytes' }], method: 'GET', path: /image\/ios\/$/ },
        ]);

        try {
            await runCommand(`${get} --output-dir ${dir} --json`);

            expect(await readFile(join(dir, 'ios.webp'), 'utf8')).to.equal('webp-bytes');
        } finally {
            await rm(dir, { force: true, recursive: true });
        }
    });

    it('passes through a 503 that ordered nothing without the uncertainty note', async () => {
        routeFetch([
            { answers: [{ body: { config: { screens: [{ id: 's' }] }, updated_at: 10 } }], method: 'GET', path: /config\/$/ },
            {
                answers: [{ body: { error_code: 'flow_lab_not_configured', errors: [] }, status: 503 }],
                method: 'POST',
                path: /native-screenshots\/$/,
            },
        ]);

        const { stdout } = await runCommand(create);

        expect((JSON.parse(stdout) as { error: { message: string } }).error.message).not.to.include('Do not order it again');
    });

    it('shows the message and the wait of an order refused with 429', async () => {
        const message = 'The iOS renderer is offline. Try again in 5 min.';
        const body = { error_code: 'PLATFORM_OFFLINE', errors: { non_field_errors: [message] } };

        const fetch = mockFetchFailure(body, { headers: { 'retry-after': '300' }, status: 429 });
        // Any JSON object will do: the server refuses the order without a look at it
        const { stdout } = await runCommand(`${create} --config-file package.json`);
        const { error } = JSON.parse(stdout) as { error: Record<string, unknown> };

        expect(error).to.include({ code: 'PLATFORM_OFFLINE', message, retry_after_seconds: 300 });
        expect(fetch.callCount).to.equal(1);
        expect(process.exitCode).to.equal(4);
    });

    it('exits 4 for a failed or cancelled render and still prints its status', async () => {
        const failed = { error: { code: 'RUNNER_TIMEOUT', message: 'Late' }, image_url: null, sdk_version: null, status: 'technical', warnings: [] };

        for (const status of ['failed', 'cancelled']) {
            process.exitCode = undefined;
            routeFetch([{ answers: [{ body: { id: 'signed', platforms: { android: failed, ios: failed }, status } }], method: 'GET', path: /signed\/$/ }]);
            const { stdout } = await runCommand(`${get} --json`);

            expect((JSON.parse(stdout) as { status: string }).status).to.equal(status);
            expect(process.exitCode).to.equal(4);
            sinon.restore();
        }
    });

    it('marks a wait that ran out and tells to read the same ID again', async () => {
        const pending = { error: null, image_url: null, sdk_version: null, status: 'pending', warnings: [] };
        const body = { id: 'signed', platforms: { android: pending, ios: pending }, status: 'queued' };

        routeFetch([{ answers: [{ body }, { body }], method: 'GET', path: /native-screenshots\/signed\/$/ }]);
        const json = await runCommand(`${get} --wait --timeout 1s --json`);
        const text = await runCommand(`${get} --wait --timeout 1s`);

        expect((JSON.parse(json.stdout) as { timed_out: boolean }).timed_out).to.equal(true);
        expect(text.stdout).to.include('Run get again later with the same ID. Do not order a new render.');
        expect(process.exitCode).to.equal(undefined);
    });

    it('saves nothing while the render is still queued', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'adapty-renders-'));
        const pending = { error: null, image_url: null, sdk_version: null, status: 'pending', warnings: [] };
        const body = { id: 'signed', platforms: { android: pending, ios: pending }, status: 'queued' };

        routeFetch([{ answers: [{ body }], method: 'GET', path: /native-screenshots\/signed\/$/ }]);

        try {
            const { stdout } = await runCommand(`${get} --output-dir ${dir} --json`);

            expect((JSON.parse(stdout) as { files: unknown[] }).files).to.deep.equal([]);
        } finally {
            await rm(dir, { force: true, recursive: true });
        }
    });
});
