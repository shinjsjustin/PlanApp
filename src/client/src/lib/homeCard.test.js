import { homeCardModel } from './homeCard';

const TODAY = '2026-09-10';

const seq = (id, overrides = {}) => ({
    id,
    title: `Seq ${id}`,
    date: TODAY,
    owner: 'justin',
    todos: [],
    ...overrides,
});

const todo = (id, status = 'incomplete', linked = false) => ({ id, text: `T${id}`, status, linked });

describe('homeCardModel frontier', () => {
    test('keeps every to-do in payload order, done and linked included, uncapped', () => {
        const todos = [
            todo(5, 'complete'),
            todo(1, 'incomplete', true),
            todo(9),
            todo(2, 'blocked'),
            todo(3),
            todo(4),
            todo(6, 'complete', true),
            todo(7),
        ];

        const model = homeCardModel({ frontier: { id: 3, todos }, datedSequences: [] }, TODAY);

        expect(model.frontier.map((t) => t.id)).toEqual([5, 1, 9, 2, 3, 4, 6, 7]);
        expect(model.frontier[1].linked).toBe(true);
        expect(model.frontier[0].status).toBe('complete');
    });

    test.each([
        ['null', null],
        ['missing', undefined],
        ['without todos', { id: 3 }],
        ['with an empty list', { id: 3, todos: [] }],
    ])('yields an empty list for a frontier that is %s', (_label, frontier) => {
        expect(homeCardModel({ frontier, datedSequences: [] }, TODAY).frontier).toEqual([]);
    });
});

describe('homeCardModel dated sequences', () => {
    test("splits today's sequences by owner and drops everything else", () => {
        const project = {
            frontier: null,
            datedSequences: [
                seq(1),
                seq(2, { owner: 'bourne' }),
                seq(3, { date: '2026-09-11' }),
                seq(4, { owner: 'bourne', date: '2026-09-09' }),
                seq(5, { owner: 'someone' }),
                seq(6),
            ],
        };

        const model = homeCardModel(project, TODAY);

        expect(model.justin.map((s) => s.id)).toEqual([1, 6]);
        expect(model.bourne.map((s) => s.id)).toEqual([2]);
    });

    test('treats a missing datedSequences as empty', () => {
        const model = homeCardModel({ frontier: null }, TODAY);

        expect(model.justin).toEqual([]);
        expect(model.bourne).toEqual([]);
    });
});
