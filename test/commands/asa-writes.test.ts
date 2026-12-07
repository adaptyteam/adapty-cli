import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCommand } from '@oclif/test';
import { expect } from 'chai';

import {
    ASA_API_BASE,
    assertFetch,
    mockFetch,
    mockFetchFailure,
    restoreFetch,
    TEST_APP_ID,
    TEST_RESOURCE_ID,
} from '../helpers/mock-fetch.js';

import type sinon from 'sinon';

const CAMPAIGN_OK = { campaign: { campaign_id: 777, internal_id: TEST_RESOURCE_ID, name: 'Winter push', status: 'ENABLED' }, errors: [] };
const AD_GROUP_OK = { ad_group: { internal_id: TEST_RESOURCE_ID, name: 'Brand terms' }, errors: [] };
const AD_OK = { ad: { internal_id: TEST_RESOURCE_ID, name: 'Summer ad' }, errors: [] };
const KEYWORDS_OK = { errors: [], is_validation_failure: false, keywords: [{ internal_id: TEST_RESOURCE_ID, text: 'running shoes' }] };
const NEGATIVES_OK = { errors: [], is_validation_failure: false, negative_keywords: [{ internal_id: TEST_RESOURCE_ID, text: 'free' }] };

const INVOICE_FLAGS
    = '--invoice-advertiser "Acme Inc" --invoice-order-number PO-42 --invoice-contact-name "Jane Doe" --invoice-contact-email jane@acme.com --invoice-billing-email billing@acme.com';

const INVOICE_BODY = {
    billing_contact_email: 'billing@acme.com',
    buyer_email: 'jane@acme.com',
    buyer_name: 'Jane Doe',
    client_name: 'Acme Inc',
    order_number: 'PO-42',
};

const unwrap = (stderr: string) => stderr.replaceAll(/\s*[›»]\s*/g, ' ').replaceAll(/\s+/g, ' ');

const notRunning = (reasons: string[]) => ({
    campaign: { ...CAMPAIGN_OK.campaign, serving_state_reasons: reasons, serving_status: 'NOT_RUNNING' },
    errors: [],
});

