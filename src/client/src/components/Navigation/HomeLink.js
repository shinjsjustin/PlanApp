import React from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import useIsPhone from '../../hooks/useIsPhone';
import { TAB_PATHS } from './TabBar';
import '../Styling/TabBar.css';

const HIDDEN_PATHS = ['/', '/login', '/register', '/post-register', '/access-denied', '/projects'];
const PROJECT_PAGE = '/projects/*';

// A way back Home (/projects) on pages the phone tab bar doesn't cover.
export default function HomeLink() {
    const isPhone = useIsPhone();
    const { pathname } = useLocation();

    const matches = (path) => matchPath(path, pathname);
    const isHidden =
        HIDDEN_PATHS.some(matches) ||
        (isPhone && (TAB_PATHS.some(matches) || matches(PROJECT_PAGE)));
    if (!localStorage.getItem('token') || isHidden) return null;

    return <Link to="/projects" className="home-link">Home</Link>;
}
