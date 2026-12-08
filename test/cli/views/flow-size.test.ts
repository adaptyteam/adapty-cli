import { expect } from 'chai';

import { FLOW_SIZE_DOCS_URL, heavyFlowWarning } from '../../../src/cli/views/flow-size.js';

import type { FlowConfigSize } from '../../../src/sdk/adapty/index.js';

/** A heavy flow in 5 locales, as the Developer API measured one on production: 884 KB on Android, 369 KB with one. */
const size = (fields: Partial<FlowConfigSize> = {}): FlowConfigSize => ({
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

describe('heavyFlowWarning', () => {
    it('names the Android download, the SDK 4.6+ download and the article', () => {
        expect(heavyFlowWarning(size())).to.equal('The flow downloads 884 KB on Android, so it opens late. '
            + `On SDK 4.6+ it loads 369 KB. Keep flows light: ${FLOW_SIZE_DOCS_URL}`);
    });

    it('names what downloads', () => {
        expect(heavyFlowWarning(size(), 'The live version')).to.match(/^The live version downloads 884 KB on Android/);
    });

    it('says when the server finds the SDK 4.6+ download heavy too, so an SDK update is not read as the fix', () => {
        const heavyInOne = size({
            single_locale: { brotli_bytes: 300_000, gzip_bytes: 528_384, is_heavy: true, locale: 'ja', raw_bytes: 900_000 },
        });

        expect(heavyFlowWarning(heavyInOne)).to.contain('On SDK 4.6+ it loads 516 KB, also heavy.');
    });

    it('leaves the SDK 4.6+ download out when it is the same: one locale, or no per-locale configs', () => {
        expect(heavyFlowWarning(size({ locales_count: 1 }))).not.to.contain('SDK 4.6');
        expect(heavyFlowWarning(size({ single_locale: null }))).not.to.contain('SDK 4.6');

        const olderServer = size();

        delete olderServer.single_locale;
        expect(heavyFlowWarning(olderServer)).not.to.contain('SDK 4.6');
    });

    it('writes megabytes as the flow builder does', () => {
        expect(heavyFlowWarning(size({ gzip_bytes: 6_710_886, single_locale: null })))
            .to.match(/^The flow downloads 6.4 MB on Android, so it opens late\. Keep/);
    });

    it('follows the verdict of the server, not a threshold of its own', () => {
        expect(heavyFlowWarning(size({ gzip_bytes: 1_200_000, is_heavy: false }))).to.equal(undefined);
        expect(heavyFlowWarning(size({ gzip_bytes: 100_000, is_heavy: true }))).to.match(/downloads 98 KB on Android/);
    });

    it('says nothing for a version with no measured size', () => {
        expect(heavyFlowWarning(null)).to.equal(undefined);
        expect(heavyFlowWarning(undefined)).to.equal(undefined);
    });
});
