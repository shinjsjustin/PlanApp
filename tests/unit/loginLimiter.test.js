'use strict';

const { createLoginLimiter } = require('../../src/lib/loginLimiter');

const MINUTE_MS = 60 * 1000;

const fail = async () => ({ failed: true });
const succeed = async () => ({ failed: false });

const fakeClock = () => {
    let time = 0;
    const now = () => time;
    now.advance = (ms) => {
        time += ms;
    };
    return now;
};

const failTimes = async (limiter, address, count) => {
    for (let i = 0; i < count; i += 1) await limiter.attempt(address, fail);
};

describe('createLoginLimiter', () => {
    test('refuses an address after 10 failures without running the check', async () => {
        const limiter = createLoginLimiter({ now: fakeClock() });
        await failTimes(limiter, 'a', 10);
        const check = jest.fn(succeed);

        expect(await limiter.attempt('a', check)).toBeNull();
        expect(check).not.toHaveBeenCalled();
        expect(await limiter.attempt('b', succeed)).toEqual({ failed: false });
    });

    test('stops counting each failure 15 minutes after it happened', async () => {
        const now = fakeClock();
        const limiter = createLoginLimiter({ now });
        await failTimes(limiter, 'a', 1);
        now.advance(5 * MINUTE_MS);
        await failTimes(limiter, 'a', 9);

        now.advance(10 * MINUTE_MS - 1);
        expect(await limiter.attempt('a', succeed)).toBeNull();

        now.advance(1);
        expect(await limiter.attempt('a', fail)).toEqual({ failed: true });
        expect(await limiter.attempt('a', succeed)).toBeNull();
    });

    test('lets a parallel burst run only 10 failing checks', async () => {
        const limiter = createLoginLimiter({ now: fakeClock() });
        const slowFail = () => new Promise((resolve) => setImmediate(resolve, { failed: true }));

        const results = await Promise.all(
            Array.from({ length: 20 }, () => limiter.attempt('a', slowFail))
        );

        expect(results.filter(Boolean)).toHaveLength(10);
    });

    test('keeps serving an address after a check throws', async () => {
        const limiter = createLoginLimiter({ now: fakeClock() });
        const broken = limiter.attempt('a', async () => {
            throw new Error('database down');
        });
        const next = limiter.attempt('a', succeed);

        await expect(broken).rejects.toThrow('database down');
        expect(await next).toEqual({ failed: false });
    });

    test('drops addresses that are idle or whose failures expired', async () => {
        const now = fakeClock();
        const limiter = createLoginLimiter({ now });
        await limiter.attempt('idle', succeed);
        expect(limiter.size()).toBe(0);

        await failTimes(limiter, 'gone', 1);
        expect(limiter.size()).toBe(1);

        now.advance(15 * MINUTE_MS);
        await limiter.attempt('other', succeed);
        expect(limiter.size()).toBe(0);
    });
});
