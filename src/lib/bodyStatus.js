'use strict';

const { AREAS } = require('./bodyAreas');

const FULL_DAYS = 2;
const GREY_DAY = 10;
const MAIN_PEAK = 1;
const SECONDARY_PEAK = 0.5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const dayNumber = (dateKey) => {
    const [year, month, day] = dateKey.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / MS_PER_DAY;
};

const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

// An entry logged in a zone ahead of the reader's can be dated after their today.
const daysSinceDone = (lastDoneOn, today) => Math.max(0, daysBetween(lastDoneOn, today));

const brightnessOf = (daysSince, role) => {
    if (daysSince === null) return 0;
    const peak = role === 'main' ? MAIN_PEAK : SECONDARY_PEAK;
    const fade = (GREY_DAY - daysSince) / (GREY_DAY - FULL_DAYS);
    return peak * Math.min(1, Math.max(0, fade));
};

const entriesFor = (cards, area, today) =>
    cards.flatMap(({ main, secondary, lastDoneOn }) => {
        if (lastDoneOn === null) return [];
        let role = null;
        if (main.includes(area)) role = 'main';
        else if (secondary.includes(area)) role = 'secondary';
        if (role === null) return [];
        const daysSince = daysSinceDone(lastDoneOn, today);
        return [{ lastDoneOn, daysSince, level: brightnessOf(daysSince, role) }];
    });

const areaStatuses = (cards, today) =>
    AREAS.map(({ area, name }) => {
        const entries = entriesFor(cards, area, today);
        if (entries.length === 0) {
            return { area, name, level: 0, daysSince: null, lastDoneOn: null };
        }
        const latest = entries.reduce((a, b) => (b.lastDoneOn > a.lastDoneOn ? b : a));
        return {
            area,
            name,
            level: Math.max(...entries.map((e) => e.level)),
            daysSince: latest.daysSince,
            lastDoneOn: latest.lastDoneOn,
        };
    });

module.exports = { brightnessOf, areaStatuses, daysBetween, daysSinceDone };
