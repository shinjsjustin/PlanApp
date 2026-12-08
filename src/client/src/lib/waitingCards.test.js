import { filterCards, newCardBody } from './waitingCards';
import { NO_TAG } from './reminderTags';

describe('newCardBody', () => {
    test('trims the title and drops blank date, time and tags', () => {
        expect(newCardBody({ title: '  Call Sam  ', dueDate: '', dueTime: '', tags: [] })).toEqual({ title: 'Call Sam' });
    });

    test('drops a missing date, time and tags', () => {
        expect(newCardBody({ title: 'x' })).toEqual({ title: 'x' });
    });

    test('keeps a set date, time and tags', () => {
        expect(newCardBody({ title: 'x', dueDate: '2026-12-09', dueTime: '09:30', tags: ['home'] })).toEqual({
            title: 'x',
            dueDate: '2026-12-09',
            dueTime: '09:30',
            tags: ['home'],
        });
    });
});

describe('filterCards', () => {
    const home = { id: 3, name: 'Home' };
    const work = { id: 4, name: 'Work' };
    const cards = [
        { id: 'a', title: 'Call Sam', tags: [home] },
        { id: 'b', title: 'Fix sink', tags: [home, work] },
        { id: 'c', title: 'Email boss', tags: [work] },
        { id: 'd', title: 'Loose end', tags: [] },
    ];
    const ids = (list) => list.map((c) => c.id);

    test('null tag and blank search keep all', () => {
        expect(ids(filterCards(cards, { tagKey: null, search: '   ' }))).toEqual(['a', 'b', 'c', 'd']);
    });

    test('matches the title ignoring case', () => {
        expect(ids(filterCards(cards, { tagKey: null, search: ' SAM ' }))).toEqual(['a']);
    });

    test('matches a tag name ignoring case', () => {
        expect(ids(filterCards(cards, { tagKey: null, search: 'wor' }))).toEqual(['b', 'c']);
    });

    test('searches only within the chosen tag', () => {
        expect(ids(filterCards(cards, { tagKey: 3, search: 'wor' }))).toEqual(['b']);
    });

    test('the no-tag key keeps untagged cards', () => {
        expect(ids(filterCards(cards, { tagKey: NO_TAG, search: '' }))).toEqual(['d']);
    });
});
