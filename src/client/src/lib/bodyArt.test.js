import { BODY_VIEWS } from './bodyArt';

// The 17 area keys of docs/body-api.md.
const AREA_KEYS = [
    'trapezius', 'upper-back', 'lower-back', 'chest', 'biceps', 'triceps', 'forearms',
    'back-shoulders', 'front-shoulders', 'obliques', 'adductors', 'abductors',
    'hamstrings', 'quads', 'calves', 'glutes', 'abs',
];
const MIDLINE_X = 500;

const [front, back] = BODY_VIEWS;

const toPoints = ({ points }) => {
    const values = points.trim().split(/\s+/).map(Number);
    return Array.from({ length: values.length / 2 }, (_, i) => [values[2 * i], values[2 * i + 1]]);
};
const shapesOf = (view, area) => view.shapes.filter((shape) => shape.area === area);
const isOnLeft = (shape) => toPoints(shape).every(([x]) => x < MIDLINE_X);
const isOnRight = (shape) => toPoints(shape).every(([x]) => x > MIDLINE_X);

test('has a front view and then a back view', () => {
    expect(BODY_VIEWS.map((view) => view.id)).toEqual(['front', 'back']);
    BODY_VIEWS.forEach((view) => expect(view.name).toEqual(expect.any(String)));
});

test('draws every area key across the two views and no unknown key', () => {
    const areas = BODY_VIEWS.flatMap((view) => view.shapes.map((shape) => shape.area));

    const tracked = new Set(areas.filter((area) => area !== null));

    expect([...tracked].sort()).toEqual([...AREA_KEYS].sort());
});

test('draws the untracked head, neck and knees with a null area', () => {
    // front: head 1, neck 2, knees 2; back: head 1, knees 2
    expect(shapesOf(front, null)).toHaveLength(5);
    expect(shapesOf(back, null)).toHaveLength(3);
});

test('keeps every point of every shape inside its viewBox', () => {
    BODY_VIEWS.forEach((view) => {
        const [minX, minY, width, height] = view.viewBox.split(' ').map(Number);
        view.shapes.forEach((shape) => {
            const points = toPoints(shape);
            expect(points.length).toBeGreaterThanOrEqual(3);
            points.forEach(([x, y]) => {
                expect(x).toBeGreaterThanOrEqual(minX);
                expect(x).toBeLessThanOrEqual(minX + width);
                expect(y).toBeGreaterThanOrEqual(minY);
                expect(y).toBeLessThanOrEqual(minY + height);
            });
        });
    });
});

test('gives both views the same viewBox, reaching the lowest calf point', () => {
    const lowestCalfY = Math.max(...shapesOf(back, 'calves').flatMap(toPoints).map(([, y]) => y));

    expect(lowestCalfY).toBe(2200);
    expect(front.viewBox).toBe(back.viewBox);
});

test('draws adductors on the front and the back', () => {
    expect(shapesOf(front, 'adductors')).toHaveLength(2);
    expect(shapesOf(back, 'adductors')).toHaveLength(2);
});

test('draws one abductor on each side of the back, mirrored about the midline', () => {
    const abductors = shapesOf(back, 'abductors');

    const left = abductors.filter(isOnLeft);
    const right = abductors.filter(isOnRight);

    expect(abductors).toHaveLength(2);
    expect(left).toHaveLength(1);
    expect(right).toHaveLength(1);
    const mirrored = toPoints(left[0]).map(([x, y]) => [2 * MIDLINE_X - x, y]);
    expect(toPoints(right[0])).toEqual(mirrored);
});

const edgesOf = (points) => points.map((point, i) => [point, points[(i + 1) % points.length]]);
const turn = ([ax, ay], [bx, by], [cx, cy]) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
const edgesCross = ([a, b], [c, d]) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
const contains = (polygon, [x, y]) => edgesOf(polygon).reduce((inside, [[ax, ay], [bx, by]]) => {
    const crosses = (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax);
    return crosses ? !inside : inside;
}, false);
const overlaps = (a, b) => edgesOf(a).some((edge) => edgesOf(b).some((other) => edgesCross(edge, other)))
    || a.some((point) => contains(b, point))
    || b.some((point) => contains(a, point));

test('keeps the hand-drawn abductors clear of every other shape on the back', () => {
    const abductors = shapesOf(back, 'abductors');
    const others = back.shapes.filter((shape) => shape.area !== 'abductors');

    expect(abductors).toHaveLength(2);
    abductors.forEach((abductor) => others.forEach((other) => {
        expect({ area: other.area, overlaps: overlaps(toPoints(abductor), toPoints(other)) })
            .toEqual({ area: other.area, overlaps: false });
    }));
});
