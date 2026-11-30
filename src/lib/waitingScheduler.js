'use strict';

const { withTransaction } = require('../db/unitOfWork');
const { sweep } = require('./waitingSweep');

const DEFAULT_INTERVAL_MS = 60 * 1000;

const runOnce = async ({ now = new Date() } = {}) => {
    try {
        await withTransaction((conn) => sweep(conn, null, now));
    } catch (err) {
        console.error('Waiting sweep failed', err);
    }
};

const startWaitingScheduler = ({ intervalMs = DEFAULT_INTERVAL_MS } = {}) => {
    const timer = setInterval(() => {
        runOnce();
    }, intervalMs);
    timer.unref();

    return () => clearInterval(timer);
};

module.exports = { runOnce, startWaitingScheduler };
