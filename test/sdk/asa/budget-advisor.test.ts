import { expect } from 'chai';

import {
    canDismiss,
    commentLength,
    planApply,
    planDismiss,
    recommendedVariant,
    sameVersion,
    validateApplyInput,
    validateDismissInput,
    validateJournal,
} from '../../../src/sdk/asa/index.js';

import type { AdvisorAction, AdvisorDetail, AdvisorRecommendation, ApplyInput } from '../../../src/sdk/asa/index.js';

const V1 = '2026-12-09T09:31:12.345678Z';
const V2 = '2026-12-10T09:30:00.000000Z';
const CAMPAIGN = '770e8400-e29b-41d4-a716-446655440002';

const variant = (id: string, budget: string) => ({
    daily_budget: budget,
    extra_spend_month_usd: { high: 1, low: 1, mid: 1 },
    revenue_month_usd: { high: 1, low: 1, mid: 1 },
    variant_id: id,
});

const ADD = {
    campaign_internal_id: CAMPAIGN,
    card: { add: [{ recommended_step: 0.2 }], campaigns: [] },
    closed_reason: null,
    currency: 'USD',
    daily_budget: '100.00',
    is_applicable: true,
    kind: 'add',
    not_applicable_reason: null,
    recommendation_id: 'r',
    refreshed_at: V1,
    status: 'open',
    variants: [variant('step_20', '120.00'), variant('step_40', '140.00')],
} as unknown as AdvisorRecommendation;

const MOVE = {
    ...ADD,
    card: { campaigns: [], move: [{}] },
    kind: 'move',
    variants: [{ ...variant('move', '64.00'), receiver_daily_budget: '120.00' }],
} as unknown as AdvisorRecommendation;

const detail = (recommendation: Partial<AdvisorRecommendation>, extra: Partial<AdvisorDetail> = {}): AdvisorDetail => ({
    followup_3d: null,
    followup_7d: null,
    last_action: null,
    managed_by: [],
    recommendation: { ...ADD, ...recommendation },
    rule_templates: [],
    ...extra,
});

const ATTEMPT = '110e8400-e29b-41d4-a716-446655440005';

const lastApply = (variantId: string, status = 'partial', after = '133.00'): AdvisorAction => ({
    action_id: ATTEMPT,
    action_type: 'apply',
    created_at: '2026-12-09T10:00:00Z',
    legs: [{ campaign_internal_id: CAMPAIGN, currency: 'USD', daily_budget_after: after, daily_budget_before: '100.00', role: 'receiver' }],
    status,
    variant: variantId,
} as unknown as AdvisorAction);

const input = (extra: Partial<ApplyInput> = {}): ApplyInput => ({
    confirmed: false,
    insurance: false,
    repeat: false,
    seasonReturn: false,
    ...extra,
});

const refusalOf = (decision: ReturnType<typeof planApply>) => ('refusal' in decision ? decision.refusal : undefined);
const bodyOf = (decision: ReturnType<typeof planApply>) => ('plan' in decision ? decision.plan.body : undefined);

