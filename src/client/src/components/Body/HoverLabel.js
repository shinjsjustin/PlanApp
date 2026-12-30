import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { placeLabel } from '../../lib/muscleLabel';

// The window, narrowed to the dialog the diagram sits in, if any.
const boundsAround = (element) => {
    const { clientWidth, clientHeight } = document.documentElement;
    const view = { left: 0, top: 0, right: clientWidth, bottom: clientHeight };
    const dialog = element.closest('[role="dialog"]')?.getBoundingClientRect();
    if (!dialog) return view;

    return {
        left: Math.max(view.left, dialog.left),
        top: Math.max(view.top, dialog.top),
        right: Math.min(view.right, dialog.right),
        bottom: Math.min(view.bottom, dialog.bottom),
    };
};

// Hidden from screen readers: it only repeats a name for the pointer.
const HoverLabel = ({ text, x, y, anchorRef }) => {
    const labelRef = useRef(null);

    // Placed before paint, as its size is only known once it is in the page.
    useLayoutEffect(() => {
        const label = labelRef.current;
        const size = { width: label.offsetWidth, height: label.offsetHeight };
        const { left, top } = placeLabel({ x, y }, size, boundsAround(anchorRef.current));
        label.style.left = `${left}px`;
        label.style.top = `${top}px`;
    });

    return createPortal(
        <div ref={labelRef} className="body-hover-label" aria-hidden="true">{text}</div>,
        document.body
    );
};

export default HoverLabel;
