import { waitedLabel } from './projectTabs';

const MS_PER_MINUTE = 60 * 1000;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
const LATER_HOUR = 9;
const MONDAY = 1;
const DAYS_PER_WEEK = 7;

export const WEIGHT_TAGS = {
    urgent: 'Urgent',
    week: 'This week',
    whenever: 'Whenever',
};

// Calendar day of an instant in a zone, as a UTC midnight so days subtract cleanly.
const zoneDay = (date, timeZone) => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type).value);

    return Date.UTC(get('year'), get('month') - 1, get('day'));
};

export const closeLabel = (closesAt, now, timeZone) => {
    const closes = new Date(closesAt);
    // Newer ICU puts a narrow no-break space before AM/PM.
    const time = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hour: 'numeric',
        minute: '2-digit',
    })
        .format(closes)
        .replace(/\s/g, ' ');
    const days = Math.round((zoneDay(closes, timeZone) - zoneDay(now, timeZone)) / MS_PER_DAY);

    if (days <= 0) return `Closes ${time} today`;
    if (days === 1) return `Closes ${time} tomorrow`;

    const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(closes);

    return `Closes ${time} ${weekday}`;
};

export const countdown = (closesAt, now) => {
    const minutes = Math.floor((new Date(closesAt) - now) / MS_PER_MINUTE);

    if (minutes <= 0) return 'Closing now';

    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    const rest = minutes % MINUTES_PER_HOUR;

    return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
};

export const cardWaited = (createdAt, now) => waitedLabel(createdAt, now);

const nineLocal = (now, daysAhead) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, LATER_HOUR).toISOString();

export const laterTimes = (now) => {
    const daysToMonday = ((MONDAY - now.getDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK) + 1;

    return { tomorrow: nineLocal(now, 1), nextWeek: nineLocal(now, daysToMonday) };
};

export const trayLineText = (line) =>
    line.kind === 'reply' ? `Reply on ${line.title}: ${line.replyText}` : `Done: ${line.title}`;

export const autoSendLabel = (autoSendAt, now) => {
    const minutes = Math.ceil((new Date(autoSendAt) - now) / MS_PER_MINUTE);

    return minutes > 0 ? `sends on its own in ${minutes} min` : 'sends on its own now';
};

export const sentLabel = (batch, timeZone) => {
    if (batch.receivedAt) return 'Bourne got it';

    // Newer ICU puts a narrow no-break space before AM/PM.
    const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
        .format(new Date(batch.sentAt))
        .replace(/\s/g, ' ');

    return `Sent ${time}`;
};
