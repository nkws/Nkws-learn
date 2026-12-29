import { useEffect, useState } from "react";
import { fetchKokoChats } from "../utils/kokoChat";
import { kokoTopicById } from "../data/kokoTopics";

// Parent's view of the child's chats with Koko, on the Progress page. Chats
// that may need a parent are marked and listed first.
export default function KokoChatHistory({ childId }) {
  const [chats, setChats] = useState([]);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchKokoChats(childId).then((c) => { if (!cancelled) setChats(c); });
    return () => { cancelled = true; };
  }, [childId]);

  if (!chats.length) return null;
  const ordered = [...chats].sort((a, b) => Number(b.tellParent) - Number(a.tellParent));

  return (
    <div className="dash-section">
      <h2 className="dash-section-title">Chats with Koko</h2>
      <p className="dash-section-desc">
        Everything said in the Chinese chats. A red mark means you may want to read it and talk to your child.
      </p>
      <div className="dash-recent-list">
        {ordered.map((c) => (
          <div key={c.id}>
            <button className="kc-log-item" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
              <span className="dash-recent-title">{c.tellParent && "🔴 "}{kokoTopicById(c.topic)?.en || c.topic}</span>
              <span className="dash-recent-date">{new Date(c.startedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              <span className="dash-recent-expand">{open === c.id ? "▾" : "▸"}</span>
            </button>
            {open === c.id && (
              <div className="kc-log">
                {c.turns.map((t) => (
                  <div key={t.id} className="kc-log-turn">
                    <p>{t.tell_parent && "🔴 "}<strong>Child:</strong> {t.child_text}</p>
                    <p><strong>Koko:</strong> {t.koko_text || "(no reply)"}</p>
                    {t.english && <p className="kc-english">{t.english}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
