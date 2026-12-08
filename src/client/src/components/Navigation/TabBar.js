import React from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import useIsPhone from '../../hooks/useIsPhone';
import '../Styling/TabBar.css';

export const TAB_PATHS = ['/projects', '/reminders', '/chores', '/rhythm', '/calendar', '/thoughts', '/address-book'];

// Standalone (home-screen) mode has no Safari chrome, so phones get their
// navigation from this bar. A project page has its own bar and back arrow.
export default function TabBar() {
    const isPhone = useIsPhone();
    const { pathname } = useLocation();

    const isTabPage = TAB_PATHS.some((path) => matchPath(path, pathname));
    if (!isPhone || !localStorage.getItem('token') || !isTabPage) return null;

    return (
        <>
            <nav className="tab-bar" aria-label="Tabs">
                <NavLink to="/projects" end className="tab-bar-link">Home</NavLink>
                <NavLink to="/reminders" className="tab-bar-link">Reminders</NavLink>
                <NavLink to="/chores" className="tab-bar-link">Chores</NavLink>
                <NavLink to="/calendar" className="tab-bar-link">Calendar</NavLink>
                <NavLink to="/thoughts" className="tab-bar-link">Thoughts</NavLink>
                <NavLink to="/address-book" className="tab-bar-link">Address Book</NavLink>
            </nav>
            <div className="tab-bar-spacer" />
        </>
    );
}
