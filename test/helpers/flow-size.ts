import type { FlowConfigSize } from '../../src/sdk/adapty/index.js';

/**
 * The size the Developer API measured on production for a published flow in 5 locales: 905 221 bytes on
 * Android (884 KB) and 377 655 with one locale (369 KB, light). Every field of the answer is here.
 */
export const configSize = (fields: Partial<FlowConfigSize> = {}): FlowConfigSize => ({
    brotli_bytes: 461_372,
    embedded_image_bytes: 1_191_852,
    gzip_bytes: 905_221,
    heaviest_images: [{ asset_id: 'hero_image', bytes: 579_620, copies: 5 }],
    heaviest_locales: [{ bytes: 264_842, locale: 'en' }],
    images: { brotli_bytes: 460_176, gzip_bytes: 902_835, raw_bytes: 1_191_852 },
    is_heavy: true,
    locales_count: 5,
    raw_bytes: 1_196_369,
    single_locale: { brotli_bytes: 199_950, gzip_bytes: 377_655, is_heavy: false, locale: 'de', raw_bytes: 500_030 },
    texts: { brotli_bytes: 0, gzip_bytes: 0, raw_bytes: 0 },
    ...fields,
});

/** The line under a heavy live version: its Android download, the SDK 4.6+ one, the article. */
export const HEAVY_LIVE_WARNING = 'Warning: The live version downloads 884 KB on Android, so it opens late. '
    + 'On SDK 4.6+ it loads 369 KB. Keep flows light: https://adapty.io/docs/flow-size\n';