describe('asa writes', () => {
    let fetchStub: sinon.SinonStub;

    beforeEach(() => {
        process.env.ADAPTY_TOKEN = 'dev_live_test';
        delete process.env.ADAPTY_ASA_API_URL;
    });

    afterEach(() => {
        restoreFetch(fetchStub);
        delete process.env.ADAPTY_TOKEN;
    });

    it('campaigns create sends the flat body with money objects', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);

        await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name "Winter push" --adam-id 123456 --country US --country GB --daily-budget 50`,
        );

        assertFetch({
            base: ASA_API_BASE,
            body: {
                ad_channel_type: 'SEARCH',
                adam_id: 123_456,
                billing_event: 'TAPS',
                campaign_group_id: TEST_APP_ID,
                countries_or_regions: ['US', 'GB'],
                daily_budget_amount: { amount: '50', currency: 'USD' },
                name: 'Winter push',
                supply_sources: ['APPSTORE_SEARCH_RESULTS'],
            },
            callIndex: 0,
            method: 'POST',
            path: '/campaigns/',
            stub: fetchStub,
        });
    });

    it('refuses to write from a script unless --yes is passed', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);

        const { stderr } = await runCommand(
            `asa campaigns create --currency USD --json --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50`,
        );

        expect(stderr).to.contain('--yes');
        expect(stderr).to.contain('POST /campaigns/');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns create refuses an amount that is not a number', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);

        const { error } = await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50usd`,
        );

        expect(error?.message).to.contain('plain numbers');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns have no lifetime budget flag', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK, CAMPAIGN_OK]);

        const created = await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --budget 980`,
        );

        expect(created.error?.message).to.contain('--budget');

        const updated = await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --budget 980`);
        expect(updated.error?.message).to.contain('--budget');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns carry target CPA and bidding strategy when asked', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK, CAMPAIGN_OK]);

        await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --target-cpa 3.50 --bidding-strategy MAX_CONVERSIONS`,
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const created = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(created.target_cpa).to.deep.equal({ amount: '3.50', currency: 'USD' });
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(created.bidding_strategy).to.equal('MAX_CONVERSIONS');

        await runCommand(`asa campaigns update --currency USD --yes ${TEST_RESOURCE_ID} --target-cpa 2`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const updated = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(updated).to.deep.equal({ target_cpa: { amount: '2', currency: 'USD' } });
    });

    it('campaigns update sends only the mentioned fields', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);
        await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --status PAUSED`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.equal({ status: 'PAUSED' });
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'PUT', path: `/campaigns/${TEST_RESOURCE_ID}/`, stub: fetchStub });
    });

    it('campaigns update refuses an empty change without a request', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);
        const { error } = await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID}`);
        expect(error?.message).to.contain('Nothing to change');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns create and update send the campaign type, a value with a space included', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK, CAMPAIGN_OK]);

        await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --campaign-type "Max Conversions"`,
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const created = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(created.campaign_type).to.equal('Max Conversions');

        await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --campaign-type Generic`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const updated = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(updated).to.deep.equal({ campaign_type: 'Generic' });
        assertFetch({ base: ASA_API_BASE, callIndex: 1, method: 'PUT', path: `/campaigns/${TEST_RESOURCE_ID}/`, stub: fetchStub });
    });

    it('campaigns create and update refuse an unknown campaign type without a request', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK, CAMPAIGN_OK]);

        const created = await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --campaign-type Search`,
        );

        const updated = await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --campaign-type generic`);

        expect(created.error?.message).to.contain('--campaign-type');
        expect(updated.error?.message).to.contain('--campaign-type');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('ad-groups create and update carry only their own fields', async () => {
        fetchStub = mockFetch([AD_GROUP_OK, AD_GROUP_OK]);
        await runCommand(`asa ad-groups create --currency USD --yes --campaign ${TEST_RESOURCE_ID} --name "Brand terms" --default-bid 1.20`);
        await runCommand(`asa ad-groups update --currency USD --yes ${TEST_RESOURCE_ID} --default-bid 1.50`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const createBody = JSON.parse(fetchStub.getCall(0).args[1].body as string);

        expect(createBody).to.deep.include({
            campaign_id: TEST_RESOURCE_ID,
            default_bid_amount: { amount: '1.20', currency: 'USD' },
            name: 'Brand terms',
        });

        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/ad-groups/', stub: fetchStub });
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const updateBody = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(updateBody).to.deep.equal({ default_bid_amount: { amount: '1.50', currency: 'USD' } });
    });

    it('ad-groups create supplies what Apple demands: a pricing model and a start time', async () => {
        fetchStub = mockFetch([AD_GROUP_OK, AD_GROUP_OK]);
        await runCommand(`asa ad-groups create --currency USD --yes --campaign ${TEST_RESOURCE_ID} --name AG --default-bid 1`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const defaults = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(defaults.pricing_model).to.equal('CPC');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(defaults.start_time).to.match(/^\d{4}-\d{2}-\d{2}T00:00:00Z$/);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(defaults.end_time).to.equal(undefined);

        await runCommand(
            `asa ad-groups create --currency USD --yes --campaign ${TEST_RESOURCE_ID} --name AG --default-bid 1 --pricing-model CPM --start-time 2026-09-01 --end-time 2026-09-30`,
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const explicit = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(explicit.pricing_model).to.equal('CPM');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(explicit.start_time).to.equal('2026-09-01T00:00:00Z');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(explicit.end_time).to.equal('2026-09-30T00:00:00Z');
    });

    it('ad-groups update passes a schedule only when asked', async () => {
        fetchStub = mockFetch([AD_GROUP_OK]);
        await runCommand(`asa ad-groups update --yes ${TEST_RESOURCE_ID} --start-time 2026-09-01`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.equal({ start_time: '2026-09-01T00:00:00Z' });
    });

    it('ad-groups create refuses a malformed date before the network', async () => {
        fetchStub = mockFetch([AD_GROUP_OK]);

        const { error } = await runCommand(
            `asa ad-groups create --currency USD --yes --campaign ${TEST_RESOURCE_ID} --name AG --default-bid 1 --start-time 01.09.2026`,
        );

        expect(error?.message).to.contain('YYYY-MM-DD');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('ad-groups create --automated sends the automated group without a schedule or a bid', async () => {
        fetchStub = mockFetch([AD_GROUP_OK]);
        await runCommand(`asa ad-groups create --yes --campaign ${TEST_RESOURCE_ID} --name "Automated Max Conv" --automated`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);

        expect(body).to.deep.equal({
            automated_keywords_opt_in: true,
            automated_keywords_required: true,
            campaign_id: TEST_RESOURCE_ID,
            name: 'Automated Max Conv',
            pricing_model: 'CPC',
        });
    });

    it('ad-groups create demands --default-bid unless --automated and refuses a schedule on an automated group', async () => {
        fetchStub = mockFetch([AD_GROUP_OK]);
        const noBid = await runCommand(`asa ad-groups create --yes --campaign ${TEST_RESOURCE_ID} --name AG`);
        expect(noBid.error?.message).to.contain('--default-bid is required unless --automated');

        const scheduled = await runCommand(
            `asa ad-groups create --yes --campaign ${TEST_RESOURCE_ID} --name AG --automated --start-time 2026-09-01`,
        );

        expect(scheduled.error?.message).to.contain('--start-time');

        const paused = await runCommand(
            `asa ad-groups create --yes --campaign ${TEST_RESOURCE_ID} --name AG --automated --status PAUSED`,
        );

        expect(paused.error?.message).to.contain('must be ENABLED');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns carry Invoicing Options as one snake_case object, only when asked', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK, CAMPAIGN_OK, CAMPAIGN_OK]);

        await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 ${INVOICE_FLAGS}`,
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const created = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(created.loc_invoice_details).to.deep.equal(INVOICE_BODY);

        await runCommand(`asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const plain = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(plain).to.not.have.property('loc_invoice_details');

        await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} ${INVOICE_FLAGS}`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const updated = JSON.parse(fetchStub.getCall(2).args[1].body as string);
        expect(updated).to.deep.equal({ loc_invoice_details: INVOICE_BODY });
    });

    it('campaigns refuse a partial set of Invoicing Options before the network', async () => {
        fetchStub = mockFetch([CAMPAIGN_OK]);

        const { error } = await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --invoice-advertiser Acme --invoice-order-number PO-42 --invoice-contact-name Jane`,
        );

        expect(error?.message).to.contain('--invoice-contact-email');
        expect(error?.message).to.contain('--invoice-billing-email');
        expect(error?.message).to.not.contain('--invoice-advertiser');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('campaigns explain why a campaign is not running and how to fix it', async () => {
        fetchStub = mockFetch([
            notRunning(['AUTOMATED_KEYWORDS_REQUIRED_AD_GROUP_MISSING']),
            notRunning(['MISSING_BO_OR_INVOICING_FIELDS', 'SOMETHING_ELSE']),
            notRunning(['PAUSED_BY_USER']),
            notRunning(['AUTOMATED_KEYWORDS_REQUIRED_AD_GROUP_MISSING']),
        ]);

        const created = await runCommand(
            `asa campaigns create --currency USD --yes --org ${TEST_APP_ID} --name x --adam-id 1 --country US --daily-budget 50 --bidding-strategy MAX_CONVERSIONS`,
        );

        expect(unwrap(created.stderr)).to.contain(
            `ad-groups create --campaign ${TEST_RESOURCE_ID} --name "Automated Max Conv" --automated`,
        );

        expect(created.stderr).to.not.contain('Not serving');

        const updated = await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --status ENABLED`);
        expect(unwrap(updated.stderr)).to.contain(`campaigns update ${TEST_RESOURCE_ID} --invoice-advertiser`);
        expect(unwrap(updated.stderr)).to.contain('Not serving: SOMETHING_ELSE');
        expect(updated.stderr).to.not.contain('Not serving: MISSING_BO');

        const paused = await runCommand(`asa campaigns update --yes ${TEST_RESOURCE_ID} --status PAUSED`);
        expect(unwrap(paused.stderr)).to.contain(`campaigns update ${TEST_RESOURCE_ID} --status ENABLED`);
        expect(unwrap(paused.stderr)).to.contain('ad-groups update ... --status ENABLED');
        expect(unwrap(paused.stderr)).to.contain('keywords update ... --status ACTIVE');
        expect(paused.stderr).to.not.contain('Not serving');

        const asJson = await runCommand(`asa campaigns update --yes --json ${TEST_RESOURCE_ID} --status ENABLED`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(JSON.parse(asJson.stdout).campaign.serving_status).to.equal('NOT_RUNNING');
        expect(asJson.stderr).to.not.contain('--automated');
    });

    it('keywords add turns repeated --text into one batch', async () => {
        fetchStub = mockFetch([KEYWORDS_OK]);

        const { stdout } = await runCommand(
            `asa keywords add --currency USD --yes --ad-group ${TEST_RESOURCE_ID} --text "running shoes" --text "trail shoes" --bid 1.20 --match-type EXACT`,
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.keywords).to.have.length(2);

        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.keywords[0]).to.deep.equal({
            ad_group_id: TEST_RESOURCE_ID,
            bid_amount: { amount: '1.20', currency: 'USD' },
            match_type: 'EXACT',
            status: 'ACTIVE',
            text: 'running shoes',
        });

        expect(stdout).to.contain('1 keywords applied, 0 rejected');
    });

    it('keywords add marks Keyword Suggester keywords with origin, and only when asked', async () => {
        fetchStub = mockFetch([KEYWORDS_OK, KEYWORDS_OK]);

        await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text "meditation app" --origin keyword_suggester`);
        await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text "meditation app"`);

        const sent = (call: number) =>
            JSON.parse((fetchStub.getCall(call).args[1] as { body: string }).body) as Record<string, unknown>;

        const tagged = sent(0);
        const plain = sent(1);
        expect(tagged.origin).to.equal('keyword_suggester');
        expect(plain).to.not.have.property('origin');
    });

    it('keywords add refuses an origin other than keyword_suggester before the network', async () => {
        fetchStub = mockFetch([KEYWORDS_OK]);

        const { error } = await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text a --origin web`);

        expect(error?.message).to.contain('keyword_suggester');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('keywords add reads a file and merges it with --text', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'asa-cli-'));
        const path = join(dir, 'keywords.txt');
        await writeFile(path, 'from file\n\n  second one  \n');
        fetchStub = mockFetch([KEYWORDS_OK]);
        await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text inline --from-file ${path}`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.keywords.map((item: { text: string }) => item.text)).to.deep.equal(['inline', 'from file', 'second one']);
    });

    it('keywords add refuses an empty batch and one over the cap', async () => {
        fetchStub = mockFetch([KEYWORDS_OK]);
        const empty = await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID}`);
        expect(empty.error?.message).to.contain('at least one --text');
        const texts = Array.from({ length: 101 }, (_, index) => `--text kw${index}`).join(' ');
        const overCap = await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} ${texts}`);
        expect(overCap.error?.message).to.contain('at most 100');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('keywords add reports the rejected half of a partial batch', async () => {
        fetchStub = mockFetch([
            {
                errors: [{ apple_error_message: 'Duplicate keyword', input_ref: 1 }],
                is_validation_failure: false,
                keywords: [{ internal_id: TEST_RESOURCE_ID }],
            },
        ]);

        const { stdout } = await runCommand(`asa keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text a --text b`);
        expect(stdout).to.contain('1 keywords applied, 1 rejected');
        expect(stdout).to.contain('Duplicate keyword (item 2)');
    });

    it('keywords update applies one change to several ids', async () => {
        fetchStub = mockFetch([KEYWORDS_OK]);
        await runCommand(`asa keywords update --yes ${TEST_RESOURCE_ID} ${TEST_APP_ID} --status PAUSED`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);

        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.keywords).to.deep.equal([
            { internal_id: TEST_RESOURCE_ID, status: 'PAUSED' },
            { internal_id: TEST_APP_ID, status: 'PAUSED' },
        ]);

        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'PUT', path: '/keywords/', stub: fetchStub });
    });

    it('keywords update refuses to give many keywords the same text', async () => {
        fetchStub = mockFetch([KEYWORDS_OK]);
        const { error } = await runCommand(`asa keywords update --yes ${TEST_RESOURCE_ID} ${TEST_APP_ID} --text same`);
        expect(error?.message).to.contain('one at a time');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('negative keywords pick the scope from the parent flag', async () => {
        fetchStub = mockFetch([NEGATIVES_OK, NEGATIVES_OK, NEGATIVES_OK]);
        await runCommand(`asa negative-keywords add --yes --ad-group ${TEST_RESOURCE_ID} --text free`);
        await runCommand(`asa negative-keywords add --yes --campaign ${TEST_RESOURCE_ID} --text free`);
        await runCommand(`asa negative-keywords add --yes --campaign ${TEST_RESOURCE_ID} --all-ad-groups --text free`);

        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- FIXME if you see this
        const bodies = [0, 1, 2].map(index => JSON.parse(fetchStub.getCall(index).args[1].body as string));
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[0].scope).to.equal('AD_GROUP');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[0].negative_keywords[0].ad_group_id).to.equal(TEST_RESOURCE_ID);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[0].negative_keywords[0].campaign_id).to.equal(undefined);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[1].scope).to.equal('CAMPAIGN');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[1].negative_keywords[0].campaign_id).to.equal(TEST_RESOURCE_ID);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(bodies[2].scope).to.equal('ALL_CAMPAIGN_AD_GROUPS');
    });

    it('negative keywords refuse both parents at once', async () => {
        fetchStub = mockFetch([NEGATIVES_OK]);

        const { error } = await runCommand(
            `asa negative-keywords add --yes --ad-group ${TEST_RESOURCE_ID} --campaign ${TEST_APP_ID} --text free`,
        );

        expect(error?.message).to.contain('cannot also be provided');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('ads create sends the ad group and creative, update only the touched fields', async () => {
        fetchStub = mockFetch([AD_OK, AD_OK]);
        await runCommand(`asa ads create --yes --ad-group ${TEST_RESOURCE_ID} --creative-id 4321 --name "Summer ad"`);
        await runCommand(`asa ads update --yes ${TEST_RESOURCE_ID} --status PAUSED`);

        assertFetch({
            base: ASA_API_BASE,
            body: { ad_group_id: TEST_RESOURCE_ID, creative_id: 4321, name: 'Summer ad' },
            callIndex: 0,
            method: 'POST',
            path: '/ads/',
            stub: fetchStub,
        });

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const updateBody = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(updateBody).to.deep.equal({ status: 'PAUSED' });
    });

    it('product-pages sync posts with --yes and carries an idempotency key', async () => {
        fetchStub = mockFetch([
            { accepted_at: '2026-08-03T10:00:00Z', message: 'queued', org_targets: 2, replayed: false, state: 'accepted', sync_id: 'x' },
        ]);

        await runCommand('asa product-pages sync --yes --adam-id 123456');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.equal({ adam_id: 123_456 });
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const headers = fetchStub.getCall(0).args[1].headers as Record<string, string>;
        expect(headers['Idempotency-Key']).to.be.a('string').and.not.equal('');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/product-pages/sync/', stub: fetchStub });
    });

    it('product-pages sync refuses without --yes when nobody can answer', async () => {
        fetchStub = mockFetch([{}]);
        const { error, stderr } = await runCommand('asa product-pages sync');
        expect(error?.oclif?.exit).to.equal(2);
        expect(stderr).to.contain('POST /product-pages/sync/');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('automations create reads the rule from a file and can request the first run', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'asa-cli-'));
        const path = join(dir, 'rule.json');

        await writeFile(
            path,
            JSON.stringify({
                actions: [{ params: { mode: 'value', type: 'increase_by', value: 10 }, type: 'change-bid' }],
                conditions: [],
                name: 'pause expensive',
                operate_with: 'targeting-keyword',
                status: 1,
            }),
        );

        fetchStub = mockFetch([{ automation: { id: TEST_RESOURCE_ID, name: 'pause expensive' } }]);
        await runCommand(`asa automations create --yes --file ${path} --run-now`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.name).to.equal('pause expensive');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.run_immediately).to.equal(true);
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/automations/', stub: fetchStub });
    });

    it('automations create rejects a file that is not JSON', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'asa-cli-'));
        const path = join(dir, 'rule.json');
        await writeFile(path, 'not json at all');
        fetchStub = mockFetch([{}]);
        const { error } = await runCommand(`asa automations create --yes --file ${path}`);
        expect(error?.message).to.contain('not valid JSON');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('automations update maps --stop to status 0 and refuses an id inside the file', async () => {
        fetchStub = mockFetch([{ automation: { id: TEST_RESOURCE_ID } }]);
        await runCommand(`asa automations update --yes ${TEST_RESOURCE_ID} --stop`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.equal({ status: 0 });

        const dir = await mkdtemp(join(tmpdir(), 'asa-cli-'));
        const path = join(dir, 'rule.json');
        await writeFile(path, JSON.stringify({ internal_id: TEST_RESOURCE_ID, name: 'x' }));
        const { error } = await runCommand(`asa automations update --yes ${TEST_RESOURCE_ID} --file ${path}`);
        expect(error?.message).to.contain('Remove internal_id');
    });

    it('automations run passes dry_run as a query flag', async () => {
        fetchStub = mockFetch([{ automation_id: TEST_RESOURCE_ID, dry_run: true, run_id: 'run-42' }]);
        const { stdout } = await runCommand(`asa automations run --yes ${TEST_RESOURCE_ID} --dry-run`);

        assertFetch({
            base: ASA_API_BASE,
            callIndex: 0,
            method: 'POST',
            path: `/automations/${TEST_RESOURCE_ID}/run/`,
            query: { dry_run: 'true' },
            stub: fetchStub,
        });

        expect(stdout).to.contain('Dry run queued');
        expect(stdout).to.contain('run-42');
    });

    it('metrics posts the period and the resolved metric names', async () => {
        fetchStub = mockFetch([{ data: [], meta: { pagination: { count: 0, page: 1, pages: 1 } } }]);
        await runCommand('asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --metric spend --metric roas');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.include({ date_from: '2026-07-01', date_to: '2026-07-31', entity: 'campaign', order: 'desc' });
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.metrics).to.deep.equal(['spend', 'roas']);
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/metrics/', stub: fetchStub });
    });

    it('metrics sends the requested renewal windows and caps them client-side', async () => {
        fetchStub = mockFetch([{ data: [], meta: { pagination: { count: 0, page: 1, pages: 1 } } }]);

        await runCommand(
            'asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --metric roas --by-days 7 --by-days 90',
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        expect(body.by_days).to.deep.equal([7, 90]);

        await runCommand(
            'asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --metric roas --by-days 90 --order-by gross_roas --order-by-day 90',
        );

        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const ranked = JSON.parse(fetchStub.getCall(1).args[1].body as string);
        expect(ranked).to.deep.include({ order_by: 'gross_roas', order_by_day: 90 });

        const byDays = Array.from({ length: 17 }, (_, index) => `--by-days ${index}`).join(' ');

        const { error } = await runCommand(
            `asa metrics --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 --metric spend ${byDays}`,
        );

        expect(error?.message).to.contain('At most 16');
        expect(fetchStub.callCount).to.equal(2);
    });

    it('metrics flags the renewal windows the date range has not reached yet', async () => {
        fetchStub = mockFetch([{ data: [], meta: { max_valid_day: 39, pagination: { count: 0, page: 1, pages: 1 } } }]);

        const { stdout } = await runCommand(
            'asa metrics --entity campaign --date-from 2026-08-01 --date-to 2026-08-31 --metric roas --by-days 30 --by-days 90',
        );

        expect(stdout).to.contain('has not reached yet are null');
    });

    it('metrics stays quiet when every requested window has been reached', async () => {
        fetchStub = mockFetch([
            { data: [], meta: { max_valid_day: 200, pagination: { count: 0, page: 1, pages: 1 } } },
        ]);

        const { stdout } = await runCommand(
            'asa metrics --entity campaign --date-from 2026-01-01 --date-to 2026-01-31 --metric roas --by-days 30 --by-days 90',
        );

        expect(stdout).to.not.contain('has not reached yet');
    });

    it('metrics overview caps the renewal windows client-side', async () => {
        fetchStub = mockFetch([{}]);
        const byDays = Array.from({ length: 17 }, (_, index) => `--by-days ${index}`).join(' ');

        const { error } = await runCommand(
            `asa metrics overview --entity campaign --date-from 2026-07-01 --date-to 2026-07-31 ${byDays}`,
        );

        expect(error?.message).to.contain('At most 16');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('competitors summary posts the parsed app ids and prints the totals', async () => {
        fetchStub = mockFetch([
            {
                byApps: [],
                total: {
                    competitorsCount: 3,
                    countriesAsaCount: 12,
                    countriesWithAsaTerms: 9,
                    mostContestedTerms: [{ competitorCount: 2, maxSov: '41.20', term: 'meditation' }],
                    topAppsByPerformance: [
                        { adamId: 1_668_337_467, avgSov: '17.50', countries: ['US', 'GB'], iconUrl: null, name: 'Calm', termsCount: 84 },
                    ],
                    totalUniqueTerms: 240,
                },
            },
        ]);

        const { stdout } = await runCommand('asa competitors summary --app-ids 1668337467,6503873027');
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- FIXME if you see this
        const body = JSON.parse(fetchStub.getCall(0).args[1].body as string);
        expect(body).to.deep.equal({ app_ids: [1_668_337_467, 6_503_873_027] });
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'POST', path: '/competitors/summary/', stub: fetchStub });
        expect(stdout).to.contain('Competitors Count: 3');
        expect(stdout).to.contain('Top apps by performance:');
        expect(stdout).to.contain('Avg Sov: 17.50');
        expect(stdout).to.contain('Most contested terms:');
        expect(stdout).to.contain('Term: meditation');
    });

    it('competitors summary refuses a bad app id list before the network', async () => {
        fetchStub = mockFetch([{}]);
        const overCap = await runCommand('asa competitors summary --app-ids 1,2,3,4,5,6');
        expect(overCap.error?.message).to.contain('1 to 5');
        const empty = await runCommand('asa competitors summary --app-ids ,');
        expect(empty.error?.message).to.contain('1 to 5');
        const notNumbers = await runCommand('asa competitors summary --app-ids abc,123');
        expect(notNumbers.error?.message).to.contain('numbers');
        expect(fetchStub.callCount).to.equal(0);
    });

    it('connect asks the ASA host for the authorization link', async () => {
        fetchStub = mockFetchFailure(
            {
                errors: [
                    {
                        error_code: 'ads_manager_subscription_required',
                        message: 'An active Adapty Ads Manager subscription is required to use the CLI.',
                    },
                ],
            },
            { status: 402 },
        );

        const { error } = await runCommand('asa connect');
        assertFetch({ base: ASA_API_BASE, callIndex: 0, method: 'GET', path: '/apple/oauth/', stub: fetchStub });
        expect(error?.message).to.contain('subscription is required');
        expect(fetchStub.callCount).to.equal(1);
    });

    it('connect refuses to start without a token', async () => {
        delete process.env.ADAPTY_TOKEN;
        fetchStub = mockFetch([{ auth_url: 'https://appleid.apple.com/auth?state=abc' }]);
        const { error } = await runCommand('asa connect');
        expect(error?.message).to.contain('adapty auth login');
        expect(fetchStub.callCount).to.equal(0);
    });
});
