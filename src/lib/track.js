'use strict';

const { z } = require('zod');
const { isDateKey } = require('./localDate');

/**
 * Track: validation of incoming bodies, the deadline test and the wire shape of
 * the tray (to-dos that can be tracked) and of tracked mirror cards.
 */

const deadline = z
    .string({ error: 'deadline is required' })
    .refine(isDateKey, 'deadline must be a real YYYY-MM-DD date');

const createSchema = z.strictObject({
    todoId: z.number({ error: 'todoId is required' }).int().positive(),
    deadline,
});

const patchSchema = z.strictObject({ deadline });

// Date keys sort as text, so a plain comparison is a calendar comparison.
const isPastDeadline = (dueDate, today) => dueDate < today;

const toTrayItem = (row) => ({
    todoId: row.todo_id,
    text: row.text,
    projectId: row.project_id,
    projectTitle: row.project_title,
    projectColor: row.project_color,
});

const toTrackItem = (row) => ({
    id: row.external_id,
    ...toTrayItem(row),
    trackedAt: row.tracked_at,
    dueDate: row.due_date,
});

module.exports = { createSchema, patchSchema, isPastDeadline, toTrayItem, toTrackItem };
