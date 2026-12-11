import { formatMediaSize } from '../../sdk/adapty/index.js';

import type { FlowConfigSize } from '../../sdk/adapty/index.js';

/** The article "Keep flows light", which the Flow size window of the flow builder links. */
export const FLOW_SIZE_DOCS_URL = 'https://adapty.io/docs/flow-size';

/** The first Adapty SDK version that downloads one locale of a flow. */
const SINGLE_LOCALE_SDK = '4.6';

/**
 * Which version the warning is about: the flow as `flows config get` reads it, its live version, or an
 * older version, which nobody downloads until it is published again.
 */
export type HeavyFlowSubject = 'flow' | 'live' | 'previous';

const SENTENCE: Record<HeavyFlowSubject, (size: string) => string> = {
    flow: size => `The flow downloads ${size} on Android, so it opens late.`,
    live: size => `The live version downloads ${size} on Android, so it opens late.`,
    previous: size => `This version downloads ${size} on Android, so it would open late if published again.`,
};

/**
 * The warning about a heavy version, in the words of the flow builder's Issues panel: the Android
 * download, what SDK 4.6+ download when that differs (a flow in more than one locale), with "also
 * heavy" when the server marks that download too, and the article. Nothing for a light version or one
 * with no measured size: the server's `is_heavy` is the only verdict.
 */
export const heavyFlowWarning = (
    size: FlowConfigSize | null | undefined,
    subject: HeavyFlowSubject = 'flow',
): string | undefined => {
    if (size?.is_heavy !== true) {
        return undefined;
    }

    const parts = [SENTENCE[subject](formatMediaSize(size.gzip_bytes))];
    const singleLocale = size.locales_count > 1 ? size.single_locale : undefined;

    if (singleLocale) {
        const also = singleLocale.is_heavy ? ', also heavy' : '';

        parts.push(`On SDK ${SINGLE_LOCALE_SDK}+ it loads ${formatMediaSize(singleLocale.gzip_bytes)}${also}.`);
    }

    parts.push(`Keep flows light: ${FLOW_SIZE_DOCS_URL}`);

    return parts.join(' ');
};
