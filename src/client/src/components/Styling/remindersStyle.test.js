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

it('does not paint the pressed view button with the primary green', () => {
    const body = rule('.reminders-views [aria-pressed="true"]');
    expect(body).not.toMatch(/background[^;]*--color-primary/);
    expect(body).toMatch(/border[^;]*var\(--/);
});

it('sets a light label colour on the place-select inside the form dialog', () => {
    expect(rule('.form-dialog .place-select')).toMatch(/color:\s*var\(--text-glow\)/);
});

it('sets a light small colour on the labels inside the reminders controls', () => {
    const body = rule('.reminders-controls label');
    expect(body).toMatch(/color:\s*var\(--text-glow\)/);
    expect(body).toMatch(/font-size:\s*var\(--font-sm\)/);
});

it('paints the reminder Delete button with the danger colour and white text', () => {
    const body = rule('.reminder-delete');
    expect(body).toMatch(/background:\s*var\(--color-danger\)/);
    expect(body).toMatch(/color:\s*var\(--text-white\)/);
    expect(body).toMatch(/border-color:\s*var\(--color-danger\)/);
    expect(body).toMatch(/margin-top:\s*var\(--space-lg\)/);
});

it('styles the reminder group heading with a glow colour, medium font and spacing', () => {
    const body = rule('.reminder-group-heading');
    expect(body).toMatch(/color:\s*var\(--text-glow\)/);
    expect(body).toMatch(/font-size:\s*var\(--font-md\)/);
    expect(body).toMatch(/margin:\s*var\(--space-md\) 0 var\(--space-sm\)/);
});

const waitingCss = fs.readFileSync(path.join(__dirname, 'Waiting.css'), 'utf8');

const mediaRule = (source, query, selector) => {
    const escapedQuery = query.replace(/[().]/g, '\\$&');
    const block = source.match(new RegExp(`@media\\s*${escapedQuery}\\s*\\{((?:[^{}]*\\{[^}]*\\})*)\\s*\\}`));
    if (!block) return '';
    const escaped = selector.replace(/[.]/g, '\\$&');
    const match = block[1].match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : '';
};

it('lays the lanes out as one column, two from 700px and four from 1200px', () => {
    expect(rule('.reminders-lanes')).toMatch(/grid-template-columns:\s*1fr\s*;/);
    expect(rule('.reminders-lanes')).toMatch(/align-items:\s*start/);
    expect(mediaRule(css, '(min-width: 700px)', '.reminders-lanes')).toMatch(/repeat\(2,\s*1fr\)/);
    expect(mediaRule(css, '(min-width: 1200px)', '.reminders-lanes')).toMatch(/repeat\(4,\s*1fr\)/);
});

it('sets the page base text to 17px', () => {
    expect(rule('.reminders-page')).toMatch(/font-size:\s*17px/);
});

it('paints cards white with dark text, 20px bold titles and wrapping text', () => {
    expect(rule('.reminders-page .reminder-card')).toMatch(/background:\s*var\(--bg-card\)/);
    expect(rule('.reminders-page .reminder-card')).toMatch(/color:\s*var\(--text-primary\)/);
    expect(rule('.reminders-page .reminder-card')).toMatch(/overflow-wrap:\s*anywhere/);
    const title = rule('.reminders-page .reminder-card-title');
    expect(title).toMatch(/font-size:\s*20px/);
    expect(title).toMatch(/font-weight:\s*bold/);
});

it('makes card buttons 16px bold and at least 46px tall', () => {
    const body = rule('.reminders-page .reminder-card-button');
    expect(body).toMatch(/font-size:\s*16px/);
    expect(body).toMatch(/font-weight:\s*bold/);
    expect(body).toMatch(/min-height:\s*46px/);
});

it('puts the band cells side by side from 700px, top aligned, a lone cell spanning the row', () => {
    expect(waitingCss.match(/\.reminders-band\s*\{([^}]*)\}/)[1]).not.toMatch(/grid-template-columns:\s*repeat/);
    const band = mediaRule(waitingCss, '(min-width: 700px)', '.reminders-band');
    expect(band).toMatch(/display:\s*grid/);
    expect(band).toMatch(/grid-template-columns:\s*repeat\(2,\s*1fr\)/);
    expect(band).toMatch(/align-items:\s*start/);
    expect(mediaRule(waitingCss, '(min-width: 700px)', '.reminders-band-cell:only-child')).toMatch(/grid-column:\s*1\s*\/\s*-1/);
});
