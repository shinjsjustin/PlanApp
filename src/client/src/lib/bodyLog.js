// Pure helpers behind the log form. A draft holds input strings; toPayload shapes it for the API.

const MAX_COUNT = 4294967295;
const MAX_POUNDS = 9999.99;
const WHOLE_PATTERN = /^\d+$/;
const POUNDS_PATTERN = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const AMOUNT_LABELS = { reps: 'Reps', feet: 'Feet', steps: 'Steps', seconds: 'Seconds' };

const toText = (value) => (value === null ? '' : String(value));

const toFields = ({ sets, amount, pounds }) => ({
    sets: toText(sets), amount: toText(amount), pounds: toText(pounds),
});

export const draftFor = ({ last }) => (last ? toFields(last) : { sets: '', amount: '', pounds: '' });

export const entryDraft = (entry) => ({ ...toFields(entry), on: entry.doneOn });

const isCount = (text) => WHOLE_PATTERN.test(text.trim()) && Number(text) >= 1 && Number(text) <= MAX_COUNT;

const isPounds = (text) => {
    const trimmed = text.trim();
    return !trimmed || (POUNDS_PATTERN.test(trimmed) && Number(trimmed) <= MAX_POUNDS);
};

const countError = (label) => `${label} must be a whole number from 1.`;

// YYYY-MM-DD strings sort in date order.
const isPastOrToday = (text, today) => DATE_PATTERN.test(text) && text <= today;

export const validate = (draft, { measure, today }) => {
    const errors = {};
    if (!isCount(draft.sets)) errors.sets = countError('Sets');
    if (!isCount(draft.amount)) errors.amount = countError(AMOUNT_LABELS[measure]);
    if (!isPounds(draft.pounds)) errors.pounds = `Pounds must be from 0 to ${MAX_POUNDS}, or blank.`;
    if ('on' in draft && !isPastOrToday(draft.on, today)) errors.on = 'Date must be today or earlier.';
    return errors;
};

export const toPayload = (draft) => ({
    sets: Number(draft.sets),
    amount: Number(draft.amount),
    pounds: draft.pounds.trim() ? Number(draft.pounds) : null,
    ...('on' in draft && { on: draft.on }),
});
