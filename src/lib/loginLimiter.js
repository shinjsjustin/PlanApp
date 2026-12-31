'use strict';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * Counts failed logins per address over a rolling window, in memory.
 *
 * `attempt(address, check)` resolves to `null` without running `check` when the
 * address is over the limit, and otherwise to `check`'s result, counting it if
 * that result says `failed`.
 */
const createLoginLimiter = ({ now = Date.now } = {}) => {
    const failures = new Map(); // address -> failure times still in the window
    const queues = new Map(); // address -> tail of its pending attempts

    const dropExpired = () => {
        const cutoff = now() - WINDOW_MS;
        for (const [address, times] of failures) {
            const recent = times.filter((time) => time > cutoff);
            if (recent.length) failures.set(address, recent);
            else failures.delete(address);
        }
    };

    const runOne = async (address, check) => {
        dropExpired();
        if ((failures.get(address)?.length ?? 0) >= MAX_FAILURES) return null;

        const result = await check();
        if (result.failed) failures.set(address, [...(failures.get(address) ?? []), now()]);
        return result;
    };

    // One at a time per address, so a parallel burst can't all pass the limit
    // check before any of them has been counted.
    const attempt = (address, check) => {
        const previous = queues.get(address) ?? Promise.resolve();
        const current = previous.then(() => runOne(address, check));
        const release = () => {
            if (queues.get(address) === tail) queues.delete(address);
        };
        const tail = current.then(release, release);
        queues.set(address, tail);
        return tail.then(() => current);
    };

    const size = () => new Set([...failures.keys(), ...queues.keys()]).size;

    return { attempt, size };
};

module.exports = { createLoginLimiter };
