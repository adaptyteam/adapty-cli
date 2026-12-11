import { renderFooter } from './list.js';
import { renderRecord } from './record.js';

import type { Paginated, SegmentSummary, SegmentUsedIn } from '../../sdk/adapty/index.js';

const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** `2 placements, 1 A/B test`; a zero part is left out, and `-` when nothing uses the segment. */
export const usedInText = (usedIn: SegmentUsedIn): string => {
    const parts = [
        ...(usedIn.placements === 0 ? [] : [count(usedIn.placements, 'placement', 'placements')]),
        ...(usedIn.ab_tests === 0 ? [] : [count(usedIn.ab_tests, 'A/B test', 'A/B tests')]),
    ];

    return parts.length === 0 ? '-' : parts.join(', ');
};

/** The block the CLI has always printed, then the `Used in` line when the server counts the uses. */
const renderSegment = (segment: SegmentSummary): string => {
    const { description, id, title, used_in: usedIn, ...others } = segment;
    const block = renderRecord({ id, title, description, ...others });

    return usedIn === undefined ? block : `${block}\nUsed in: ${usedInText(usedIn)}`;
};

/** Blocks with `---` between them, then the pagination footer, as every other list of the CLI. */
export const renderSegmentPage = (page: Paginated<SegmentSummary>): string => {
    const footer = renderFooter(page.meta.pagination);

    return page.data.length === 0
        ? footer
        : `${page.data.map(segment => renderSegment(segment)).join('\n---\n')}\n\n${footer}`;
};
