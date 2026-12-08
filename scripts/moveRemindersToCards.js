'use strict';

const pool = require('../src/db/db');
const { withConnection, withTransaction } = require('../src/db/unitOfWork');
const waitingRepo = require('../src/db/repositories/waitingRepo');

/** Copies one owner's open reminders to justin Waiting cards. Reminders are never written or deleted. */
const runMove = async ({ ownerId, apply }) => {
    if (!apply) {
        const wouldMove = await withConnection((conn) => waitingRepo.countUnmovedReminders(conn, ownerId));
        return { applied: false, wouldMove };
    }

    const added = await withTransaction((conn) => waitingRepo.copyOpenReminders(conn, ownerId));
    return { applied: true, ...added };
};

const readFlags = (args) => {
    const index = args.indexOf('--owner');
    return { ownerId: Number(args[index + 1]), apply: args.includes('--apply') };
};

if (require.main === module) {
    const flags = readFlags(process.argv.slice(2));
    const run = Number.isInteger(flags.ownerId) && flags.ownerId > 0
        ? runMove(flags)
        : Promise.reject(new Error('Usage: node scripts/moveRemindersToCards.js --owner <id> [--apply]'));
    run
        .then((result) => console.log(JSON.stringify(result, null, 2)))
        .catch((err) => {
            console.error(err.message);
            process.exitCode = 1;
        })
        .finally(() => pool.end());
}

module.exports = { runMove };
