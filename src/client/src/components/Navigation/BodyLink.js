import React from 'react';
import { Link } from 'react-router-dom';

// Shown on phone and desktop: Body is reached from the Track header, not the tab bar.
export default function BodyLink() {
    return <Link className="neon-button" to="/body">Body</Link>;
}
