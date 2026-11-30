'use strict';

const { addDays, localToday } = require('./localDate');
const { zonedInstant } = require('./reminderSchedule');

const DEFAULT_TIME_ZONE = 'America/Los_Angeles';
const CLOSE_TIME = '21:00:00';
const MS_PER_HOUR = 60 * 60 * 1000;

const isSunday = (dateKey) => new Date(`${dateKey}T00:00:00Z`).getUTCDay() === 0;

// Gates never close on a Sunday; that day rolls to Monday.
const skipSunday = (dateKey) => (isSunday(dateKey) ? addDays(dateKey, 1) : dateKey);

// First 21:00 local, off Sundays, later than the opening plus the minimum window.
const closesAtFor = (openedAt, timeZone, minWindowHours) => {
    const earliest = openedAt.getTime() + minWindowHours * MS_PER_HOUR;
    let dateKey = skipSunday(localToday(timeZone, openedAt));
    let candidate = zonedInstant(dateKey, CLOSE_TIME, timeZone);
    while (candidate.getTime() <= earliest) {
        dateKey = skipSunday(addDays(dateKey, 1));
        candidate = zonedInstant(dateKey, CLOSE_TIME, timeZone);
    }
    return candidate;
};

module.exports = { DEFAULT_TIME_ZONE, CLOSE_TIME, closesAtFor };