describe('budget advisor: planApply', () => {
    it('sends the recommended variant with the version of the card read now, or the one the person confirmed', () => {
        expect(bodyOf(planApply(detail({}), input()))).to.deep.equal({ refreshed_at: V1, variant_id: 'step_20' });
        expect(bodyOf(planApply(detail({}), input({ refreshedAt: V1 })))).to.deep.equal({ refreshed_at: V1, variant_id: 'step_20' });
    });

    it('sends the amount and the rules asked for', () => {
        expect(bodyOf(planApply(detail({}), input({ dailyBudget: '135.50', insurance: true })))).to.deep.equal({
            daily_budget: '135.50',
            insurance: true,
            refreshed_at: V1,
        });

        expect(bodyOf(planApply(detail({}), input({ seasonReturn: true, variant: 'step_40' })))).to.deep.equal({
            refreshed_at: V1,
            season_return: true,
            variant_id: 'step_40',
        });
    });

    it('refuses a card issued again since the confirmed version, first, and says what an apply of it would do now', () => {
        const reissued = detail({ card: { add: [{ recommended_step: 0.4 }], campaigns: [] }, refreshed_at: V2, status: 'expired' } as never);
        const refusal = refusalOf(planApply(reissued, input({ refreshedAt: V1 })));

        expect(refusal).to.include({ code: 'budget_advisor_recommendation_not_open_error', current: V2, reason: 'changed' });

        expect(refusal !== undefined && 'now' in refusal && 'refusal' in refusal.now && refusal.now.refusal.code)
            .to.equal('budget_advisor_recommendation_not_open_error');

        const open = detail({ card: { add: [{ recommended_step: 0.4 }], campaigns: [] }, refreshed_at: V2 } as never);
        const now = refusalOf(planApply(open, input({ refreshedAt: V1 })));

        expect(now !== undefined && 'now' in now && 'plan' in now.now && now.now.plan.body).to.deep.equal({ refreshed_at: V2, variant_id: 'step_40' });
    });

    it('matches a version written differently but naming the same instant, and a card without a version', () => {
        expect(bodyOf(planApply(detail({}), input({ refreshedAt: '2026-12-09T09:31:12.345678+00:00' })))).to.include({
            refreshed_at: '2026-12-09T09:31:12.345678+00:00',
        });

        const unversioned = detail({ refreshed_at: null });

        expect(bodyOf(planApply(unversioned, input({ refreshedAt: null })))).to.include({ refreshed_at: null });
        expect(refusalOf(planApply(unversioned, input({ refreshedAt: V1 })))).to.include({ reason: 'changed' });
    });

    it('refuses what the server would: closed, advice only, cross currency, rules on a move, managed, a variant not offered', () => {
        const managers = [{ campaign_internal_id: CAMPAIGN, kind: 'rule' }] as AdvisorDetail['managed_by'];

        expect(refusalOf(planApply(detail({ status: 'applied' }), input()))).to.include({ reason: 'closed' });

        expect(refusalOf(planApply(detail({ is_applicable: false, kind: 'check', not_applicable_reason: 'advice_only' }), input())))
            .to.include({ reason: 'advice_only' });

        expect(refusalOf(planApply(detail({ ...MOVE, is_applicable: false, not_applicable_reason: 'cross_currency' }), input())))
            .to.include({ reason: 'cross_currency' });

        expect(refusalOf(planApply(detail(MOVE), input({ insurance: true })))).to.include({ code: 'budget_advisor_rules_not_allowed_error' });
        expect(refusalOf(planApply(detail({}, { managed_by: managers }), input()))).to.include({ code: 'budget_advisor_campaign_managed_error' });

        expect(refusalOf(planApply(detail(MOVE), input({ variant: 'step_20' })))).to.deep.equal({
            code: 'budget_advisor_variant_not_offered_error',
            offered: ['move'],
        });
    });

    it('asks for a variant when the card names none', () => {
        expect(refusalOf(planApply(detail({ card: { add: [], campaigns: [] } }), input()))).to.deep.equal({
            code: 'variant_required',
            offered: ['step_20', 'step_40'],
        });
    });

    it('finishes an unfinished apply at its own budget, compared by value, and refuses another budget', () => {
        const custom = detail({ status: 'partial' }, { last_action: lastApply('custom') });
        const step = detail({ status: 'applying' }, { last_action: lastApply('step_40', 'applying', '140.00') });

        const finished = planApply(custom, input());

        expect('plan' in finished && finished.plan.body).to.deep.equal({ daily_budget: '133.00', refreshed_at: V1 });
        expect('plan' in finished && finished.plan.continues?.action_id).to.equal(ATTEMPT);
        expect(bodyOf(planApply(step, input()))).to.deep.equal({ refreshed_at: V1, variant_id: 'step_40' });
        expect(bodyOf(planApply(step, input({ variant: 'step_40' })))).to.deep.equal({ refreshed_at: V1, variant_id: 'step_40' });
        expect(bodyOf(planApply(step, input({ dailyBudget: '140.00' })))).to.deep.equal({ daily_budget: '140.00', refreshed_at: V1 });
        expect(bodyOf(planApply(custom, input({ dailyBudget: '133' })))).to.include({ daily_budget: '133' });
        expect(bodyOf(planApply(step, input({ insurance: true })))).to.include({ insurance: true });

        const other = refusalOf(planApply(step, input({ variant: 'step_20' })));

        expect(other).to.include({ code: 'budget_advisor_apply_unfinished_error', reason: 'other_budget' });
        expect(other !== undefined && 'now' in other && 'body' in other.now && other.now.body).to.deep.equal({ refreshed_at: V1, variant_id: 'step_40' });
        expect(refusalOf(planApply(custom, input({ dailyBudget: '140' })))).to.include({ reason: 'other_budget' });
    });

    it('finishes an unfinished apply under a confirmation only when the confirmation names it', () => {
        const unfinished = detail({ status: 'partial' }, { last_action: lastApply('step_20', 'partial', '120.00') });

        const unnamed = refusalOf(planApply(unfinished, input({ confirmed: true, refreshedAt: V1, variant: 'step_20' })));

        expect(unnamed).to.include({ code: 'budget_advisor_apply_unfinished_error', keepsBody: true, reason: 'resume_required' });
        expect(unnamed !== undefined && 'now' in unnamed && 'continues' in unnamed.now && unnamed.now.continues?.action_id).to.equal(ATTEMPT);

        const otherAmount = refusalOf(planApply(unfinished, input({ confirmed: true, dailyBudget: '180.00', refreshedAt: V1 })));

        expect(otherAmount).to.include({ keepsBody: false, reason: 'resume_required' });

        expect(otherAmount !== undefined && 'now' in otherAmount && 'body' in otherAmount.now && otherAmount.now.body)
            .to.deep.equal({ refreshed_at: V1, variant_id: 'step_20' });

        const named = planApply(unfinished, input({ confirmed: true, refreshedAt: V1, resume: ATTEMPT, variant: 'step_20' }));

        expect('plan' in named && named.plan.continues?.action_id).to.equal(ATTEMPT);

        expect(bodyOf(planApply(unfinished, input({ confirmed: true, dailyBudget: '120.00', refreshedAt: V1, resume: ATTEMPT }))))
            .to.deep.equal({ daily_budget: '120.00', refreshed_at: V1 });
    });

    it('refuses a confirmed resume of an apply that is no longer the unfinished one, with what it would do now', () => {
        const other = 'aaaaaaaa-e29b-41d4-a716-446655440009';
        const open = refusalOf(planApply(detail({}), input({ confirmed: true, refreshedAt: V1, resume: ATTEMPT, variant: 'step_20' })));

        expect(open).to.include({ code: 'budget_advisor_recommendation_not_open_error', reason: 'resume_gone', resumed: ATTEMPT });
        expect(open !== undefined && 'now' in open && 'plan' in open.now && open.now.plan.body).to.deep.equal({ refreshed_at: V1, variant_id: 'step_20' });

        const another = detail({ status: 'partial' }, { last_action: { ...lastApply('step_20'), action_id: other } });

        expect(refusalOf(planApply(another, input({ confirmed: true, refreshedAt: V1, resume: ATTEMPT })))).to.include({ reason: 'resume_gone' });
    });

    it('sends a repeat under a key over a card closed since, for the server to replay or refuse', () => {
        const applied = detail({ refreshed_at: V2, status: 'applied' }, { managed_by: [{ kind: 'rule' }] as AdvisorDetail['managed_by'] });

        expect(bodyOf(planApply(applied, input({ confirmed: true, refreshedAt: V1, repeat: true, variant: 'step_20' })))).to.deep.equal({
            refreshed_at: V1,
            variant_id: 'step_20',
        });

        // A live card is checked as any other: a key alone does not let a new apply over an unfinished one through
        const unfinished = detail({ status: 'partial' }, { last_action: lastApply('step_40', 'partial', '140.00') });

        expect(refusalOf(planApply(unfinished, input({ confirmed: true, refreshedAt: V1, repeat: true, variant: 'step_40' }))))
            .to.include({ keepsBody: true, reason: 'resume_required' });

        expect(refusalOf(planApply(detail({ refreshed_at: V2 }), input({ refreshedAt: V1, repeat: true, variant: 'step_20' }))))
            .to.include({ reason: 'changed' });
    });

    it('finds the recommended variant of a raise and the one variant of a move', () => {
        expect(recommendedVariant(ADD)?.variant_id).to.equal('step_20');
        expect(recommendedVariant(MOVE)?.variant_id).to.equal('move');
    });
});

