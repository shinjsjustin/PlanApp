import React from 'react';
import { Link } from 'react-router-dom';
import LivedView from '../Calendar/LivedView';
import '../Styling/Track.css';

const LivedPage = () => (
    <main className="lived-page">
        <header className="track-header lived-page-header">
            <h1>Lived</h1>
            <Link className="neon-button" to="/track">Back to Track</Link>
        </header>
        <LivedView />
    </main>
);

export default LivedPage;
