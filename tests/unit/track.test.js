'use strict';

const { ZodError } = require('zod');

const { createSchema, patchSchema, isPastDeadline, toTrayItem, toTrackItem } = require('../../src/lib/track');

const rejects = (schema, value) => expect(() => schema.parse(value)).toThrow(ZodError);

describe('createSchema', () => {
    test('accepts a to-do id and a real date key', () => {
        expect(createSchema.parse({ todoId: 7, deadline: '2026-12-10' })).toEqual({ todoId: 7, deadline: '2026-12-10' });
    });

    test.each([
        ['an extra key', { todoId: 7, deadline: '2026-12-10', title: 'x' }],
        ['a missing deadline', { todoId: 7 }],
        ['a missing to-do id', { deadline: '2026-12-10' }],
        ['a date that does not exist', { todoId: 7, deadline: '2026-02-30' }],
        ['a malformed date', { todoId: 7, deadline: '12/10/2026' }],
        ['a string to-do id', { todoId: '7', deadline: '2026-12-10' }],
        ['a zero to-do id', { todoId: 0, deadline: '2026-12-10' }],
    ])('refuses %s', (_name, body) => rejects(createSchema, body));
});

describe('patchSchema', () => {
    test('accepts a real date key', () => {
        expect(patchSchema.parse({ deadline: '2026-12-31' })).toEqual({ deadline: '2026-12-31' });
    });

    test.each([
        ['an extra key', { deadline: '2026-12-31', todoId: 7 }],
        ['no deadline', {}],
        ['a date that does not exist', { deadline: '2026-13-01' }],
    ])('refuses %s', (_name, body) => rejects(patchSchema, body));
});

describe('isPastDeadline', () => {
    test.each([
        ['2026-12-09', '2026-12-10', true],
        ['2026-12-10', '2026-12-10', false],
        ['2026-12-11', '2026-12-10', false],
        ['2025-12-31', '2026-01-01', true],
    ])('due %s with today %s is %s', (due, today, expected) => {
        expect(isPastDeadline(due, today)).toBe(expected);
    });
});

describe('mappers', () => {
    const base = {
        external_id: 'j-5',
        todo_id: 9,
        text: 'Buy tape',
        project_id: 3,
        project_title: 'Garage',
        project_color: '#aabbcc',
    };

    test('toTrayItem is camelCase and carries no card fields', () => {
        expect(toTrayItem(base)).toEqual({
            todoId: 9,
            text: 'Buy tape',
            projectId: 3,
            projectTitle: 'Garage',
            projectColor: '#aabbcc',
        });
    });

    test('toTrackItem uses the card external id as id', () => {
        expect(toTrackItem({ ...base, tracked_at: '2026-12-10T08:00:00.000Z', due_date: '2026-12-12' })).toEqual({
            id: 'j-5',
            todoId: 9,
            text: 'Buy tape',
            projectId: 3,
            projectTitle: 'Garage',
            projectColor: '#aabbcc',
            trackedAt: '2026-12-10T08:00:00.000Z',
            dueDate: '2026-12-12',
        });
    });
});
