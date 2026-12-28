import { audienceText, favoriteLines, NONE, placementText, renderBlocks } from '../ab-tests/record.js';

import type {
    CrossAbTestDetail,
    CrossAbTestFlow,
    CrossAbTestPaywall,
    CrossAbTestSummary,
    CrossAbTestVariant,
    Paginated,
} from '../../../sdk/adapty/index.js';

/** What both answers share. Empty values show as a dash, so a label never vanishes. */
const head = (test: CrossAbTestDetail | CrossAbTestSummary): string[] => [`ID: ${test.ab_test_id}`, `Title: ${test.title}`];

const body = (test: CrossAbTestDetail | CrossAbTestSummary): string[] => [
    `Type: ${test.type}`,
    `State: ${test.state}`,
    `Placements: ${test.placements.map(placement => placementText(placement)).join(', ')}`,
    `Audience: ${audienceText(test.segment_ids)}`,
    `Started At: ${test.started_at ?? NONE}`,
    `Stopped At: ${test.stopped_at ?? NONE}`,
];

const contentLine = (item: CrossAbTestFlow | CrossAbTestPaywall): string => {
    const content = 'paywall_id' in item ? `${item.paywall_title} (${item.paywall_id})` : `${item.flow_name} (${item.flow_id})`;
    const variation = item.variation_id === null ? '' : `, variation ${item.variation_id}`;

    return `      ${item.placement_title}: ${content}${variation}`;
};

const variantLines = (variant: CrossAbTestVariant): string[] => [
    `  - ${variant.title}, weight ${String(variant.weight)}`,
    ...[...variant.paywalls, ...variant.flows].map(item => contentLine(item)),
];

/** The test, then what each variant shows on each placement. */
export const renderCrossAbTest = (test: CrossAbTestDetail): string => [
    ...head(test),
    ...(test.goal === '' ? [] : [`Goal: ${test.goal}`]),
    ...body(test),
    'Variants:',
    ...test.variants.flatMap(variant => variantLines(variant)),
].join('\n');

const renderSummary = (test: CrossAbTestSummary): string => [
    ...head(test),
    ...body(test),
    `Variants: ${test.variants.map(variant => `${variant.title} ${String(variant.weight)}`).join(', ')}`,
    ...favoriteLines(test.is_favorite),
].join('\n');

export const renderCrossAbTestPage = (page: Paginated<CrossAbTestSummary>): string => renderBlocks(page, renderSummary);
