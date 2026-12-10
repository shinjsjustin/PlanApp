import React from 'react';

import '../Styling/ProjectTabs.css';

const ICON_PROPS = {
    viewBox: '0 0 24 24',
    width: 24,
    height: 24,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
};

const ICONS = {
    overview: (
        <svg {...ICON_PROPS}>
            <rect x="4" y="4" width="7" height="7" />
            <rect x="13" y="4" width="7" height="7" />
            <rect x="4" y="13" width="7" height="7" />
            <rect x="13" y="13" width="7" height="7" />
        </svg>
    ),
    todos: (
        <svg {...ICON_PROPS}>
            <path d="M4 7l2 2 3-4" />
            <path d="M12 7h8" />
            <path d="M4 17l2 2 3-4" />
            <path d="M12 17h8" />
        </svg>
    ),
    thoughts: (
        <svg {...ICON_PROPS}>
            <path d="M6 3h9l4 4v14H6z" />
            <path d="M9 12h7" />
            <path d="M9 16h7" />
        </svg>
    ),
};

const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'todos', label: "To-do's" },
    { id: 'thoughts', label: 'Thoughts' },
];

// Three equal parts along the bottom; the active one gets a cyan bar on its top edge.
const ProjectTabBar = ({ activeTab, onSelect }) => (
    <nav className="project-tab-bar" aria-label="Project tabs">
        {TABS.map(({ id, label }) => (
            <button
                key={id}
                type="button"
                className="project-tab-bar-item"
                aria-current={id === activeTab ? 'page' : undefined}
                onClick={() => onSelect(id)}
            >
                {ICONS[id]}
                <span>{label}</span>
            </button>
        ))}
    </nav>
);

export default ProjectTabBar;
