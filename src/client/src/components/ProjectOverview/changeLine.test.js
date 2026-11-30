import { changeLine } from './changeLine';

describe('changeLine', () => {
    it.each([
        [{ kind: 'posted', actor: 'bourne', text: 'Checked supplier prices' }, 'Bourne: Checked supplier prices'],
        [{ kind: 'posted', actor: 'justin', text: 'Rang the supplier' }, 'You: Rang the supplier'],
        [{ kind: 'todo_done', actor: 'justin', text: 'Pay rent' }, 'You finished "Pay rent"'],
        [{ kind: 'todo_added', actor: 'bourne', text: 'Call Sam' }, 'Bourne added "Call Sam"'],
        [{ kind: 'note_saved', actor: 'justin', text: 'Headline' }, 'Note saved: "Headline"'],
        [{ kind: 'posted', actor: 'sam', text: 'Hello' }, 'sam: Hello'],
    ])('words %j', (change, expected) => {
        expect(changeLine(change)).toBe(expected);
    });
});
