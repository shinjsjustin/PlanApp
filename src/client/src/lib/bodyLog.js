// Pure helpers behind the log form. A draft holds input strings; toPayload shapes it for the API.

const MAX_COUNT = 4294967295;
const MAX_POUNDS = 9999.99;
const WHOLE_PATTERN = /^\d+$/;
const POUNDS_PATTERN = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/;

const toText = (value) => (value === null ? '' : String(value));

export const draftFor = ({ last }) => {
    if (!last) return { sets: '', amount: '', pounds: '' };
    return { sets: toText(last.sets), amount: toText(last.amount), pounds: toText(last.pounds) };
};

const isCount = (text) => WHOLE_PATTERN.test(text.trim()) && Number(text) >= 1 && Number(text) <= MAX_COUNT;

const isPounds = (text) => {
    const trimmed = text.trim();
    return !trimmed || (POUNDS_PATTERN.test(trimmed) && Number(trimmed) <= MAX_POUNDS);
};

export const validate = (draft) => {
    const errors = {};
    if (!isCount(draft.sets)) errors.sets = 'Enter a whole number from 1.';
    if (!isCount(draft.amount)) errors.amount = 'Enter a whole number from 1.';
    if (!isPounds(draft.pounds)) errors.pounds = `Enter pounds from 0 to ${MAX_POUNDS}, or leave blank.`;
    return errors;
};

export const toPayload = (draft) => ({
    sets: Number(draft.sets),
    amount: Number(draft.amount),
    pounds: draft.pounds.trim() ? Number(draft.pounds) : null,
});
