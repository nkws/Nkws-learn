import { supabase, isSupabaseConfigured } from "./supabase";
import { groupChats } from "./kokoChatLog";

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

// Whether this signed-in family may use the chat. False on any problem, so the
// tile stays hidden for everyone else.
export async function fetchKokoChatEnabled() {
  if (!isSupabaseConfigured()) return false;
  try {
    const headers = await authHeader();
    if (!headers) return false;
    const res = await fetch("/api/koko-chat", { headers });
    return res.ok && (await res.json()).enabled === true;
  } catch {
    return false;
  }
}

// One turn. Resolves to { reply, english, starter, tellParent, chatOver } or
// { error }, where error is "daily_limit", "chat_over" or "try_again".
export async function sendToKoko({ childId, chatId, topicId, text }) {
  try {
    const headers = await authHeader();
    if (!headers) return { error: "try_again" };
    const res = await fetch("/api/koko-chat", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ childId, chatId, topicId, text }),
    });
    const body = await res.json();
    if (res.ok) return body;
    return { error: ["daily_limit", "chat_over"].includes(body.error) ? body.error : "try_again" };
  } catch {
    return { error: "try_again" };
  }
}

// Recent chats for the parent's Progress page, newest first.
export async function fetchKokoChats(childId, limit = 200) {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await supabase
    .from("koko_chats")
    .select("id, chat_id, topic, child_text, koko_text, english, tell_parent, created_at")
    .eq("child_id", childId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) { console.error("fetchKokoChats:", error); return []; }
  return groupChats(data);
}
