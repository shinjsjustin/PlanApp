import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.join(__dirname, 'Reminders.css'), 'utf8');

it('uses no hex or rgb colour literals in Reminders.css', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

it('uses no pixel spacing literals for padding, margin or gap', () => {
    expect(css).not.toMatch(/(?:padding|margin|gap)[a-z-]*:[^;]*\d+px/);
});

it('wraps long text with an overflow-wrap rule', () => {
    expect(css).toMatch(/overflow-wrap:\s*(?:anywhere|break-word)/);
});

const rule = (selector) => {
    const escaped = selector.replace(/[.[\]"=]/g, '\\$&');
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : '';
};

it('sets a light label colour on the place-select inside the form dialog', () => {
    expect(rule('.form-dialog .place-select')).toMatch(/color:\s*var\(--text-glow\)/);
});

it('sets a light 16px colour on the labels inside the reminders controls', () => {
    const body = rule('.reminders-controls label');
    expect(body).toMatch(/color:\s*var\(--text-glow\)/);
    expect(body).toMatch(/font-size:\s*16px/);
});

it('paints the reminder Delete button with the danger colour and white text', () => {
    const body = rule('.reminder-delete');
    expect(body).toMatch(/background:\s*var\(--color-danger\)/);
    expect(body).toMatch(/color:\s*var\(--text-white\)/);
    expect(body).toMatch(/border-color:\s*var\(--color-danger\)/);
    expect(body).toMatch(/margin-top:\s*var\(--space-lg\)/);
});

it('has no rules for the removed lanes, views, filter note or group heading', () => {
    expect(css).not.toMatch(
        /reminders-lane|reminders-views|reminders-filter-note|reminder-group-heading|reminder-details|\.reminder-list/
    );
});

const waiting = fs.readFileSync(path.join(__dirname, 'Waiting.css'), 'utf8');

const phoneBlock = () => {
    const start = waiting.indexOf('@media (max-width: 600px) {', waiting.indexOf('.tray-bar {'));
    const rest = waiting.slice(start);
    const end = rest.indexOf('\n}\n');
    return rest.slice(0, end);
};

const waitingRule = (css2, selector) => {
    const escaped = selector.replace(/[.[\]"=]/g, '\\$&');
    const match = css2.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : '';
};

it('shrinks phone cards to space-sm padding, font-md title and font-base meta', () => {
    const block = phoneBlock();
    expect(waitingRule(block, '.reminders-page .waiting-row--card')).toMatch(/padding:\s*var\(--space-sm\)/);
    expect(waitingRule(block, '.reminders-page .waiting-title')).toMatch(/font-size:\s*var\(--font-md\)/);
    const meta = waitingRule(block, '.reminders-page .waiting-meta');
    expect(meta).toMatch(/font-size:\s*var\(--font-base\)/);
    expect(waitingRule(block, '.reminders-page .waiting-line')).toMatch(/font-size:\s*var\(--font-base\)/);
});

it('styles the small gate card and owner marker from tokens only', () => {
    const gate = waitingRule(waiting, '.waiting-row--gate-small');
    expect(gate).toMatch(/padding:\s*var\(--space-sm\)/);
    const owner = waitingRule(waiting, '.waiting-owner');
    expect(owner).toMatch(/font-size:\s*var\(--font-sm\)/);
    expect(gate + owner).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|\d+px/);
});
