// Groups saved chat turns (newest first, as fetched) into chats for the parent's
// Progress page. Pure, so it can be tested in plain Node.
export function groupChats(rows) {
  const chats = new Map();
  for (const row of rows) {
    if (!chats.has(row.chat_id)) {
      chats.set(row.chat_id, { id: row.chat_id, topic: row.topic, turns: [], tellParent: false });
    }
    const chat = chats.get(row.chat_id);
    chat.turns.unshift(row);
    chat.startedAt = row.created_at;
    if (row.tell_parent) chat.tellParent = true;
  }
  return [...chats.values()];
}
