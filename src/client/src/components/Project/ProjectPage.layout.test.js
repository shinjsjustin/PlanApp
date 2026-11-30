import { projectPageClass } from './ProjectPage';

// The phone To-do's view fills one screen and scrolls inside itself; the
// Overview and Notes tabs are long pages that must scroll with the document.
describe('projectPageClass', () => {
    it('keeps the plain page on desktop for every tab', () => {
        ['overview', 'todos', 'notes'].forEach((tab) => {
            expect(projectPageClass(false, tab)).toBe('project-page');
        });
    });

    it('pins the phone To-do\'s view to one screen', () => {
        expect(projectPageClass(true, 'todos')).toBe('project-page project-page--phone');
    });

    it('lets the phone Overview and Notes tabs scroll with the page', () => {
        expect(projectPageClass(true, 'overview')).toBe(
            'project-page project-page--phone project-page--phone-scroll'
        );
        expect(projectPageClass(true, 'notes')).toBe(
            'project-page project-page--phone project-page--phone-scroll'
        );
    });
});
