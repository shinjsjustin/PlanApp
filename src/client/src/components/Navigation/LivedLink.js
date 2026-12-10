import React from 'react';
import { Link } from 'react-router-dom';

// Shown on phone and desktop: Lived is reached from the Track header, not the tab bar.
export default function LivedLink() {
    return <Link className="neon-button" to="/lived">Lived</Link>;
}
