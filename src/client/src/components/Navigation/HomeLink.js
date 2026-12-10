import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, matchPath, useLocation } from 'react-router-dom';
import useIsPhone from '../../hooks/useIsPhone';
import { TAB_PATHS } from './TabBar';
import '../Styling/TabBar.css';

const HIDDEN_PATHS = ['/', '/login', '/register', '/post-register', '/access-denied', '/projects'];
const PROJECT_PAGE = '/projects/*';

// App renders this after the routes, so the link is portalled into a slot at
// the top of <body>: it sits in the page flow above the content instead of
// floating over headings, tab bars or scrolled content.
function useTopSlot() {
    const [slot, setSlot] = useState(null);
    useLayoutEffect(() => {
        const element = document.createElement('div');
        element.className = 'home-link-slot';
        document.body.prepend(element);
        setSlot(element);
        return () => element.remove();
    }, []);
    return slot;
}

// A way back Home (/projects) on pages the phone tab bar doesn't cover.
export default function HomeLink() {
    const isPhone = useIsPhone();
    const { pathname } = useLocation();
    const slot = useTopSlot();

    const matches = (path) => matchPath(path, pathname);
    const isHidden =
        HIDDEN_PATHS.some(matches) ||
        (isPhone && (TAB_PATHS.some(matches) || matches(PROJECT_PAGE)));
    if (!slot || !localStorage.getItem('token') || isHidden) return null;

    return createPortal(<Link to="/projects" className="home-link">Home</Link>, slot);
}
