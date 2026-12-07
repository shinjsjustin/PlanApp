const MAX_TAG_NAME_LENGTH = 32;

const byNameIgnoringCase = (a, b) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase());

export function tagsInUse(reminders) {
    const counts = new Map();
    reminders.forEach((reminder) => {
        (reminder.tags || []).forEach((tag) => {
            const seen = counts.get(tag.id);
            counts.set(tag.id, { id: tag.id, name: tag.name, count: seen ? seen.count + 1 : 1 });
        });
    });
    return [...counts.values()].sort(byNameIgnoringCase);
}

// A string, so it can never equal a numeric tag id.
export const NO_TAG = 'no-tag';

const hasNoTags = (reminder) => (reminder.tags || []).length === 0;

export function filterByTag(reminders, tagId) {
    if (tagId === null) return reminders;
    if (tagId === NO_TAG) return reminders.filter(hasNoTags);
    return reminders.filter((reminder) => (reminder.tags || []).some((tag) => tag.id === tagId));
}

export function tagBarItems(reminders) {
    const untagged = reminders.filter(hasNoTags).length;
    return [
        { key: null, label: 'All', count: reminders.length },
        ...tagsInUse(reminders).map((tag) => ({ key: tag.id, label: tag.name, count: tag.count })),
        ...(untagged > 0 ? [{ key: NO_TAG, label: 'No tag', count: untagged }] : []),
    ];
}

export function cleanTagName(text) {
    const name = String(text).trim();
    if (name === '' || name.length > MAX_TAG_NAME_LENGTH) return null;
    return name;
}

export function findTag(tags, text) {
    const name = cleanTagName(text);
    if (name === null) return null;
    const wanted = name.toLowerCase();
    return tags.find((tag) => tag.name.toLowerCase() === wanted) || null;
}
