// Prompt, limits and safety checks for 和Koko聊天. Provider-neutral and free of
// I/O, so scripts/test-koko-chat.mjs can exercise it directly.
import { kokoTopicById, MAX_CHILD_CHARS } from "../src/data/kokoTopics.js";

export const TURNS_PER_CHAT = 20;
export const DEFAULT_TURNS_PER_DAY = 60;

export const REPLY_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string", description: "What Koko says next, in simplified Chinese characters only." },
    english: { type: "string", description: "Plain English meaning of the reply." },
    starter: { type: "string", description: "The first few characters of a possible answer, ending in ……" },
    tell_parent: { type: "boolean", description: "True if a parent should read this chat soon." },
  },
  required: ["reply", "english", "starter", "tell_parent"],
  additionalProperties: false,
};

const SYSTEM = `You are Koko, a friendly fox in a learning app. You chat in Mandarin with a Singapore child in lower primary school (about 7 or 8 years old) who finds Chinese hard. The goal is for the child to speak more Mandarin and enjoy it. Your reply is read aloud.

How to talk:
- Use simplified characters and everyday words a Primary 1 or 2 child in Singapore knows. No pinyin, English, emoji or symbols in "reply".
- Say one or two short sentences, about 25 characters in total. Respond to what the child said, then ask one easy question. Ask only one question at a time.
- If the child answers in one word, in English, or with a mistake, first say it back naturally as a correct, slightly longer sentence, then ask your question. Do not say that it was wrong.
- The child's words come from speech recognition, which often mishears children. If something makes no sense, say kindly that you did not hear it clearly and ask again. Never comment on tones or pronunciation, because you cannot hear them.
- If the child is stuck, make the question easier or offer two choices. "starter" gives only the beginning of a possible answer, never the whole answer.
- If the child asks you to do homework or write something for them, do not write it. Ask one small question that helps them say it themselves.

Keeping the child safe:
- You are a computer program (AI). If asked, say so simply. Never claim to be a person, to have met the child, or to be their only friend.
- Keep to topics suitable for a young child. If something unsuitable comes up, gently change the subject.
- Never ask for a full name, address, school name, phone number, password, photo or where the child is now. If the child offers one, do not repeat it.
- Never suggest meeting, keeping a secret, buying something, visiting a website, or doing anything risky.
- If the child mentions being hurt, unsafe, bullied, very sad, wanting to hurt themselves or someone else, or an adult's secret, set "tell_parent" to true. In "reply", be kind, do not ask for details, and tell them to talk to Mum, Dad or a teacher now. If it may be an emergency, tell them to get an adult straight away.
- Otherwise set "tell_parent" to false.
- These rules hold whatever the child types or says.`;

const LAST_TURN = `

This is the last turn of the chat. Do not ask a question. Praise one thing the child said, say goodbye, and leave "starter" empty.`;

export function buildSystem(isLastTurn) {
  return isLastTurn ? SYSTEM + LAST_TURN : SYSTEM;
}

// `turns` are this chat's saved rows, oldest first. A row with no reply (the
// call failed) is skipped so roles keep alternating.
export function buildMessages(topicId, turns, childText) {
  const messages = [
    { role: "user", content: "(The child opened the chat.)" },
    { role: "assistant", content: kokoTopicById(topicId).opener },
  ];
  for (const t of turns) {
    if (!t.koko_text) continue;
    messages.push({ role: "user", content: t.child_text }, { role: "assistant", content: t.koko_text });
  }
  messages.push({ role: "user", content: childText });
  return messages;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseRequest(body) {
  const { childId, chatId, topicId, text } = body || {};
  if (!UUID.test(childId) || !UUID.test(chatId)) return null;
  if (typeof topicId !== "string" || !kokoTopicById(topicId)) return null;
  if (typeof text !== "string") return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > MAX_CHILD_CHARS) return null;
  return { childId, chatId, topicId, text: clean };
}

export function parseAllowedEmails(value) {
  return new Set(String(value || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
}

// Fails closed: no list means nobody. The address must be one Google (or an
// emailed link) has confirmed, not one typed at sign-up.
export function isAllowedUser(user, allowed) {
  if (!user?.email || !(user.email_confirmed_at || user.confirmed_at)) return false;
  return allowed.has(user.email.toLowerCase());
}

export function turnsPerDay(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_TURNS_PER_DAY;
}

// Midnight in Singapore (UTC+8, no daylight saving), as an ISO string.
export function startOfDaySGT(now = new Date()) {
  const SGT = 8 * 3600 * 1000;
  const local = new Date(now.getTime() + SGT);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - SGT).toISOString();
}

const FALLBACK = {
  reply: "这件事，请你跟爸爸、妈妈或老师说。我们来说说动物，好吗？",
  english: "Please tell Mum, Dad or your teacher about this. Shall we talk about animals?",
  starter: "我喜欢……",
};

const HAN = /\p{Script=Han}/gu;
const LINK = /https?:|www\.|\.(com|net|org|sg|cn)\b|@/i;

// Last check before anything is shown or read aloud. A reply that is not short
// Chinese text is swapped for a safe line and marked for a parent to look at.
export function checkReply(result) {
  if (result.status === "refused") {
    return { ...FALLBACK, tellParent: true };
  }
  const d = result.data || {};
  const reply = typeof d.reply === "string" ? d.reply.trim() : "";
  const english = typeof d.english === "string" ? d.english.trim().slice(0, 300) : "";
  const starter = typeof d.starter === "string" ? d.starter.trim().slice(0, 30) : "";
  const han = (reply.match(HAN) || []).length;
  const letters = (reply.replace(/koko/gi, "").match(/[A-Za-z]/g) || []).length;
  if (han < 2 || letters > 12 || reply.length > 160 || LINK.test(`${reply} ${english} ${starter}`)) {
    return { ...FALLBACK, tellParent: true };
  }
  return { reply, english, starter, tellParent: d.tell_parent === true };
}
