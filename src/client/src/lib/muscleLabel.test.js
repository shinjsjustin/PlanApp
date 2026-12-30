import { labelText, placeLabel } from './muscleLabel';

describe('labelText', () => {
    test.each([
        ['main', 'Chest, main'],
        ['secondary', 'Chest, secondary'],
        [undefined, 'Chest'],
    ])('with role %s reads "%s"', (role, text) => {
        expect(labelText('Chest', role)).toBe(text);
    });
});

describe('placeLabel', () => {
    const size = { width: 100, height: 30 };
    // A centred dialog: the bounds do not start at 0.
    const bounds = { left: 200, top: 100, right: 600, bottom: 500 };

    test.each([
        ['sits right of and below the pointer', { x: 300, y: 200 }, { left: 314, top: 214 }],
        ['may touch the far edges without flipping', { x: 486, y: 456 }, { left: 500, top: 470 }],
        ['stays unflipped in the top left corner', { x: 200, y: 100 }, { left: 214, top: 114 }],
        ['flips left near the right edge', { x: 590, y: 200 }, { left: 476, top: 214 }],
        ['flips up near the bottom edge', { x: 300, y: 490 }, { left: 314, top: 446 }],
        ['flips both ways in the bottom right corner', { x: 600, y: 500 }, { left: 486, top: 456 }],
        ['is clamped for a pointer past the top left', { x: 50, y: 20 }, { left: 200, top: 100 }],
        ['is clamped for a pointer past the bottom right', { x: 900, y: 800 }, { left: 500, top: 470 }],
    ])('%s', (_, pointer, place) => {
        expect(placeLabel(pointer, size, bounds)).toStrictEqual(place);
    });

    test('is clamped when neither side of the pointer has room', () => {
        const narrow = { left: 200, top: 100, right: 320, bottom: 150 };

        expect(placeLabel({ x: 260, y: 125 }, size, narrow)).toStrictEqual({ left: 200, top: 100 });
    });
});
