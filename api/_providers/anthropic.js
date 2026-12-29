import Anthropic from "@anthropic-ai/sdk";

const DEFAULT_MODEL = "claude-haiku-5-5";

export const anthropicProvider = {
  isConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY),

  async generate({ system, messages, schema }, client = new Anthropic({ timeout: 20_000, maxRetries: 1 })) {
    const response = await client.messages.create({
      model: process.env.KOKO_CHAT_MODEL || DEFAULT_MODEL,
      // Room for a little thinking plus one short JSON reply.
      max_tokens: 2000,
      system,
      messages,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
    });

    const usage = {
      model: response.model,
      inputTokens: response.usage?.input_tokens ?? 0,
      outputTokens: response.usage?.output_tokens ?? 0,
    };
    if (response.stop_reason === "refusal") return { status: "refused", ...usage };
    if (response.stop_reason !== "end_turn") {
      throw new Error(`Unusable reply (stop_reason: ${response.stop_reason})`);
    }
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return { status: "ok", data: JSON.parse(text), ...usage };
  },
};
