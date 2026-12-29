# 和Koko聊天 (Chat with Koko)

A child taps the mic, speaks Mandarin, checks what was heard, and Koko answers aloud in simple Mandarin. Hidden from everyone until it is set up, and then shown only to the accounts you list.

## Turning it on

1. **Table:** run `supabase/migrations/20261229000000_koko_chats.sql` in the Supabase SQL Editor. It adds one new table and changes nothing else.
2. **API key:** create a key in the Claude Console, in its own workspace with a low monthly spend limit. That limit is the hard cap on cost.
3. **Vercel → Settings → Environment Variables:** add the two below, then redeploy.

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | the key (never with a `VITE_` prefix, which would publish it) |
| `KOKO_CHAT_ALLOWED_EMAILS` | the Google address(es) that may use the chat, separated by commas |
| `KOKO_CHAT_TURNS_PER_DAY` | optional, default 60 per account, resets at midnight in Singapore |
| `KOKO_CHAT_MODEL` | optional, default `claude-haiku-5-5` |

It also uses `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which the Stripe functions already need. To turn the chat off, remove `KOKO_CHAT_ALLOWED_EMAILS` and redeploy.

## Trying it on an iPad

1. In Settings → General → Keyboard, turn on **Enable Dictation**, and add the **Chinese (Simplified) – Pinyin** keyboard. The second is for the backup.
2. Open the site in **Safari** first, sign in, pick the child, and tap **和Koko聊天**. Allow the microphone.
3. Try five or six turns, then do the same from the Home Screen icon, which can behave differently.
4. If the mic fails twice in a row, the screen switches to a text box. Tap it and use the mic on the Chinese keyboard.
5. Read the chat back under **Progress → Chats with Koko**.

## Safeguards

- Only listed, signed-in accounts can call it. With no list, nobody can.
- The child is told that Koko is a computer and that parents can read the chats.
- Each turn is saved before the AI is called. A turn that can't be saved isn't answered.
- Koko's instructions keep it to child-friendly topics, stop it asking for personal details, and have it send worries to a parent or teacher. Those chats get a red mark on the Progress page. There is no push alert.
- A reply that is declined, isn't Chinese, is too long or holds a link is replaced by a safe line and marked.
- 20 turns per chat, 60 per day.
- The child's name and account details are not sent to the AI. What the child says is.

These lower the risk and don't remove it, so an adult should be nearby. Before offering this to other families, read Anthropic's guidelines for organizations serving minors and get advice on children's privacy law: it would need parental consent and a privacy notice, which this version does not have.

## Known limits

- **iPad speech recognition is unreliable.** WebKit bug 321436 (open as of December 2026) describes it going silent after speech playback. The screen works around it as far as possible and falls back to the keyboard mic.
- Speech recognition often mishears children, which is why the child checks the words before sending.
- Pronunciation and tones are not marked, because Koko only sees text.
- With the browser's recogniser, the voice may be processed by Apple. Koko's server never receives audio.

## Changing the AI provider

The only provider-specific file is `api/_providers/anthropic.js`. Add a file beside it with the same shape, list it in `api/_providers/index.js`, and set `KOKO_CHAT_PROVIDER`. The prompt, limits, safeguards and screen stay as they are.

Check the new provider's terms for children first. As of December 2026, Google's Gemini API terms do not allow apps directed at under-18s.

## Tests

`node scripts/test-koko-chat.mjs` (part of `npm test`) runs the real handler with an in-memory database and a fake AI.
