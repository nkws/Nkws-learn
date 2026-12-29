import { anthropicProvider } from "./anthropic.js";

// The one place that knows which AI company answers Koko's chat. Everything
// else (screen, prompt, safeguards, limits, saved chats) is provider-neutral.
//
// To add another provider: write a file beside anthropic.js that exports the
// same shape, list it here, and set KOKO_CHAT_PROVIDER. Check first that its
// terms allow apps used by children.
//
// A provider is { isConfigured(), generate({ system, messages, schema }) }.
//   messages: [{ role: "user" | "assistant", content: string }]
//   schema:   JSON schema the reply must match
// generate() resolves to one of
//   { status: "ok", data, model, inputTokens, outputTokens }
//   { status: "refused", model, inputTokens, outputTokens }
// and throws on any other failure.
const PROVIDERS = { anthropic: anthropicProvider };

export function getProvider(name = process.env.KOKO_CHAT_PROVIDER || "anthropic") {
  return Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : null;
}