describe('budget advisor: input rules', () => {
    it('takes a positive daily budget with at most two decimals, one amount and one rule set', () => {
        for (const good of ['120', '120.5', '120.50', '0.01']) {
            expect(validateApplyInput(input({ dailyBudget: good })), good).to.deep.equal([]);
        }

        for (const bad of ['0', '0.00', '-5', '1e3', '10.555', '12,50', '']) {
            expect(validateApplyInput(input({ dailyBudget: bad })).map(issue => issue.path), bad).to.deep.equal(['dailyBudget']);
        }

        expect(validateApplyInput(input({ dailyBudget: '120', variant: 'step_20' }))).to.have.length(1);
        expect(validateApplyInput(input({ insurance: true, seasonReturn: true }))).to.have.length(1);

        for (const bad of ['yesterday', '2026-12-09', '2026-12-09T09:31:12', '2026-12-09 09:31:12Z', '2026-12-09T09:31:12.1234567Z']) {
            expect(validateApplyInput(input({ refreshedAt: bad })).map(issue => issue.path), bad).to.deep.equal(['refreshedAt']);
        }
    });

    it('counts a comment in characters, not UTF-16 units', () => {
        expect(commentLength('😀'.repeat(500))).to.equal(500);
        expect(validateDismissInput({ comment: '😀'.repeat(500), reason: 'other', repeat: false })).to.deep.equal([]);
        expect(validateDismissInput({ comment: '😀'.repeat(501), reason: 'other', repeat: false })).to.have.length(1);
    });

    it('compares versions as instants, to the microsecond', () => {
        expect(sameVersion(V1, '2026-12-09T09:31:12.345678+00:00')).to.equal(true);
        expect(sameVersion(V1, '2026-12-09T11:31:12.345678+02:00')).to.equal(true);
        expect(sameVersion('2026-12-09T09:31:12.3Z', '2026-12-09T09:31:12.300000Z')).to.equal(true);
        expect(sameVersion(V1, '2026-12-09T09:31:12.345679Z')).to.equal(false);
        expect(sameVersion(V1, V2)).to.equal(false);
        expect(sameVersion(null, null)).to.equal(true);
        expect(sameVersion(null, V1)).to.equal(false);
    });

    it('checks the journal days, page and page size', () => {
        expect(validateJournal({ dateFrom: '2026-12-01', dateTo: '2026-12-09', page: 1, pageSize: 200 })).to.deep.equal([]);
        expect(validateJournal({ dateFrom: '2026-12-01', page: 1, pageSize: 50 })).to.deep.equal([]);
        expect(validateJournal({ dateFrom: '2026-12-09', dateTo: '2026-12-01', page: 1, pageSize: 50 })).to.not.deep.equal([]);
        expect(validateJournal({ dateTo: '2026-02-30', page: 1, pageSize: 50 })).to.not.deep.equal([]);
        expect(validateJournal({ page: 0, pageSize: 50 })).to.not.deep.equal([]);
        expect(validateJournal({ page: 1, pageSize: 201 })).to.not.deep.equal([]);
    });
});

