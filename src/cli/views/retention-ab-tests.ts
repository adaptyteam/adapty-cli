import { leftTable, table } from './table.js';

import type { RetentionAbTest, RetentionAbTestList, RetentionAbTestResults } from '../../sdk/adapty/retention-messaging/index.js';

type Variant = RetentionAbTest['variants'][number];

const WITHOUT_AUDIENCE = '"Without this audience"';

const contentText = (variant: Variant): string => (variant.message_id === null ? WITHOUT_AUDIENCE : `message ${variant.message_id}`);

const outcomeText = (test: RetentionAbTest, winnerVariantId: null | string | undefined): string => {
    const audience = `audience "${test.audience_name}"`;

    if (winnerVariantId === null || winnerVariantId === undefined) {
        const [first] = test.variants;

        return `There is NO winner: ${audience} keeps the first variant${first === undefined ? '' : `, ${contentText(first)}`}, as its only message.`;
    }

    const winner = test.variants.find(variant => variant.variant_id === winnerVariantId);

    if (winner === undefined) {
        return `The winner is variant ${winnerVariantId}.`;
    }

    if (winner.message_id === null) {
        return `The winner is variant ${winner.variant_id}, ${WITHOUT_AUDIENCE}: ${audience} is paused at once, and its subscribers `
            + 'go on to the next audience that answers, or the default message.';
    }

    return `The winner is variant ${winner.variant_id}: message ${winner.message_id} becomes the only message of ${audience} at once, `
        + 'with no Apple review.';
};

export const readTheTest = (write: string, appId: string, abTestId: string, sign = ''): string =>
    `Do not repeat the ${write}. Read the test with \`adapty retention-messaging ab-tests get ${abTestId} --app ${appId}\`${sign}.`;

export const startTestEffect = (test: RetentionAbTest): string => [
    `Start A/B test "${test.name}" (${test.ab_test_id}) on audience "${test.audience_name}". Its subscribers are split at once:`,
    ...test.variants.map(variant => `  - ${variant.weight}% ${contentText(variant)}${variant.message_id === null
        ? ': they go on to the next audience that answers, or the default message'
        : ''}`),
    'While the audience is paused it answers nobody, also in the test: resume it to run the test.',
    'The weights lock. Until you stop the test, nobody can change its messages, or the segments and the message of the audience. '
    + 'A Live test cannot go back to Draft.',
].join('\n');

export const stopTestEffect = (test: RetentionAbTest, winnerVariantId: string | undefined): string =>
    `Stop A/B test "${test.name}" (${test.ab_test_id}). ${outcomeText(test, winnerVariantId)} An audience that is paused now stays `
    + 'paused. The test becomes Completed. This cannot be undone.';

export const stoppedTestLine = (test: RetentionAbTest): string =>
    `Stopped A/B test "${test.name}". ${outcomeText(test, test.winner_variant_id)}`;

const variantLines = (test: RetentionAbTest): string[] => test.variants.map((variant) => {
    const marks = [
        ...(variant.variant_id === test.winner_variant_id ? ['winner'] : []),
        ...(variant.variant_id === test.leader_variant_id ? [`leader (P2BB ${test.leader_p2bb ?? 0}%)`] : []),
    ];

    return `  - ${[`${variant.variant_id}: ${contentText(variant)}`, `weight ${variant.weight}%`, ...marks].join(', ')}`;
});

export const renderRetentionAbTest = (test: RetentionAbTest): string => [
    `ID: ${test.ab_test_id}`,
    `Name: ${test.name}`,
    `Status: ${test.status}`,
    `Audience: ${test.audience_name} (${test.audience_id ?? 'deleted'})`,
    ...(test.started_at === null ? [] : [`Started At: ${test.started_at}`]),
    ...(test.stopped_at === null ? [] : [`Stopped At: ${test.stopped_at}`]),
    ...(test.status === 'completed' && test.winner_variant_id === null ? ['Winner: none, the audience kept the first variant'] : []),
    'Variants:',
    ...variantLines(test),
].join('\n');

export const renderRetentionAbTests = (list: RetentionAbTestList): string => [
    ...(list.enabled ? [] : ['A/B tests are off for this app: a test cannot be created or started. A Live test can still be stopped.']),
    list.data.length === 0 ? 'No A/B tests.' : list.data.map(test => renderRetentionAbTest(test)).join('\n---\n'),
].join('\n');

export const renderRetentionAbTestResults = ({ data }: RetentionAbTestResults, test: RetentionAbTest): string => {
    const rows = data.rows.map(row => [
        row.variant_id,
        `${row.weight}%`,
        String(row.subscriptions),
        String(row.shown),
        String(row.retained_users),
        String(row.saved_users),
        `${row.retention_rate}%`,
        `${row.save_rate}%`,
        `$${row.saved_revenue.toFixed(2)}`,
        `${row.p2bb}%`,
    ]);

    const head = [
        'Variant', 'Weight', 'Subscriptions', 'Shown', 'Retained users', 'Saved users', 'Retention rate', 'Save rate', 'Saved revenue', 'P2BB',
    ];

    return [
        `${test.name} (${test.status}), audience "${test.audience_name}"`,
        '',
        table([head, ...rows]),
        '',
        'Variants:',
        leftTable(test.variants.map(variant => [`  ${variant.variant_id}`, contentText(variant)])),
        `Leader: ${data.leader_variant_id ?? 'none'}`,
        ...(data.capped_at === null ? [] : [`The results stop at ${data.capped_at}: the test is older than the period that they count.`]),
        'In sandbox only Subscriptions and Shown carry meaning.',
    ].join('\n');
};
