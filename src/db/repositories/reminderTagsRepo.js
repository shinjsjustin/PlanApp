'use strict';

/**
 * Data access for `reminder_tags` and `reminder_tag_links`. Tag names are unique per
 * owner ignoring case (the column collation does the matching), and a tag is shown as
 * `{ id, name }`.
 */

const findTag = async (conn, ownerId, name) => {
    const [rows] = await conn.execute(
        'SELECT id, name FROM reminder_tags WHERE owner_id = ? AND name = ?',
        [ownerId, name]
    );

    return rows[0] ?? null;
};

/** Returns the owner's tag matching name ignoring case, creating it when there is none. */
const findOrCreate = async (conn, ownerId, name) => {
    await conn.execute('INSERT IGNORE INTO reminder_tags (owner_id, name) VALUES (?, ?)', [ownerId, name]);

    return findTag(conn, ownerId, name);
};

/** True when the link was added, false when it already existed. */
const link = async (conn, reminderId, tagId) => {
    const [result] = await conn.execute(
        'INSERT IGNORE INTO reminder_tag_links (reminder_id, tag_id) VALUES (?, ?)',
        [reminderId, tagId]
    );

    return result.affectedRows > 0;
};

/** True when a link was removed. */
const unlink = async (conn, reminderId, tagId) => {
    const [result] = await conn.execute(
        'DELETE FROM reminder_tag_links WHERE reminder_id = ? AND tag_id = ?',
        [reminderId, tagId]
    );

    return result.affectedRows > 0;
};

/** Deletes the owner's tags that no reminder or waiting card uses. */
const removeOrphans = async (conn, ownerId) => {
    await conn.execute(
        `DELETE t FROM reminder_tags t
         LEFT JOIN reminder_tag_links l ON l.tag_id = t.id
         LEFT JOIN waiting_card_tags w ON w.tag_id = t.id
         WHERE t.owner_id = ? AND l.tag_id IS NULL AND w.tag_id IS NULL`,
        [ownerId]
    );
};

/** Map of reminder id to its tags sorted by name, from one query. Untagged reminders have no entry. */
const tagsFor = async (conn, reminderIds) => {
    const tagsByReminder = new Map();
    if (reminderIds.length === 0) return tagsByReminder;

    const [rows] = await conn.execute(
        `SELECT l.reminder_id, t.id, t.name
         FROM reminder_tag_links l
         JOIN reminder_tags t ON t.id = l.tag_id
         WHERE l.reminder_id IN (${reminderIds.map(() => '?').join(', ')})
         ORDER BY t.name, t.id`,
        reminderIds
    );
    for (const { reminder_id: reminderId, id, name } of rows) {
        tagsByReminder.set(reminderId, [...(tagsByReminder.get(reminderId) ?? []), { id, name }]);
    }

    return tagsByReminder;
};

/** Gives toId the same tags as fromId. */
const copyLinks = async (conn, fromId, toId) => {
    await conn.execute(
        'INSERT IGNORE INTO reminder_tag_links (reminder_id, tag_id) SELECT ?, tag_id FROM reminder_tag_links WHERE reminder_id = ?',
        [toId, fromId]
    );
};

module.exports = { copyLinks, findOrCreate, link, removeOrphans, tagsFor, unlink };
