import React, { useRef, useState } from 'react';

import { BODY_VIEWS } from '../../lib/bodyArt';
import { labelText } from '../../lib/muscleLabel';
import HoverLabel from './HoverLabel';

// Brightness is the blue fill; selection is only ever the outline.
const BodyDiagram = ({ areas, roles, onPick, showRoles = false }) => {
    const figuresRef = useRef(null);
    const [hover, setHover] = useState(null);
    const hovered = areas.find(({ area }) => area === hover?.area);
    const levels = Object.fromEntries(areas.map(({ area, level }) => [area, level]));

    // Touch has no hover, and a label raised by a tap would stick.
    const trackHover = ({ pointerType, target, clientX, clientY }) => {
        if (pointerType === 'touch') return;
        const area = target.closest('[data-area]')?.dataset.area;
        setHover(area ? { area, x: clientX, y: clientY } : null);
    };
    const clearHover = () => setHover(null);

    return (
        <div
            ref={figuresRef}
            className="body-figures"
            onPointerMove={trackHover}
            onPointerLeave={clearHover}
            onPointerCancel={clearHover}
        >
            {BODY_VIEWS.map(({ id, name, viewBox, shapes }) => (
                <svg key={id} className="body-figure" viewBox={viewBox} role="img" aria-label={name}>
                    {shapes.map(({ area, points }) => (
                        <g
                            key={points}
                            className={area ? 'body-area' : undefined}
                            data-area={area ?? undefined}
                            onClick={area ? () => onPick(area) : undefined}
                        >
                            <polygon className="body-base" points={points} />
                            {area && <polygon className="body-fill" points={points} fillOpacity={levels[area]} />}
                        </g>
                    ))}
                    {shapes.filter(({ area }) => area && area === hover?.area).map(({ points }) => (
                        <polygon key={points} className="body-highlight" points={points} />
                    ))}
                    {/* Drawn last so that neighbouring shapes never cover an outline. */}
                    {shapes.filter(({ area }) => roles[area]).map(({ area, points }) => (
                        <polygon key={points} className={`body-outline body-outline--${roles[area]}`} points={points} />
                    ))}
                </svg>
            ))}
            {hovered && (
                <HoverLabel
                    text={labelText(hovered.name, showRoles ? roles[hovered.area] : undefined)}
                    x={hover.x}
                    y={hover.y}
                    anchorRef={figuresRef}
                />
            )}
        </div>
    );
};

export default BodyDiagram;
