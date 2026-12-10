'use strict';

const {
    toCalendarDay,
    toCalendarNote,
    toLayer,
    toProject,
    toSequence,
    toThought,
    toTodo,
} = require('../../src/lib/serializers');

/**
 * The serializers are the API boundary: snake_case rows in, camelCase payloads
 * out, with server-only columns left behind.
 */
describe('serializers', () => {
    describe('toLayer', () => {
        test('maps a layer row to its camelCase payload', () => {
            // Arrange
            const row = {
                id: 7,
                project_id: 3,
                title: 'Learning',
                position: 0,
                created_at: 'then',
                updated_at: 'later',
            };

            // Act
            const layer = toLayer(row);

            // Assert
            expect(layer).toEqual({
                id: 7,
                projectId: 3,
                title: 'Learning',
                position: 0,
                createdAt: 'then',
                updatedAt: 'later',
            });
        });
    });

    describe('toSequence', () => {
        test('maps a sequence row and turns is_blocked into a boolean', () => {
            // Arrange
            const row = {
                id: 11,
                project_id: 3,
                layer_id: 7,
                title: 'Learn aerodynamics',
                description: null,
                is_blocked: 1,
                is_collapsed: 0,
                owner: 'bourne',
                position: 2,
                created_at: 'then',
                updated_at: 'later',
            };

            // Act
            const sequence = toSequence(row);

            // Assert
            expect(sequence).toEqual({
                id: 11,
                projectId: 3,
                layerId: 7,
                title: 'Learn aerodynamics',
                description: null,
                isBlocked: true,
                isCollapsed: false,
                isFrontier: false,
                owner: 'bourne',
                placeId: null,
                position: 2,
                createdAt: 'then',
                updatedAt: 'later',
            });
        });

        test('reports an unblocked sequence as false, not 0', () => {
            expect(toSequence({ is_blocked: 0 }).isBlocked).toBe(false);
        });


        test('turns is_collapsed into a boolean too', () => {
            expect(toSequence({ is_collapsed: 1 }).isCollapsed).toBe(true);
            expect(toSequence({ is_collapsed: 0 }).isCollapsed).toBe(false);
        });
    });

    describe('frontier fields', () => {
        test('toSequence reports is_frontier as a boolean', () => {
            expect(toSequence({ is_frontier: 1 }).isFrontier).toBe(true);
            expect(toSequence({ is_frontier: null }).isFrontier).toBe(false);
        });

        test('toTodo carries frontier_position as a number or null', () => {
            expect(toTodo({ frontier_position: 3 }).frontierPosition).toBe(3);
            expect(toTodo({ frontier_position: 0 }).frontierPosition).toBe(0);
            expect(toTodo({ frontier_position: null }).frontierPosition).toBeNull();
            expect(toTodo({}).frontierPosition).toBeNull();
        });
    });

    describe('toTodo', () => {
        test('maps a to-do row inside a sequence', () => {
            // Arrange
            const row = {
                id: 21,
                project_id: 3,
                sequence_id: 11,
                text: 'Read about lift',
                status: 'incomplete',
                completed_at: null,
                position: 0,
                created_at: 'then',
                updated_at: 'later',
            };

            // Act & Assert
            expect(toTodo(row)).toEqual({
                id: 21,
                projectId: 3,
                sequenceId: 11,
                text: 'Read about lift',
                note: null,
                status: 'incomplete',
                completedAt: null,
                frontierPosition: null,
                placeId: null,
                position: 0,
                createdAt: 'then',
                updatedAt: 'later',
            });
        });

        test('keeps an unorganized to-do\'s sequenceId null', () => {
            expect(toTodo({ sequence_id: null }).sequenceId).toBeNull();
        });

        // The DONE group on a sequence card dates its rows from this, so it has
        // to survive the boundary as a value rather than as a missing key.
        test('carries the completion stamp through', () => {
            expect(toTodo({ status: 'complete', completed_at: 'friday' }).completedAt).toBe(
                'friday'
            );
        });

        test('reports a to-do that was never completed as null, not undefined', () => {
            expect(toTodo({ status: 'incomplete' }).completedAt).toBeNull();
        });

    });

    describe('toProject', () => {
        test('passes the color through and defaults it to null', () => {
            expect(toProject({ id: 3, title: 'A', color: '#aabbcc' }).color).toBe('#aabbcc');
            expect(toProject({ id: 3, title: 'A' }).color).toBeNull();
        });

        test('never leaks the owner id', () => {
            expect(toProject({ id: 3, owner_id: 99, title: 'Build a drone' })).not.toHaveProperty(
                'ownerId'
            );
        });
    });

    describe('toCalendarDay', () => {
        test('maps a row and keeps owner_id server-side', () => {
            // Arrange
            const row = {
                id: 4,
                owner_id: 12,
                position: 2,
                date: '2026-10-15',
                created_at: new Date('2026-09-09T08:00:00Z'),
                updated_at: new Date('2026-09-09T08:00:00Z'),
            };

            // Act
            const day = toCalendarDay(row);

            // Assert
            expect(day).toEqual({
                id: 4,
                position: 2,
                date: '2026-10-15',
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            });
            expect(day).not.toHaveProperty('ownerId');
            expect(day).not.toHaveProperty('owner_id');
        });

        test('maps an unset date to null', () => {
            // Arrange
            const row = { id: 4, owner_id: 12, position: 2, date: null };

            // Act
            const day = toCalendarDay(row);

            // Assert
            expect(day.date).toBeNull();
        });
    });

    describe('toCalendarNote', () => {
        test('maps the row to the wire shape and drops timestamps', () => {
            // Arrange
            const row = {
                id: 7,
                day_id: 3,
                text: 'kids at home',
                start_minutes: 540,
                duration_minutes: 180,
                created_at: new Date('2026-09-16T08:00:00Z'),
                updated_at: new Date('2026-09-16T08:00:00Z'),
            };

            // Act
            const note = toCalendarNote(row);

            // Assert
            expect(note).toEqual({
                id: 7,
                dayId: 3,
                text: 'kids at home',
                startMinutes: 540,
                durationMinutes: 180,
            });
        });
    });

    describe('toThought', () => {
        test('maps the row to id, text and createdAt and drops the owner', () => {
            // Arrange
            const createdAt = new Date('2026-10-15T08:00:00Z');
            const row = { id: 4, owner_id: 9, text: 'call the vet', created_at: createdAt };

            // Act
            const thought = toThought(row);

            // Assert
            expect(thought).toEqual({ id: 4, text: 'call the vet', createdAt });
        });
    });
});
