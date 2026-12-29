// Pure helpers behind the body page. A selection is null, {kind: 'card', id} or {kind: 'area', area}.

const isSamePick = (a, b) => a !== null && a.kind === b.kind && a.id === b.id && a.area === b.area;

export const toggleSelection = (current, next) => (isSamePick(current, next) ? null : next);

const rolesOf = (card) => Object.fromEntries([
    ...card.main.map((area) => [area, 'main']),
    ...card.secondary.map((area) => [area, 'secondary']),
]);

export const selectedRoles = (selection, cards) => {
    if (!selection) return {};
    if (selection.kind === 'area') return { [selection.area]: 'main' };
    const card = cards.find(({ id }) => id === selection.id);
    return card ? rolesOf(card) : {};
};

export const cardsFor = (area, cards) => {
    const active = cards.filter((card) => !card.archivedAt);
    const withRole = (role) => active.filter((card) => card[role].includes(area)).map((card) => ({ card, role }));
    return [...withRole('main'), ...withRole('secondary')];
};

export const daysLabel = (daysSince) => {
    if (daysSince === null) return 'Never';
    if (daysSince <= 0) return 'Today';
    if (daysSince === 1) return 'Yesterday';
    return `${daysSince} days ago`;
};

export const entryLabel = ({ sets, amount, measure, pounds }) => {
    const work = `${sets} x ${amount} ${measure}`;
    return pounds === null ? work : `${work}, ${pounds} lb`;
};

// A card's last entry is always in the card's current measure.
export const lastLabel = (card) => (card.last ? entryLabel({ ...card.last, measure: card.measure }) : null);
