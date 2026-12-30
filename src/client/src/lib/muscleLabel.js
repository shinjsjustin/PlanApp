// Pure helpers behind the muscle name label that follows the pointer.

const POINTER_OFFSET = 14;

export const labelText = (name, role) => (role ? `${name}, ${role}` : name);

// One axis: after the pointer, else before it, and never outside [min, max].
const placeAxis = (at, length, min, max) => {
    const after = at + POINTER_OFFSET;
    const preferred = after + length > max ? at - POINTER_OFFSET - length : after;
    return Math.max(min, Math.min(preferred, max - length));
};

export const placeLabel = (pointer, size, bounds) => ({
    left: placeAxis(pointer.x, size.width, bounds.left, bounds.right),
    top: placeAxis(pointer.y, size.height, bounds.top, bounds.bottom),
});
