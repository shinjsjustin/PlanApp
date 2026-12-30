'use strict';

// Static pages the visual suite visits. `open` is the name of a button to click
// before the screenshot, for forms that start closed. Project pages depend on
// the user's projects and are built in routes.spec.js. `passesUnder` lists the
// sticky elements that the page's content is meant to scroll behind. A card
// form's footer is one, as page content behind a pop-up is no fault.
const CARD_FORM_BARS = ['div.body-stage', 'div.body-form-footer'];

const ROUTES = [
    { name: 'home signed out', path: '/', signedIn: false },
    { name: 'home signed in', path: '/', signedIn: true },
    { name: 'login', path: '/login', signedIn: false },
    { name: 'projects', path: '/projects', signedIn: true },
    { name: 'track', path: '/track', signedIn: true },
    { name: 'body', path: '/body', signedIn: true, passesUnder: ['div.body-stage'] },
    { name: 'body history', path: '/body', signedIn: true, open: 'History', passesUnder: ['div.body-stage'] },
    { name: 'body new card form', path: '/body', signedIn: true, open: 'New card', passesUnder: CARD_FORM_BARS },
    { name: 'body edit form', path: '/body', signedIn: true, open: 'Edit', passesUnder: CARD_FORM_BARS },
    { name: 'thoughts', path: '/thoughts', signedIn: true },
    { name: 'waiting', path: '/waiting', signedIn: true },
    { name: 'waiting new form', path: '/waiting', signedIn: true, open: '+ New' },
    { name: 'chores', path: '/chores', signedIn: true },
    { name: 'chores new form', path: '/chores', signedIn: true, open: 'New chore' },
    { name: 'chores edit form', path: '/chores', signedIn: true, open: 'Edit' },
    { name: 'chores history', path: '/chores', signedIn: true, open: 'History' },
    { name: 'lived', path: '/lived', signedIn: true },
    { name: 'address book', path: '/address-book', signedIn: true },
    { name: 'address book add person form', path: '/address-book', signedIn: true, open: 'Add person' },
    { name: 'address book add place form', path: '/address-book', signedIn: true, open: 'Add place' },
    { name: 'combinations ring', path: '/combinations', signedIn: true },
    { name: 'combinations grid', path: '/combinations?view=grid', signedIn: true },
    { name: 'combinations walkthrough', path: '/combinations?view=walk', signedIn: true },
];

module.exports = { ROUTES };
