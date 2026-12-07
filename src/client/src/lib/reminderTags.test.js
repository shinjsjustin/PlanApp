import { tagsInUse, filterByTag, cleanTagName, findTag, tagBarItems, NO_TAG } from './reminderTags';

const work = { id: 1, name: 'Work' };
const home = { id: 2, name: 'home' };
const zed = { id: 3, name: 'Zed' };

const reminders = [
    { id: 10, tags: [work, zed] },
    { id: 11, tags: [home] },
    { id: 12 },
    { id: 13, tags: [work] },
];

describe('tagsInUse', () => {
    it('returns each tag once with count, sorted by name ignoring case', () => {
        expect(tagsInUse(reminders)).toEqual([
            { id: 2, name: 'home', count: 1 },
            { id: 1, name: 'Work', count: 2 },
            { id: 3, name: 'Zed', count: 1 },
        ]);
    });

    it('returns [] when no reminder has tags', () => {
        expect(tagsInUse([{ id: 1 }, { id: 2, tags: [] }])).toEqual([]);
    });

    it('does not mutate input', () => {
        const copy = JSON.parse(JSON.stringify(reminders));
        tagsInUse(reminders);
        expect(reminders).toEqual(copy);
    });
});

describe('filterByTag', () => {
    it('keeps only reminders carrying the tag, in input order', () => {
        expect(filterByTag(reminders, 1).map((r) => r.id)).toEqual([10, 13]);
    });

    it('returns the input when tagId is null', () => {
        expect(filterByTag(reminders, null)).toBe(reminders);
    });

    it('returns [] for a tag nobody carries', () => {
        expect(filterByTag(reminders, 99)).toEqual([]);
    });
});

describe('cleanTagName', () => {
    it.each([
        ['  Work ', 'Work'],
        ['a'.repeat(32), 'a'.repeat(32)],
        ['a'.repeat(33), null],
        ['   ', null],
        ['', null],
    ])('cleans %j', (input, expected) => {
        expect(cleanTagName(input)).toBe(expected);
    });
});

describe('findTag', () => {
    it('matches ignoring case and surrounding spaces', () => {
        expect(findTag([home, work], ' work ')).toBe(work);
    });

    it('returns null when nothing matches or text is blank', () => {
        expect(findTag([home, work], 'other')).toBeNull();
        expect(findTag([home, work], '  ')).toBeNull();
    });
});

describe('filterByTag with NO_TAG', () => {
    it('keeps only reminders with no tags, in input order', () => {
        const list = [...reminders, { id: 14, tags: [] }];
        expect(filterByTag(list, NO_TAG).map((r) => r.id)).toEqual([12, 14]);
    });

    it('cannot equal a numeric tag id', () => {
        expect(typeof NO_TAG).not.toBe('number');
    });
});

describe('tagBarItems', () => {
    it('gives All, each tag with its count sorted by name, then No tag when some reminder has none', () => {
        expect(tagBarItems(reminders)).toEqual([
            { key: null, label: 'All', count: 4 },
            { key: 2, label: 'home', count: 1 },
            { key: 1, label: 'Work', count: 2 },
            { key: 3, label: 'Zed', count: 1 },
            { key: NO_TAG, label: 'No tag', count: 1 },
        ]);
    });

    it('omits No tag when every reminder has a tag', () => {
        const tagged = [{ id: 1, tags: [work] }, { id: 2, tags: [work, home] }];
        expect(tagBarItems(tagged).map((i) => i.key)).toEqual([null, 2, 1]);
    });

    it('gives only All and No tag when nothing is tagged, and All 0 for no reminders', () => {
        expect(tagBarItems([{ id: 1 }, { id: 2, tags: [] }])).toEqual([
            { key: null, label: 'All', count: 2 },
            { key: NO_TAG, label: 'No tag', count: 2 },
        ]);
        expect(tagBarItems([])).toEqual([{ key: null, label: 'All', count: 0 }]);
    });
});
