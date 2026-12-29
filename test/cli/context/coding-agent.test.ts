import { expect } from 'chai';

import { detectCodingAgent } from '../../../src/cli/context/coding-agent.js';

describe('detectCodingAgent', () => {
    it('names nobody in a plain terminal', () => {
        for (const env of [{}, { TERM_PROGRAM: 'zed', ZED_TERM: 'true' }, { CURSOR_TRACE_ID: 'x', TERM_PROGRAM: 'vscode' }, { ANTIGRAVITY_CLI_ALIAS: 'agy' }, { LETTA_AGENT_ID: 'agent-x' }]) {
            expect(detectCodingAgent(env)).to.equal(undefined);
        }
    });

    for (const name of ['claude-code', 'claude-code_2-1-358_agent', 'devin@1', 'my.agent', 'a'.repeat(64)]) {
        it(`takes the name ${name} from AI_AGENT`, () => {
            expect(detectCodingAgent({ AI_AGENT: name, CODEX_CI: '1' })).to.equal(name);
        });
    }

    it('drops the spaces and line breaks around AI_AGENT', () => {
        expect(detectCodingAgent({ AI_AGENT: ' my-agent\r\n' })).to.equal('my-agent');
    });

    for (const value of ['', ' ', 'two words', 'name\r\nx-injected: 1', 'агент', 'a/b', 'a'.repeat(65), '1', 'true']) {
        it(`looks at the other variables when AI_AGENT is ${JSON.stringify(value)}`, () => {
            expect(detectCodingAgent({ AI_AGENT: value })).to.equal(undefined);
            expect(detectCodingAgent({ AI_AGENT: value, CODEX_CI: '1' })).to.equal('codex');
        });
    }

    for (const value of ['0', '0 ', 'false', 'No', 'off']) {
        it(`names nobody when AI_AGENT is ${JSON.stringify(value)}`, () => {
            expect(detectCodingAgent({ AI_AGENT: value, CODEX_CI: '1' })).to.equal(undefined);
        });
    }

    for (const value of ['', ' ', '0', 'false']) {
        it(`does not count a variable set to ${JSON.stringify(value)}`, () => {
            expect(detectCodingAgent({ CODEX_CI: value })).to.equal(undefined);
        });
    }

    for (const [name, env] of [
        ['claude-code', { CLAUDECODE: '1' }],
        ['codex', { CODEX_CI: '1' }],
        ['cursor', { CURSOR_AGENT: '1' }],
        ['gemini-cli', { GEMINI_CLI: '1' }],
        ['github-copilot', { COPILOT_CLI: '1' }],
        ['droid', { FACTORY_SESSION_ID: 'some-id' }],
        ['aider', { OR_APP_NAME: 'Aider' }],
        ['zed', { GIT_PAGER: 'cat', PAGER: '', TERM_PROGRAM: 'zed' }],
    ] as const) {
        it(`names ${name} from ${Object.keys(env).join(', ')}`, () => {
            expect(detectCodingAgent(env)).to.equal(name);
        });
    }

    it('names a fork, not the agent whose variables it also sets', () => {
        expect(detectCodingAgent({ CLAUDE_CODE_IS_COWORK: '1', CLAUDECODE: '1' })).to.equal('cowork');
        expect(detectCodingAgent({ KILO: '1', OPENCODE: '1' })).to.equal('kilo-code');
        expect(detectCodingAgent({ AUGGIE_USER_TIMEZONE: 'UTC', PI_CODING_AGENT: 'true' })).to.equal('augment');
        expect(detectCodingAgent({ CLAUDECODE: '1', CODEBUDDY: '1' })).to.equal('codebuddy');
    });
});
