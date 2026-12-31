// Admission: external behavior. The Builder UI link of a flow refusal follows ADAPTY_APP_URL, like the flow preview
// link, and an empty ADAPTY_APP_URL acts as no value.
import { expect } from 'chai';

import { flowFixLinks } from '../../../src/cli/views/flow-links.js';
import { APP_URL_ENV_VAR, appUrl } from '../../../src/lib/app-url.js';

const FLOW_ID = '11111111-2222-3333-4444-555555555555';
const SKILL_LINE = '  • Adapty flows agent skill: https://adapty.io/docs/flow-generator-skill';

describe('flow fix links', () => {
    afterEach(() => {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- the variable is set per row
        delete process.env[APP_URL_ENV_VAR];
    });

    const rows: { appUrl: string | undefined; flowId: string; id: string; origin: string }[] = [
        { appUrl: 'http://localhost:3000', flowId: FLOW_ID, id: 'E1 local dashboard', origin: 'http://localhost:3000' },
        {
            appUrl: 'https://app.dev.example.com/some/path',
            flowId: FLOW_ID,
            id: 'E2 origin only',
            origin: 'https://app.dev.example.com',
        },
        { appUrl: undefined, flowId: FLOW_ID, id: 'E3 no value', origin: 'https://app.adapty.io' },
        { appUrl: '', flowId: FLOW_ID, id: 'E4 empty value', origin: 'https://app.adapty.io' },
        { appUrl: 'http://localhost:3000', flowId: '<FLOW_ID>', id: 'placeholder id', origin: 'http://localhost:3000' },
    ];

    for (const row of rows) {
        it(`${row.id}: the Builder UI link and the preview link use one origin`, () => {
            if (row.appUrl !== undefined) {
                process.env[APP_URL_ENV_VAR] = row.appUrl;
            }

            expect(flowFixLinks(row.flowId)).to.equal(
                `  • Builder UI: ${row.origin}/flows/${row.flowId}/builder\n${SKILL_LINE}`,
            );

            expect(appUrl('/flow-preview').origin).to.equal(row.origin);
        });
    }

    it('a value that is not a URL keeps both lines and names the variable in place of the link', () => {
        process.env[APP_URL_ENV_VAR] = 'not a url';

        expect(flowFixLinks(FLOW_ID)).to.equal(
            `  • Builder UI: no link, ${APP_URL_ENV_VAR} is not a valid URL\n${SKILL_LINE}`,
        );
    });
});
