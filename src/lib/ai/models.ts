import OpenAI from "openai";

/**
 * Model wiring.
 *
 * - Agent (tool calling + research): OpenAI, OPENAI_MODEL (default gpt-6-luna).
 * - Narrator (final prose): by default the same agent model. Point
 *   NARRATOR_BASE_URL at any OpenAI-compatible server (vLLM, Ollama,
 *   llama.cpp, Together, Fireworks...) hosting your fine-tuned LoRA model and
 *   set NARRATOR_MODEL, and the app switches over with no code changes.
 */

export const DEFAULT_AGENT_MODEL = "gpt-6-luna";

export type ModelHandle = {
  client: OpenAI;
  model: string;
  local: boolean; // true = self-hosted / fine-tuned OpenAI-compatible endpoint
};

export function agentModel(): ModelHandle | null {
  if (!process.env.OPENAI_API_KEY) return null;
  return {
    client: new OpenAI({ apiKey: process.env.OPENAI_API_KEY }),
    model: process.env.OPENAI_MODEL || DEFAULT_AGENT_MODEL,
    local: false,
  };
}

export function narratorModel(): ModelHandle | null {
  const baseURL = process.env.NARRATOR_BASE_URL;
  if (baseURL && process.env.NARRATOR_MODEL) {
    return {
      client: new OpenAI({ baseURL, apiKey: process.env.NARRATOR_API_KEY || "not-needed" }),
      model: process.env.NARRATOR_MODEL,
      local: true,
    };
  }
  return null; // use the agent model's own draft
}

/**
 * Newer OpenAI reasoning-family models (gpt-5+, gpt-6, o-series) want
 * max_completion_tokens, and Chat Completions only allows function calling
 * on them with reasoning_effort "none". Older / self-hosted models take
 * classic max_tokens + temperature.
 */
export function completionParams(h: ModelHandle, maxTokens: number) {
  if (!h.local && /^(gpt-5|gpt-6|o\d)/.test(h.model)) {
    return { max_completion_tokens: maxTokens, reasoning_effort: "none" as const };
  }
  return { max_tokens: maxTokens, temperature: h.local ? 0.4 : 0.6 };
}
