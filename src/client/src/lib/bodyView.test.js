import { cardsFor, daysLabel, entryLabel, lastLabel, selectedRoles, toggleSelection } from './bodyView';

const card = (id, extra) => ({
    id, name: `Card ${id}`, measure: 'reps', main: [], secondary: [], archivedAt: null, last: null, ...extra,
});
const row = card(1, { main: ['upper-back'], secondary: ['biceps'] });
const curl = card(2, { main: ['biceps'], secondary: ['forearms'] });
const chinUp = card(3, { main: ['biceps', 'upper-back'] });

describe('selection', () => {
    test('picking a card marks its main and secondary areas apart', () => {
        const selection = toggleSelection(null, { kind: 'card', id: 1 });

        expect(selectedRoles(selection, [row, curl])).toEqual({ 'upper-back': 'main', biceps: 'secondary' });
    });

    test('picking the same card again clears it', () => {
        const selection = toggleSelection({ kind: 'card', id: 1 }, { kind: 'card', id: 1 });

        expect(selection).toBeNull();
        expect(selectedRoles(selection, [row])).toEqual({});
    });

    test('picking the same muscle again clears it', () => {
        expect(toggleSelection({ kind: 'area', area: 'abs' }, { kind: 'area', area: 'abs' })).toBeNull();
    });

    test('picking a muscle replaces the card and counts as main', () => {
        const selection = toggleSelection({ kind: 'card', id: 1 }, { kind: 'area', area: 'chest' });

        expect(selectedRoles(selection, [row])).toEqual({ chest: 'main' });
    });

    test('picking another card or muscle replaces the pick', () => {
        expect(toggleSelection({ kind: 'card', id: 1 }, { kind: 'card', id: 2 })).toEqual({ kind: 'card', id: 2 });
        expect(toggleSelection({ kind: 'area', area: 'abs' }, { kind: 'area', area: 'chest' }))
            .toEqual({ kind: 'area', area: 'chest' });
    });

    test('a selected card that is gone marks nothing', () => {
        expect(selectedRoles({ kind: 'card', id: 9 }, [row])).toEqual({});
    });
});

describe('cardsFor', () => {
    test('lists the cards that work a muscle, main ones first', () => {
        const press = card(4, { main: ['chest'] });

        expect(cardsFor('biceps', [row, curl, press, chinUp])).toEqual([
            { card: curl, role: 'main' },
            { card: chinUp, role: 'main' },
            { card: row, role: 'secondary' },
        ]);
    });

    test('leaves archived cards out', () => {
        const old = card(5, { main: ['biceps'], archivedAt: '2026-10-01T00:00:00.000Z' });

        expect(cardsFor('biceps', [old, curl])).toEqual([{ card: curl, role: 'main' }]);
    });
});

describe('daysLabel', () => {
    test.each([
        [null, 'Never'],
        [0, 'Today'],
        [-1, 'Today'],
        [1, 'Yesterday'],
        [5, '5 days ago'],
    ])('labels %p as %s', (daysSince, label) => {
        expect(daysLabel(daysSince)).toBe(label);
    });
});

describe('lastLabel', () => {
    const last = { sets: 3, amount: 10, pounds: 25, doneOn: '2026-10-29' };

    test('gives sets, amount, measure and pounds', () => {
        expect(lastLabel(card(1, { last }))).toBe('3 x 10 reps, 25 lb');
    });

    test('leaves pounds out when there are none', () => {
        expect(lastLabel(card(1, { measure: 'seconds', last: { ...last, pounds: null } }))).toBe('3 x 10 seconds');
    });

    test('keeps zero pounds', () => {
        expect(lastLabel(card(1, { last: { ...last, pounds: 0 } }))).toBe('3 x 10 reps, 0 lb');
    });

    test('is null for a card with no last entry', () => {
        expect(lastLabel(card(1))).toBeNull();
    });
});

describe('entryLabel', () => {
    const entry = { sets: 3, amount: 40, measure: 'feet', pounds: 25, doneOn: '2026-10-29' };

    test('uses the measure stored on the entry', () => {
        expect(entryLabel(entry)).toBe('3 x 40 feet, 25 lb');
    });

    test('leaves pounds out when there are none', () => {
        expect(entryLabel({ ...entry, measure: 'steps', pounds: null })).toBe('3 x 40 steps');
    });
});
