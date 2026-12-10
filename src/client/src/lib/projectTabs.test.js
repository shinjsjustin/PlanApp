import {
    PROJECT_TABS,
    tabOf,
    changeSentence,
    waitedLabel,
    changeTimeLabel,
    frontierTodos,
    openTodoCount,
    noteTitle,
    notePreview,
} from './projectTabs';

describe('PROJECT_TABS', () => {
    it('lists the three tabs in order', () => {
        expect(PROJECT_TABS).toEqual(['overview', 'todos', 'thoughts']);
    });
});

describe('tabOf', () => {
    it.each([
        ['', 'overview'],
        ['tab=todos', 'todos'],
        ['tab=notes', 'thoughts'],
        ['tab=thoughts', 'thoughts'],
        ['tab=overview', 'overview'],
        ['tab=junk', 'overview'],
        ['sequence=4', 'todos'],
        ['sequence=4&tab=thoughts', 'todos'],
    ])('reads "%s" as %s', (query, expected) => {
        expect(tabOf(new URLSearchParams(query))).toBe(expected);
    });
});

describe('changeSentence', () => {
    it.each([
        [{ kind: 'todo_done', actor: 'justin', text: 'Pay rent' }, 'You finished "Pay rent"'],
        [{ kind: 'todo_done', actor: 'bourne', text: 'Pay rent' }, 'Bourne finished "Pay rent"'],
        [{ kind: 'todo_added', actor: 'justin', text: 'Call Sam' }, 'You added "Call Sam"'],
        [{ kind: 'todo_added', actor: 'bourne', text: 'Call Sam' }, 'Bourne added "Call Sam"'],
        [{ kind: 'blocker_added', actor: 'bourne', text: 'Need API key' }, 'Blocker added: Need API key'],
        [{ kind: 'blocker_cleared', actor: 'justin', text: 'Need API key' }, 'Blocker cleared: Need API key'],
        [{ kind: 'note_saved', actor: 'justin', text: 'Headline' }, 'Note saved: "Headline"'],
        [{ kind: 'posted', actor: 'bourne', text: 'Finished the import' }, 'Finished the import'],
    ])('words %j', (change, expected) => {
        expect(changeSentence(change)).toBe(expected);
    });
});

describe('waitedLabel', () => {
    const now = new Date(2026, 10, 29, 12, 0);

    it.each([
        [new Date(2026, 10, 29, 8, 0), 'today'],
        [new Date(2026, 10, 28, 8, 0), '1 day'],
        [new Date(2026, 10, 24, 12, 0), '5 days'],
    ])('labels %s as %s', (createdAt, expected) => {
        expect(waitedLabel(createdAt.toISOString(), now)).toBe(expected);
    });
});

describe('changeTimeLabel', () => {
    const now = new Date(2026, 10, 29, 15, 0);

    it.each([
        [new Date(2026, 10, 29, 9, 5), '09:05'],
        [new Date(2026, 10, 29, 23, 59), '23:59'],
        [new Date(2026, 10, 28, 23, 59), 'Yesterday'],
        [new Date(2026, 10, 27, 10, 0), 'Nov 27'],
    ])('labels %s as %s', (createdAt, expected) => {
        expect(changeTimeLabel(createdAt.toISOString(), now)).toBe(expected);
    });
});

describe('frontierTodos and openTodoCount', () => {
    const state = {
        layers: { 1: { id: 1, title: 'Plan' }, 2: { id: 2, title: 'Build' } },
        sequences: {
            10: { id: 10, layerId: 1 },
            11: { id: 11, layerId: 2 },
        },
        todos: {
            1: { id: 1, sequenceId: 10, position: 2, status: 'incomplete' },
            2: { id: 2, sequenceId: 10, position: 1, status: 'blocked' },
            3: { id: 3, sequenceId: 10, position: 0, status: 'complete' },
            4: { id: 4, sequenceId: 11, position: 0, status: 'incomplete' },
        },
    };

    it('gives open to-dos of the sequence by position with the layer title', () => {
        const result = frontierTodos(state, 10);

        expect(result.map((r) => r.todo.id)).toEqual([2, 1]);
        expect(result.map((r) => r.layerTitle)).toEqual(['Plan', 'Plan']);
    });

    describe('with linked to-dos', () => {
        const linkedState = {
            layers: { 1: { id: 1, title: 'Plan' }, 2: { id: 2, title: 'Build' }, 3: { id: 3, title: 'Now' } },
            sequences: {
                10: { id: 10, layerId: 1 },
                11: { id: 11, layerId: 2 },
                12: { id: 12, layerId: 3, isFrontier: true },
            },
            todos: {
                1: { id: 1, sequenceId: 12, position: 1, status: 'incomplete' },
                2: { id: 2, sequenceId: 12, position: 0, status: 'incomplete', frontierPosition: 5 },
                3: { id: 3, sequenceId: 10, position: 0, status: 'incomplete', frontierPosition: 2 },
                4: { id: 4, sequenceId: 11, position: 0, status: 'incomplete', frontierPosition: 1 },
                5: { id: 5, sequenceId: 11, position: 1, status: 'complete', frontierPosition: 0 },
                6: { id: 6, sequenceId: 11, position: 2, status: 'incomplete' },
            },
        };

        it('lists own open to-dos, then open linked ones by frontier position', () => {
            const result = frontierTodos(linkedState, 12);

            expect(result.map((r) => r.todo.id)).toEqual([2, 1, 4, 3]);
        });

        it('gives each linked row its home sequence layer title', () => {
            const result = frontierTodos(linkedState, 12);

            expect(result.map((r) => r.layerTitle)).toEqual(['Now', 'Now', 'Build', 'Plan']);
        });
    });

    it('gives an empty list for a null or missing sequence', () => {
        expect(frontierTodos(state, null)).toEqual([]);
        expect(frontierTodos(state, 99)).toEqual([]);
    });

    it('counts to-dos that are not complete', () => {
        expect(openTodoCount(state)).toBe(3);
    });
});

describe('noteTitle and notePreview', () => {
    it('gives the first line as the title', () => {
        expect(noteTitle('Headline\nOne\nTwo\nThree')).toBe('Headline');
    });

    it('gives the next two lines as the preview', () => {
        expect(notePreview('Headline\nOne\nTwo\nThree')).toBe('One\nTwo');
    });

    it('gives a short preview for a short note', () => {
        expect(notePreview('Headline')).toBe('');
        expect(notePreview('Headline\nOne')).toBe('One');
    });

    it('skips blank lines', () => {
        expect(noteTitle('\n  Headline  \n\nOne')).toBe('Headline');
        expect(notePreview('Headline\n\nOne\n\nTwo\nThree')).toBe('One\nTwo');
    });
});
