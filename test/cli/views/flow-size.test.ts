import { expect } from 'chai';

import { FLOW_SIZE_DOCS_URL, heavyFlowWarning } from '../../../src/cli/views/flow-size.js';
import { configSize as size } from '../../helpers/flow-size.js';

describe('heavyFlowWarning', () => {
    it('names the Android download, the SDK 4.6+ download and the article', () => {
        expect(heavyFlowWarning(size())).to.equal('The flow downloads 884 KB on Android, so it opens late. '
            + `On SDK 4.6+ it loads 369 KB. Keep flows light: ${FLOW_SIZE_DOCS_URL}`);
    });

    it('names the live version as such', () => {
        expect(heavyFlowWarning(size(), 'live')).to.match(/^The live version downloads 884 KB on Android, so it opens late\./);
    });

    it('says an older version would open late if it were published again', () => {
        expect(heavyFlowWarning(size(), 'previous'))
            .to.match(/^This version downloads 884 KB on Android, so it would open late if published again\./);
    });

    it('says when the server finds the SDK 4.6+ download heavy too, so an SDK update is not read as the fix', () => {
        const heavyInOne = size({
            single_locale: { brotli_bytes: 300_000, gzip_bytes: 528_384, is_heavy: true, locale: 'ja', raw_bytes: 900_000 },
        });

        expect(heavyFlowWarning(heavyInOne)).to.contain('On SDK 4.6+ it loads 516 KB, also heavy.');
    });

    it('leaves the SDK 4.6+ download out for one locale: it is the same', () => {
        expect(heavyFlowWarning(size({ locales_count: 1 }))).not.to.contain('SDK 4.6');
    });

    it('leaves the SDK 4.6+ download out when the version serves no per-locale configs', () => {
        expect(heavyFlowWarning(size({ single_locale: null }))).not.to.contain('SDK 4.6');
    });

    it('leaves the SDK 4.6+ download out for an older server that does not send it', () => {
        const olderServer = size();

        delete olderServer.single_locale;
        expect(heavyFlowWarning(olderServer)).not.to.contain('SDK 4.6');
    });

    it('writes megabytes as the flow builder does', () => {
        expect(heavyFlowWarning(size({ gzip_bytes: 6_710_886, single_locale: null })))
            .to.match(/^The flow downloads 6.4 MB on Android, so it opens late\. Keep/);
    });

    it('says nothing when the server marks a large download light: no threshold of its own', () => {
        expect(heavyFlowWarning(size({ gzip_bytes: 1_200_000, is_heavy: false }))).to.equal(undefined);
    });

    it('warns when the server marks a small download heavy: no threshold of its own', () => {
        expect(heavyFlowWarning(size({ gzip_bytes: 100_000, is_heavy: true }))).to.match(/downloads 98 KB on Android/);
    });

    it('says nothing for a version with no measured size', () => {
        expect(heavyFlowWarning(null)).to.equal(undefined);
        expect(heavyFlowWarning(undefined)).to.equal(undefined);
    });
});
