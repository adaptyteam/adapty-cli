type Sign = Record<string, string> | string;

const HEADER_SAFE_NAME = /^[\w.@-]{1,64}$/;
const OFF = /^(?:0|false|no|off)$/i;
const ON = /^(?:1|true|yes|on)$/i;

const AGENTS_BY_PRIORITY: readonly (readonly [name: string, ...signs: Sign[]])[] = [
    ['amp', 'AMP_CURRENT_THREAD_ID'],
    ['workbuddy', 'WORKBUDDY_APPLICATION_NAME', 'WORKBUDDY_APP_NAME'],
    ['codebuddy', 'CODEBUDDY', 'CODEBUDDY_SESSION_ID', 'CODEBUDDY_PROJECT_DIR'],
    ['qwenwork', 'QODER_WORK_INTEGRATION_PRODUCT', 'QODERWORK_EXECUTION_ENV'],
    ['qoder-cli', 'QODER_CLI', 'QODERCN_CLI', 'QODER_AGENT', 'QODER_PROJECT_DIR'],
    ['zcode', 'ZCODE_SESSION_ID', 'ZCODE_PROJECT_DIR', 'ZCODE_RUNTIME_ENV'],
    ['droid', 'DROID_CLI', 'FACTORY_SESSION_ID', 'DROID_PROTECTED_PID', 'FACTORY_PROJECT_DIR', 'DROID_PROJECT_DIR'],
    ['muse-code', 'MUSE_RELEASE_INFO'],
    ['grok-build', 'GROK_AGENT', 'GROK_SESSION_ID'],
    ['oh-my-pi', 'OMPCODE', 'OMP_BASH_SESSION'],
    ['cowork', 'CLAUDE_CODE_IS_COWORK'],
    ['claude-code', 'CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT'],
    ['cursor', 'CURSOR_AGENT', 'CURSOR_SANDBOX', { CURSOR_EXTENSION_HOST_ROLE: 'agent-exec' }],
    ['qwen-code', 'QWEN_CODE'],
    ['vecli', 'VECLI_SANDBOX'],
    ['gemini-cli', 'GEMINI_CLI'],
    ['codex', 'CODEX_CI', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CODEX_SESSION_ID'],
    ['antigravity', 'ANTIGRAVITY_AGENT'],
    ['augment', 'AUGMENT_AGENT', 'AUGGIE_USER_TIMEZONE'],
    ['cline', 'CLINE_ACTIVE', 'CLINE_TASK_ID', 'CLINE_WRAPPER_PATH'],
    ['roo-code', 'ROO_CODE_TASK_ID', 'ROO_ACTIVE', 'ROO_CLI_RUNTIME'],
    ['crush', 'CRUSH'],
    ['iflow-cli', 'IFLOW_CLI'],
    ['warp', 'OZ_RUN_ID'],
    ['minimax-code', 'MAVIS_SESSION_TRANSFER_CLIENT', '__MAVIS_MCODE_TOOLS_BROKER_ENDPOINT'],
    ['pi', 'PI_CODING_AGENT', 'PI_SESSION_ID'],
    ['kiro', 'KIRO_SESSION_ID', 'KIRO_AGENT_PATH'],
    ['firebender', 'FIREBENDER_TERMINAL'],
    ['kilo-code', { KILO: '1' }],
    ['mimo-code', 'MIMOCODE', 'MIMOCODE_PID'],
    ['opencode', 'OPENCODE', 'OPENCODE_SESSION_ID', 'OPENCODE_PID'],
    ['trae', 'TRAE_AI_SHELL_ID'],
    ['goose', 'GOOSE_TERMINAL'],
    ['github-copilot', 'COPILOT_CLI', 'COPILOT_AGENT', 'COPILOT_AGENT_SESSION_ID', 'COPILOT_AGENT_JOB_ID'],
    ['deepseek-harness', { DSH_SHELL: '1' }],
    ['hermes-agent', 'HERMES_AGENT', 'HERMES_SESSION_ID'],
    ['openclaw', { OPENCLAW_SHELL: 'exec' }],
    ['junie', 'JUNIE_SHIM_PATH'],
    ['vtcode', { VTCODE: '1' }],
    ['kimi-code', 'KIMI_CODE_SESSION_ID'],
    ['mistral-vibe', 'VIBE_SESSION'],
    ['letta-code', 'LETTA_CONVERSATION_ID'],
    ['autohand', 'AUTOHAND_CLI'],
    ['fx', 'FX_AGENT', 'FX_SESSION_ID'],
    ['deepagents', 'DEEPAGENTS_CODE'],
    ['freehand', 'FREEHAND_SESSION'],
    ['aider', { OR_APP_NAME: 'Aider' }],
    ['openhands', { OR_APP_NAME: 'OpenHands' }],
    ['codewhale', 'CODEWHALE_AGENT_THREAD_ID', 'CODEWHALE_AGENT_PROJECT', 'CODEWHALE_AGENT_POSTURE'],
    ['frontier-agent', 'APODEX_SESSION_ID'],
    ['windsurf', 'WINDSURF_CASCADE_TERMINAL'],
    ['astrbot', 'ASTRBOT_CLI'],
    ['cue', 'MANUS_LONG_DESKTOP_WORKER', 'MANUS_OPERATOR_PLATFORM'],
    ['manus', 'MANUS_ADDON_RUNTIME_SPEC_PATH', 'MANUS_ADDON_RUNTIME_SPECS_REVISION'],
    ['doubao-work', 'DOUBAO_OFFICE_AGENT_NAME'],
    ['devin', 'DEVIN_DIR', 'DEVIN_DISABLE_HISTEXPAND'],
    ['instinct', 'INSTINCT_OUTER_TOOL_USE_ID'],
    ['jules', { HOME: '/home/jules', USER: 'swebot' }],
    ['zed', { GIT_PAGER: 'cat', PAGER: '', TERM_PROGRAM: 'zed' }, { GIT_PAGER: 'cat', PAGER: '', ZED_TERM: 'true' }],
];

function isPresent(sign: Sign, env: NodeJS.ProcessEnv): boolean {
    if (typeof sign === 'string') {
        const value = env[sign]?.trim() ?? '';

        return value !== '' && !OFF.test(value);
    }

    return Object.entries(sign).every(([name, value]) => env[name] === value);
}

export function detectCodingAgent(env: NodeJS.ProcessEnv): string | undefined {
    const named = env.AI_AGENT?.trim() ?? '';

    if (OFF.test(named)) {
        return undefined;
    }

    if (HEADER_SAFE_NAME.test(named) && !ON.test(named)) {
        return named;
    }

    return AGENTS_BY_PRIORITY.find(([, ...signs]) => signs.some(sign => isPresent(sign, env)))?.[0];
}
