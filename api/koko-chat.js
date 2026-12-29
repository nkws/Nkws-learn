import { createClient } from "@supabase/supabase-js";
import { getProvider } from "./_providers/index.js";
import {
  TURNS_PER_CHAT, REPLY_SCHEMA, buildSystem, buildMessages, parseRequest,
  parseAllowedEmails, isAllowedUser, turnsPerDay, startOfDaySGT, checkReply,
} from "./_kokoChat.js";

export const config = { maxDuration: 60 };

// 和Koko聊天: one turn of Mandarin conversation.
//   GET  -> { enabled }  whether this signed-in account may use the chat
//   POST -> { reply, english, starter, tellParent, chatOver }
// The site is public, so every call needs a Supabase session whose email is in
// KOKO_CHAT_ALLOWED_EMAILS. No CORS headers: only the app itself calls this.
export function createHandler({ db, provider, allowedEmails, dailyTurns, now = () => new Date() }) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "method_not_allowed" });
    }
    const ready = Boolean(db && provider?.isConfigured() && allowedEmails.size);

    const token = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
    let user = null;
    if (ready && token) {
      const { data, error } = await db.auth.getUser(token);
      if (!error) user = data?.user ?? null;
    }
    const allowed = isAllowedUser(user, allowedEmails);

    if (req.method === "GET") return res.status(200).json({ enabled: allowed });
    if (!ready) return res.status(503).json({ error: "not_set_up" });
    if (!user) return res.status(401).json({ error: "sign_in" });
    if (!allowed) return res.status(403).json({ error: "not_allowed" });

    const input = parseRequest(req.body);
    if (!input) return res.status(400).json({ error: "bad_request" });

    // Error logs carry the reason only, never what the child said.
    const fail = (where, error) => {
      console.error(`koko-chat ${where}:`, error?.message || error);
      return res.status(502).json({ error: "try_again" });
    };

    const child = await db.from("children").select("id")
      .eq("id", input.childId).eq("user_id", user.id).maybeSingle();
    if (child.error) return fail("child", child.error);
    if (!child.data) return res.status(403).json({ error: "not_allowed" });

    const today = await db.from("koko_chats").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).gte("created_at", startOfDaySGT(now()));
    if (today.error || today.count == null) return fail("count", today.error || "no count");
    if (today.count >= dailyTurns) return res.status(429).json({ error: "daily_limit" });

    const history = await db.from("koko_chats").select("child_text, koko_text")
      .eq("user_id", user.id).eq("child_id", input.childId).eq("chat_id", input.chatId)
      .order("created_at");
    if (history.error) return fail("history", history.error);
    if (history.data.length >= TURNS_PER_CHAT) return res.status(409).json({ error: "chat_over" });
    const chatOver = history.data.length + 1 >= TURNS_PER_CHAT || today.count + 1 >= dailyTurns;

    // Save first, so no turn can happen that a parent can't read afterwards
    // and failed calls still count towards the daily limit.
    const saved = await db.from("koko_chats").insert({
      user_id: user.id, child_id: input.childId, chat_id: input.chatId,
      topic: input.topicId, child_text: input.text,
    }).select("id").single();
    if (saved.error) return fail("save", saved.error);

    let result;
    try {
      result = await provider.generate({
        system: buildSystem(chatOver),
        messages: buildMessages(input.topicId, history.data, input.text),
        schema: REPLY_SCHEMA,
      });
    } catch (err) {
      return fail("reply", err);
    }

    const out = checkReply(result);
    const updated = await db.from("koko_chats").update({
      koko_text: out.reply, english: out.english, tell_parent: out.tellParent,
      model: result.model, input_tokens: result.inputTokens, output_tokens: result.outputTokens,
    }).eq("id", saved.data.id);
    if (updated.error) return fail("save reply", updated.error);

    return res.status(200).json({ ...out, chatOver });
  };
}

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default createHandler({
  db: url && key ? createClient(url, key, { auth: { persistSession: false } }) : null,
  provider: getProvider(),
  allowedEmails: parseAllowedEmails(process.env.KOKO_CHAT_ALLOWED_EMAILS),
  dailyTurns: turnsPerDay(process.env.KOKO_CHAT_TURNS_PER_DAY),
});
