import React from 'react';
import { Link } from 'react-router-dom';
import LivedView from '../Calendar/LivedView';

const LivedPage = () => (
    <main>
        <h1>Lived</h1>
        <Link to="/track">Back to Track</Link>
        <LivedView />
    </main>
);

export default LivedPage;
