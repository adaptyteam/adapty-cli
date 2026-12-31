import { APP_URL_ENV_VAR, appUrl } from '../../lib/app-url.js';

/**
 * The Builder UI line, on the dashboard of ADAPTY_APP_URL like the flow preview link. The flow id goes in as written
 * (a `<FLOW_ID>` placeholder stays readable). A value of ADAPTY_APP_URL that is not a URL must not hide the refusal
 * this line is part of, so the line says so in place of a link.
 */
const builderLine = (flowId: string): string => {
    let origin: string;

    try {
        origin = appUrl('/').origin;
    } catch {
        return `  • Builder UI: no link, ${APP_URL_ENV_VAR} is not a valid URL`;
    }

    return `  • Builder UI: ${origin}/flows/${flowId}/builder`;
};

/**
 * Where a flow is fixed: the two "• …" lines of the Builder UI of the flow and the flows agent skill. One text for
 * every message that sends the user there: a refused `flows publish` and the draft-flow refusal of a placement.
 */
export const flowFixLinks = (flowId: string): string =>
    `${builderLine(flowId)}\n  • Adapty flows agent skill: https://adapty.io/docs/flow-generator-skill`;
