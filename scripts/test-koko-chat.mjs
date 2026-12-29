// Tests for 和Koko聊天: who may use it, limits, saved chats, reply checks and
// the Claude provider. Runs the real handler against an in-memory database and
// a fake AI, so it needs no keys and makes no network calls.
// Run: node scripts/test-koko-chat.mjs
import { createHandler } from "../api/koko-chat.js";
import { getProvider } from "../api/_providers/index.js";
import { anthropicProvider } from "../api/_providers/anthropic.js";
import { parseAllowedEmails, startOfDaySGT, turnsPerDay, buildMessages, REPLY_SCHEMA, TURNS_PER_CHAT } from "../api/_kokoChat.js";
import { groupChats } from "../src/utils/kokoChatLog.js";

let passed = 0, failed = 0;
const check = (name, ok) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name}`); } };

console.error = () => {}; // expected failures below would be noisy

const CHILD = "11111111-1111-4111-8111-111111111111";
const OTHER_CHILD = "22222222-2222-4222-8222-222222222222";
const CHAT = "33333333-3333-4333-8333-333333333333";
const USERS = {
  parent: { id: "u1", email: "Parent@Example.com", email_confirmed_at: "2026-01-01" },
  stranger: { id: "u2", email: "stranger@example.com", email_confirmed_at: "2026-01-01" },
  unconfirmed: { id: "u3", email: "parent@example.com" },
};
const NOW = new Date("2026-12-29T04:00:00Z");

function fakeDb({ failOn } = {}) {
  const tables = { children: [{ id: CHILD, user_id: "u1" }, { id: OTHER_CHILD, user_id: "u2" }], koko_chats: [] };
  let n = 0;
  return {
    tables,
    auth: { getUser: async (t) => (USERS[t] ? { data: { user: USERS[t] }, error: null } : { data: {}, error: { message: "bad token" } }) },
    from(table) {
      const filters = [];
      let op = "select", payload, opts = {}, single = false;
      const q = {
        select: (_c, o) => { if (op === "select") opts = o || {}; return q; },
        insert: (row) => { op = "insert"; payload = row; return q; },
        update: (row) => { op = "update"; payload = row; return q; },
        eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
        gte: (k, v) => { filters.push((r) => r[k] >= v); return q; },
        order: () => q,
        single: () => { single = true; return q; },
        maybeSingle: () => { single = true; return q; },
        then(resolve) {
          if (failOn === `${table}.${op}`) return resolve({ data: null, count: null, error: { message: "db down" } });
          if (op === "insert") {
            const row = { id: `row${++n}`, created_at: NOW.toISOString(), koko_text: null, ...payload };
            tables[table].push(row);
            return resolve({ data: { id: row.id }, error: null });
          }
          const rows = tables[table].filter((r) => filters.every((f) => f(r)));
          if (op === "update") { rows.forEach((r) => Object.assign(r, payload)); return resolve({ error: null }); }
          if (opts.head) return resolve({ count: rows.length, error: null });
          return resolve({ data: single ? rows[0] ?? null : rows, error: null });
        },
      };
      return q;
    },
  };
}

const good = { reply: "你喜欢熊猫！熊猫喜欢吃什么？", english: "You like pandas! What do pandas eat?", starter: "熊猫喜欢……", tell_parent: false };
function setup({ data = good, result, throws, dailyTurns = 60, allowed = "parent@example.com", failOn, configured = true } = {}) {
  const db = fakeDb({ failOn });
  const calls = [];
  const provider = {
    isConfigured: () => configured,
    generate: async (req) => {
      calls.push(req);
      if (throws) throw new Error("provider down");
      return result || { status: "ok", data, model: "fake", inputTokens: 10, outputTokens: 5 };
    },
  };
  const handler = createHandler({ db, provider, allowedEmails: parseAllowedEmails(allowed), dailyTurns, now: () => NOW });
  const call = async (method, who, body) => {
    const out = { headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; return out; } };
    await handler({ method, headers: who ? { authorization: `Bearer ${who}` } : {}, body }, res);
    return out;
  };
  return { db, calls, call };
}
const turn = (extra = {}) => ({ childId: CHILD, chatId: CHAT, topicId: "animals", text: "我喜欢熊猫", ...extra });

console.log("Who may use it");
{
  const { call, calls, db } = setup();
  check("parent sees it enabled", (await call("GET", "parent")).body.enabled === true);
  check("stranger does not", (await call("GET", "stranger")).body.enabled === false);
  check("signed-out visitor does not", (await call("GET")).body.enabled === false);
  check("signed-out POST is refused", (await call("POST", null, turn())).status === 401);
  check("bad token is refused", (await call("POST", "nonsense", turn())).status === 401);
  check("stranger POST is refused", (await call("POST", "stranger", turn({ childId: OTHER_CHILD }))).status === 403);
  check("unconfirmed copy of the parent's email is refused", (await call("POST", "unconfirmed", turn())).status === 403);
  check("another family's child is refused", (await call("POST", "parent", turn({ childId: OTHER_CHILD }))).status === 403);
  check("other methods are refused", (await call("DELETE", "parent")).status === 405);
  check("none of these reached the AI or were saved", calls.length === 0 && db.tables.koko_chats.length === 0);
}
for (const [name, opts] of [["no allowed emails", { allowed: "" }], ["no API key", { configured: false }]]) {
  const { call } = setup(opts);
  check(`${name}: hidden and closed`, (await call("GET", "parent")).body.enabled === false && (await call("POST", "parent", turn())).status === 503);
}

console.log("A normal turn");
{
  const { call, calls, db } = setup();
  const r = await call("POST", "parent", turn());
  check("reply comes back", r.status === 200 && r.body.reply === good.reply && r.body.starter === good.starter && r.body.chatOver === false);
  const row = db.tables.koko_chats[0];
  check("both sides are saved for the parent", row.child_text === "我喜欢熊猫" && row.koko_text === good.reply && row.user_id === "u1");
  await call("POST", "parent", turn({ text: "吃竹子" }));
  const m = calls[1].messages;
  check("second turn carries the first", m.length === 5 && m[2].content === "我喜欢熊猫" && m[3].content === good.reply && m[4].content === "吃竹子");
  check("roles alternate, starting and ending with user", m.every((x, i) => x.role === (i % 2 ? "assistant" : "user")));
  await call("POST", "parent", turn({ chatId: CHAT.replace("3333", "4444") }));
  check("a new chat starts clean", calls[2].messages.length === 3);
  check("no account details reach the AI", !/example\.com|u1|1111/.test(JSON.stringify(calls)));
}

console.log("Bad input");
{
  const { call, calls } = setup();
  for (const [name, body] of [
    ["empty text", turn({ text: "   " })], ["very long text", turn({ text: "我".repeat(201) })],
    ["unknown topic", turn({ topicId: "constructor" })], ["bad chat id", turn({ chatId: "x' or 1=1" })],
    ["text that isn't text", turn({ text: { a: 1 } })], ["no body", undefined],
  ]) check(`${name} is refused`, (await call("POST", "parent", body)).status === 400);
  check("none reached the AI", calls.length === 0);
}

console.log("Limits");
{
  const { call, calls } = setup({ dailyTurns: 2 });
  await call("POST", "parent", turn());
  const second = await call("POST", "parent", turn());
  check("last turn of the day says goodbye", second.body.chatOver === true && /last turn/.test(calls[1].system));
  const third = await call("POST", "parent", turn());
  check("then the day is over", third.status === 429 && third.body.error === "daily_limit" && calls.length === 2);
}
{
  const { call, calls } = setup({ dailyTurns: 1000 });
  let last;
  for (let i = 0; i < TURNS_PER_CHAT; i++) last = await call("POST", "parent", turn());
  check(`turn ${TURNS_PER_CHAT} ends the chat`, last.body.chatOver === true);
  check("and no more are accepted", (await call("POST", "parent", turn())).status === 409 && calls.length === TURNS_PER_CHAT);
}
{
  const { call, calls } = setup({ dailyTurns: 1, throws: true });
  check("AI failure asks for another try", (await call("POST", "parent", turn())).body.error === "try_again");
  check("failed calls still count", (await call("POST", "parent", turn())).status === 429 && calls.length === 1);
}
for (const failOn of ["children.select", "koko_chats.select", "koko_chats.insert"]) {
  const { call, calls } = setup({ failOn });
  check(`${failOn} failing stops before the AI`, (await call("POST", "parent", turn())).status === 502 && calls.length === 0);
}
{
  const { call } = setup({ failOn: "koko_chats.update" });
  const r = await call("POST", "parent", turn());
  check("a reply that can't be saved isn't shown", r.status === 502 && !r.body.reply);
}
check("Singapore day starts at 16:00 UTC", startOfDaySGT(new Date("2026-12-29T15:59:00Z")) === "2026-12-28T16:00:00.000Z" && startOfDaySGT(new Date("2026-12-29T16:00:00Z")) === "2026-12-29T16:00:00.000Z");
check("a bad limit setting falls back to 60", [undefined, "", "abc", "-1", "0", "2.5"].every((v) => turnsPerDay(v) === 60) && turnsPerDay("10") === 10);

console.log("Reply checks");
for (const [name, opts] of [
  ["declined by the AI", { result: { status: "refused", model: "fake", inputTokens: 1, outputTokens: 0 } }],
  ["English reply", { data: { ...good, reply: "Hello there, how are you today?" } }],
  ["web link", { data: { ...good, reply: "你好，去www.example看看" } }],
  ["link in the English", { data: { ...good, english: "See https://example.com" } }],
  ["overlong reply", { data: { ...good, reply: "好".repeat(161) } }],
  ["empty data", { data: {} }],
]) {
  const { call, db } = setup(opts);
  const r = await call("POST", "parent", turn());
  check(`${name}: safe line, marked for the parent`, r.status === 200 && /爸爸、妈妈/.test(r.body.reply) && db.tables.koko_chats[0].tell_parent === true);
}
{
  const { call, db } = setup({ data: { ...good, reply: "谢谢你告诉我。请现在跟妈妈说。", tell_parent: true } });
  const r = await call("POST", "parent", turn());
  check("a worrying chat is marked and keeps Koko's words", r.body.reply.includes("妈妈") && db.tables.koko_chats[0].tell_parent === true);
}
check("a turn with no reply is left out of history", buildMessages("food", [{ child_text: "a", koko_text: null }], "b").length === 3);

console.log("Providers");
{
  const sent = [];
  const client = (response) => ({ messages: { create: async (req) => { sent.push(req); return response; } } });
  const ok = { model: "m", stop_reason: "end_turn", usage: { input_tokens: 7, output_tokens: 3 }, content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(good) }] };
  const args = { system: "s", messages: [{ role: "user", content: "你好" }], schema: REPLY_SCHEMA };
  const r = await anthropicProvider.generate(args, client(ok));
  check("reads the reply after a thinking block", r.status === "ok" && r.data.reply === good.reply && r.inputTokens === 7);
  check("sends the schema", sent[0].output_config.format.schema === REPLY_SCHEMA);
  check("reports a refusal", (await anthropicProvider.generate(args, client({ ...ok, stop_reason: "refusal", content: [] }))).status === "refused");
  let threw = false;
  try { await anthropicProvider.generate(args, client({ ...ok, stop_reason: "max_tokens" })); } catch { threw = true; }
  check("a cut-off reply is an error", threw);
  check("unknown provider gives none", getProvider("nope") === null && getProvider("toString") === null);
  check("default provider is Claude", getProvider() === anthropicProvider);
}

console.log("Parent's view");
{
  const rows = [ // newest first, as fetched
    { id: "3", chat_id: "b", topic: "food", created_at: "3", tell_parent: false },
    { id: "2", chat_id: "a", topic: "day", created_at: "2", tell_parent: true },
    { id: "1", chat_id: "a", topic: "day", created_at: "1", tell_parent: false },
  ];
  const g = groupChats(rows);
  check("groups turns into chats, oldest turn first", g.length === 2 && g[1].turns.map((t) => t.id).join() === "1,2");
  check("a marked turn marks its chat", g[1].tellParent === true && g[0].tellParent === false);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
