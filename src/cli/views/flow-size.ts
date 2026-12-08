import { formatMediaSize } from '../../sdk/adapty/flow-media.js';

import type { FlowConfigSize, FlowSingleLocaleSize } from '../../sdk/adapty/index.js';

/** The article "Keep flows light", which the Flow size window of the flow builder links. */
export const FLOW_SIZE_DOCS_URL = 'https://adapty.io/docs/flow-size';

/** The first Adapty SDK version that downloads one locale of a flow. */
const SINGLE_LOCALE_SDK = '4.6';

/**
 * What SDK 4.6+ download, when it differs from older SDKs: a flow with one locale downloads the same
 * everywhere, as the flow builder shows it.
 */
const singleLocaleDownload = (size: FlowConfigSize): FlowSingleLocaleSize | undefined =>
    size.locales_count > 1 ? size.single_locale ?? undefined : undefined;

/**
 * The warning about a heavy version, in the words of the flow builder's Issues panel: the Android
 * download, the SDK 4.6+ download when it differs (and whether the server finds that one heavy too),
 * and the article. `subject` names what downloads ("The flow", "The live version"). Nothing for a
 * light version or one with no measured size: the server's `is_heavy` is the only verdict.
 */
export const heavyFlowWarning = (size: FlowConfigSize | null | undefined, subject = 'The flow'): string | undefined => {
    if (size?.is_heavy !== true) {
        return undefined;
    }

    const singleLocale = singleLocaleDownload(size);

    return [
        `${subject} downloads ${formatMediaSize(size.gzip_bytes)} on Android, so it opens late.`,
        ...singleLocale === undefined
            ? []
            : [`On SDK ${SINGLE_LOCALE_SDK}+ it loads ${formatMediaSize(singleLocale.gzip_bytes)}`
                + `${singleLocale.is_heavy ? ', also heavy' : ''}.`],
        `Keep flows light: ${FLOW_SIZE_DOCS_URL}`,
    ].join(' ');
};
