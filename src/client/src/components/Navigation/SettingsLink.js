import React from 'react';
import { Link } from 'react-router-dom';

// Shows on phones too: there is no Settings tab in the tab bar.
export default function SettingsLink() {
    return <Link className="neon-button" to="/shortcuts">Settings</Link>;
}
