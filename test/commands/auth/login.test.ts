import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Config } from '@oclif/core';
import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import { resolveToken } from '../../../src/lib/auth.js';
import { createFileSessionStore } from '../../../src/sdk/core/session.js';
import { instantPauses } from '../../helpers/instant-pauses.js';
import { assertFetch, mockFetch, restoreFetch } from '../../helpers/mock-fetch.js';

import type sinon from 'sinon';

const ROOT = join(import.meta.dirname, '..', '..', '..');

const deviceBody = {
    device_code: 'test-device-code',
    expires_in: 300,
    interval: 0,
    user_code: 'TEST-CODE',
    verification_uri: 'https://auth.adapty.io/activate',
    verification_uri_complete: 'https://auth.adapty.io/activate?code=TEST-CODE',
};

const tokenBody = {
    access_token: 'new-token',
    expires_in: 86_400,
    token_type: 'Bearer',
    user: { name: 'Test User' },
};

describe('auth login', () => {
    const pauses = instantPauses();
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        delete process.env.ADAPTY_TOKEN;
        fetchStub = mockFetch([deviceBody, tokenBody]);
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_APP_URL;
    });

    /** The link is printed before any polling starts, so an expired code cuts the wait short. */
    const stubShownLinkOnly = (): void => {
        restoreFetch(fetchStub);
        fetchStub = mockFetch([{ ...deviceBody, expires_in: 0 }]);
    };

    it('calls POST /auth/device then POST /auth/token', async () => {
        await runCommand('auth login');
        expect(fetchStub.callCount).to.equal(2);
        expect(pauses(), 'the wait before the first poll').to.deep.equal([5000]);
        assertFetch({ body: { client_id: 'adapty-cli' }, callIndex: 0, method: 'POST', path: '/auth/device/', stub: fetchStub });

        assertFetch({
            body: {
                client_id: 'adapty-cli',
                device_code: 'test-device-code',
                grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            },
            callIndex: 1,
            method: 'POST',
            path: '/auth/token/',
            stub: fetchStub,
        });
    });

    /** The token answer of the login, with the user the server sent. */
    const stubTokenUser = (user: Record<string, unknown>): void => {
        restoreFetch(fetchStub);
        fetchStub = mockFetch([deviceBody, { ...tokenBody, user }]);
    };

    const accountLines = [
        { expected: 'Authenticated as Ann', title: 'the name when there is one', user: { email: 'user@example.com', name: 'Ann' } },
        { expected: 'Authenticated as user@example.com', title: 'the email when the name is empty', user: { email: 'user@example.com', name: '' } },
        { expected: 'Authenticated as user@example.com', title: 'the email when the name is blank', user: { email: 'user@example.com', name: '  ' } },
        { expected: 'Authenticated', title: 'no account when the name is empty and the email is null', user: { email: null, name: '' } },
        { expected: 'Authenticated', title: 'no account when an older server sends an empty name and no email', user: { name: '' } },
        { expected: 'Authenticated', title: 'no account when the name and the email are empty', user: { email: '', name: '' } },
    ];

    for (const { expected, title, user } of accountLines) {
        it(`names the account it authenticated by ${title}`, async () => {
            stubTokenUser(user);

            const { error, stdout } = await runCommand('auth login');

            expect(error).to.equal(undefined);
            expect(stdout.split('\n')).to.include(expected);
        });
    }

    const storedAccountLines = [
        {
            expected: 'Already authenticated as old@example.com. Re-authenticating...',
            title: 'its email when its name is empty',
            user: { email: 'old@example.com', name: '' },
        },
        { expected: 'Already authenticated. Re-authenticating...', title: 'no account when it has neither', user: { name: '' } },
    ];

    for (const { expected, title, user } of storedAccountLines) {
        it(`names the account of the stored session by ${title}`, async () => {
            const config = await Config.load(ROOT);
            await createFileSessionStore(config.configDir).save({ token: 'old-token', user });

            const { stdout } = await runCommand('auth login');

            expect(stdout.split('\n')).to.include(expected);
        });
    }

    it('saves the email of the token answer with the session', async () => {
        stubTokenUser({ email: 'user@example.com', name: '' });

        await runCommand('auth login');

        const config = await Config.load(ROOT);
        const raw = await readFile(join(config.configDir, 'config.json'), 'utf8');

        expect(JSON.parse(raw)).to.deep.equal({ access_token: 'new-token', region: 'us', user: { email: 'user@example.com', name: '' } });
    });

    it('saves the session in the shape the untouched commands read', async () => {
        await runCommand('auth login');

        const config = await Config.load(ROOT);
        const raw = await readFile(join(config.configDir, 'config.json'), 'utf8');

        expect(JSON.parse(raw)).to.deep.equal({
            access_token: 'new-token',
            region: 'us',
            user: { name: 'Test User' },
        });

        expect(await resolveToken(config.configDir)).to.equal('new-token');
    });

    it('points the verification link at ADAPTY_APP_URL when one is configured', async () => {
        process.env.ADAPTY_APP_URL = 'http://localhost:3000';
        stubShownLinkOnly();

        const { stdout } = await runCommand('auth login');

        expect(stdout).to.contain('http://localhost:3000/activate?code=TEST-CODE');
        expect(stdout).to.not.contain('https://auth.adapty.io');
    });

    it('leaves the verification link as issued without ADAPTY_APP_URL', async () => {
        stubShownLinkOnly();

        const { stdout } = await runCommand('auth login');

        expect(stdout).to.contain('https://auth.adapty.io/activate?code=TEST-CODE');
    });
});
