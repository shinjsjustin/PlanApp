'use strict';

/** Data access for `waiting_card_tags`; the tags themselves live in `reminder_tags`. */

/** True when the link was added, false when it already existed. */
const link = async (conn, cardId, tagId) => {
    const [result] = await conn.execute('INSERT IGNORE INTO waiting_card_tags (card_id, tag_id) VALUES (?, ?)', [
        cardId,
        tagId,
    ]);

    return result.affectedRows > 0;
};

/** True when a link was removed. */
const unlink = async (conn, cardId, tagId) => {
    const [result] = await conn.execute('DELETE FROM waiting_card_tags WHERE card_id = ? AND tag_id = ?', [cardId, tagId]);

    return result.affectedRows > 0;
};

/** Map of card id to its tags sorted by name, from one query. Untagged cards have no entry. */
const tagsForCards = async (conn, cardIds) => {
    const tagsByCard = new Map();
    if (cardIds.length === 0) return tagsByCard;

    const [rows] = await conn.execute(
        `SELECT l.card_id, t.id, t.name
         FROM waiting_card_tags l
         JOIN reminder_tags t ON t.id = l.tag_id
         WHERE l.card_id IN (${cardIds.map(() => '?').join(', ')})
         ORDER BY t.name, t.id`,
        cardIds
    );
    for (const { card_id: cardId, id, name } of rows) {
        tagsByCard.set(cardId, [...(tagsByCard.get(cardId) ?? []), { id, name }]);
    }

    return tagsByCard;
};

module.exports = { link, unlink, tagsForCards };
