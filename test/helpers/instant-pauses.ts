import * as sinon from 'sinon';

import type { Clock } from '../../src/sdk/core/clock.js';

/**
 * Ends every pause of the commands under test at once: the poll of a login, a retry, a status wait.
 * Call it in a `describe`. The result reads the pauses, in ms, that the current test asked for.
 *
 * `runCommand` runs the built commands, so the clock to stub is the one in dist, not the one in src.
 */
export const instantPauses = (): () => number[] => {
    let sleep: sinon.SinonStub<Parameters<Clock['sleep']>, Promise<void>>;

    beforeEach(async () => {
        const built = new URL('../../dist/sdk/core/clock.js', import.meta.url).href;
        const { systemClock } = await import(built) as { systemClock: Clock };

        sleep = sinon.stub(systemClock, 'sleep').resolves();
    });

    afterEach(() => {
        sleep.restore();
    });

    return () => sleep.args.map(([ms]) => ms);
};
