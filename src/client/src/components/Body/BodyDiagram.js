import React from 'react';

import { BODY_VIEWS } from '../../lib/bodyArt';

// Brightness is the blue fill; selection is only ever the outline.
const BodyDiagram = ({ areas, roles, onPick }) => {
    const levels = Object.fromEntries(areas.map(({ area, level }) => [area, level]));

    return (
        <div className="body-figures">
            {BODY_VIEWS.map(({ id, name, viewBox, shapes }) => (
                <svg key={id} className="body-figure" viewBox={viewBox} role="img" aria-label={name}>
                    {shapes.map(({ area, points }) => (
                        <g
                            key={points}
                            className={area ? 'body-area' : undefined}
                            onClick={area ? () => onPick(area) : undefined}
                        >
                            <polygon className="body-base" points={points} />
                            {area && <polygon className="body-fill" points={points} fillOpacity={levels[area]} />}
                        </g>
                    ))}
                    {/* Drawn last so that neighbouring shapes never cover an outline. */}
                    {shapes.filter(({ area }) => roles[area]).map(({ area, points }) => (
                        <polygon key={points} className={`body-outline body-outline--${roles[area]}`} points={points} />
                    ))}
                </svg>
            ))}
        </div>
    );
};

export default BodyDiagram;
