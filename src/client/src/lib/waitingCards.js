import { filterByTag } from './reminderTags';

// The POST /waiting/cards body: blank date, time and tags are left out.
export function newCardBody({ title, dueDate, dueTime, tags }) {
    return {
        title: title.trim(),
        ...(dueDate ? { dueDate } : {}),
        ...(dueTime ? { dueTime } : {}),
        ...(tags && tags.length > 0 ? { tags } : {}),
    };
}

export function filterCards(cards, { tagKey, search }) {
    const wanted = search.trim().toLowerCase();
    const inTag = filterByTag(cards, tagKey);
    if (wanted === '') return inTag;
    return inTag.filter(
        (card) =>
            card.title.toLowerCase().includes(wanted) ||
            (card.tags || []).some((tag) => tag.name.toLowerCase().includes(wanted))
    );
}
