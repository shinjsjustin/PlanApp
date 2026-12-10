'use strict';

const waitingRepo = require('../db/repositories/waitingRepo');
const trackRepo = require('../db/repositories/trackRepo');
const gatesRepo = require('../db/repositories/gatesRepo');

const MS_PER_MINUTE = 60 * 1000;
const AUTO_SEND_MS = 30 * MS_PER_MINUTE;
const WARN_MS = 2 * 60 * MS_PER_MINUTE;

/** Auto-sends idle trays, pops expired Track items, then warns and assumes gates. ownerId null sweeps every owner. */
const sweep = async (conn, ownerId, now) => {
    const instant = new Date(now);
    const cutoff = new Date(instant.getTime() - AUTO_SEND_MS);
    const dueOwners = await waitingRepo.ownersWithDueTray(conn, cutoff);

    for (const owner of dueOwners) {
        if (ownerId !== null && owner !== ownerId) continue;
        await waitingRepo.sendTray(conn, owner, 'auto', instant);
    }

    await trackRepo.popExpired(conn, ownerId, instant);
    await gatesRepo.claimWarnings(conn, ownerId, instant);
    await gatesRepo.claimAssumed(conn, ownerId, instant);
};

module.exports = { AUTO_SEND_MS, WARN_MS, sweep };