describe('budget advisor: planDismiss', () => {
    it('dismisses open advice and a half-done move, and nothing in flight or closed', () => {
        expect(['open', 'partial', 'applying', 'applied', 'dismissed', 'expired'].filter(status => canDismiss(status as never)))
            .to.deep.equal(['open', 'partial']);

        expect(planDismiss(ADD, { comment: 'Not now', reason: 'no_budget', repeat: false })).to.deep.equal({
            body: { comment: 'Not now', reason: 'no_budget', refreshed_at: V1 },
        });

        expect(planDismiss({ ...ADD, status: 'applying' }, { reason: 'other', repeat: false })).to.deep.equal({
            refusal: { code: 'budget_advisor_recommendation_not_open_error', reason: 'not_dismissable' },
        });
    });

    it('refuses a card issued again since the confirmed version, unless it is a repeat under a key', () => {
        expect(planDismiss({ ...ADD, refreshed_at: V2 }, { reason: 'other', refreshedAt: V1, repeat: false })).to.deep.equal({
            refusal: { code: 'budget_advisor_recommendation_not_open_error', current: V2, reason: 'changed' },
        });

        expect(planDismiss({ ...ADD, refreshed_at: V2, status: 'dismissed' }, { reason: 'other', refreshedAt: V1, repeat: true }))
            .to.deep.equal({ body: { reason: 'other', refreshed_at: V1 } });
    });
});
