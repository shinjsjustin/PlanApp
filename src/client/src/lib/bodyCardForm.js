// Pure helpers behind the card form. A draft holds one role per area, so no muscle can be in both lists.

const MAX_NAME_LENGTH = 100;

export const MEASURE_OPTIONS = [
    { value: 'reps', label: 'Reps' },
    { value: 'feet', label: 'Feet' },
    { value: 'steps', label: 'Steps' },
    { value: 'seconds', label: 'Seconds' },
];

export const emptyDraft = () => ({ name: '', measure: MEASURE_OPTIONS[0].value, roles: {} });

// No role maps to main, and the last role maps back to none.
const NEXT_ROLE = { undefined: 'main', main: 'secondary', secondary: '' };
const PICK_LEVELS = { main: 1, secondary: 0.4 };

const rolesFor = (areas, role) => Object.fromEntries(areas.map((area) => [area, role]));

export const fromCard = (card) => ({
    name: card.name,
    measure: card.measure,
    roles: { ...rolesFor(card.main, 'main'), ...rolesFor(card.secondary, 'secondary') },
});

export const setRole = (draft, area, role) => {
    const roles = { ...draft.roles };
    if (role) roles[area] = role;
    else delete roles[area];
    return { ...draft, roles };
};

export const cycleRole = (draft, area) => setRole(draft, area, NEXT_ROLE[draft.roles[area]]);

// The form's diagram shows this card's picks, not recent training.
export const pickedAreas = (areas, roles) => areas.map((item) => ({ ...item, level: PICK_LEVELS[roles[item.area]] ?? 0 }));

const areasWith = (roles, role) => Object.keys(roles).filter((area) => roles[area] === role);

export const validate = (draft) => {
    const errors = {};
    const name = draft.name.trim();
    if (!name) errors.name = 'Enter a name.';
    else if (name.length > MAX_NAME_LENGTH) errors.name = `Shorten the name to ${MAX_NAME_LENGTH} characters or fewer.`;
    if (areasWith(draft.roles, 'main').length === 0) errors.main = 'Pick at least one main muscle.';
    return errors;
};

export const toPayload = (draft) => ({
    name: draft.name.trim(),
    measure: draft.measure,
    main: areasWith(draft.roles, 'main'),
    secondary: areasWith(draft.roles, 'secondary'),
});
