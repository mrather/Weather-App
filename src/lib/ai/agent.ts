import fs from "node:fs";
import path from "node:path";
import type OpenAI from "openai";
import type { DailyWeather, TrendRequestLocation, TrendResponse, WeatherAlert } from "../types";
import { agentSystemPrompt, narratorSystemPrompt } from "./rules";
import { getSkill, type SkillId } from "./skills";
import { computeTrendStats, type TrendStats } from "./trend-stats";
import { runTool, toolSchemas, type ClimateNormal, type ToolContext } from "./tools";
import { searchKnowledge } from "./rag";
import { buildFactsPacket, type FactsPacketInput } from "./facts";
import { collectNumbers, verifyNarrative } from "./verifier";
import { agentModel, completionParams, narratorModel, type ModelHandle } from "./models";

/**
 * The Skyline Trends agent pipeline:
 *
 *   1. Stats      deterministic trend math (no model)
 *   2. Retrieve   RAG: pull style + interpretation notes for this skill
 *   3. Research   agent model calls tools (climate normals, alerts, knowledge)
 *   4. Write      agent drafts, OR a fine-tuned narrator writes from the facts packet
 *   5. Verify     every number checked against data; one corrective retry
 *   6. Fallback   deterministic narrative if the model still can't comply
 */

export type RunAgentInput = {
  locationLabel: string;
  days: DailyWeather[];
  location?: TrendRequestLocation;
  source?: string;
  skill?: SkillId | string;
  question?: string;
};

type Collected = {
  normals: ClimateNormal[] | null;
  alerts: WeatherAlert[] | null;
  knowledge: { source: string; text: string }[];
  toolsUsed: string[];
  rawToolResults: unknown[];
};

const MAX_TOOL_ROUNDS = 4;

export async function runTrendAgent(input: RunAgentInput): Promise<TrendResponse> {
  return (await runTrendAgentDetailed(input)).response;
}

/** Same as runTrendAgent, but also returns the facts packet (used by training/eval scripts). */
export async function runTrendAgentDetailed(
  input: RunAgentInput
): Promise<{ response: TrendResponse; facts: string; check?: ReturnType<typeof verifyNarrative> }> {
  const skill = getSkill(input.skill);
  const stats = computeTrendStats(input.days);
  const agent = agentModel();

  if (!agent) {
    const facts = buildFactsPacket({ locationLabel: input.locationLabel, source: input.source, days: input.days, stats });
    return {
      response: { narrative: fallbackNarrative(input.locationLabel, stats, true), degraded: true, verified: true, skill: skill.id },
      facts,
    };
  }

  const ctx: ToolContext = { days: input.days, location: input.location };
  const collected: Collected = { normals: null, alerts: null, knowledge: [], toolsUsed: [], rawToolResults: [] };

  // 2. Retrieve: always pre-load a couple of relevant notes (cheap, makes style consistent).
  const pre = await searchKnowledge(`${skill.knowledgeQuery} ${stats.highDirection}`, 2);
  collected.knowledge.push(...pre.map((c) => ({ source: c.source, text: c.text })));

  const basePacket: FactsPacketInput = {
    locationLabel: input.locationLabel,
    source: input.source,
    days: input.days,
    stats,
    knowledge: collected.knowledge,
    question: input.question,
  };

  // 3. Research + draft with tool calling.
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: agentSystemPrompt(skill.instructions(input.question)) },
    { role: "user", content: buildFactsPacket(basePacket) },
  ];
  const tools = toolSchemas(skill.tools);

  let draft = "";
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const allowTools = round < MAX_TOOL_ROUNDS && tools.length > 0;
    const completion = await agent.client.chat.completions.create({
      model: agent.model,
      messages,
      ...(allowTools ? { tools, tool_choice: "auto" as const } : {}),
      ...completionParams(agent, skill.maxTokens),
    });
    const msg = completion.choices[0]?.message;
    if (!msg) break;

    if (msg.tool_calls?.length && allowTools) {
      messages.push(msg);
      for (const call of msg.tool_calls) {
        if (call.type !== "function") continue;
        const result = await runTool(call.function.name, call.function.arguments, ctx);
        recordToolResult(collected, call.function.name, result);
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
      continue;
    }
    draft = msg.content?.trim() ?? "";
    break;
  }

  // 4. Write: hand off to the fine-tuned narrator if one is configured.
  const fullPacket = buildFactsPacket({
    ...basePacket,
    normals: collected.normals,
    alerts: collected.alerts,
    knowledge: collected.knowledge,
  });
  const narrator = narratorModel();
  let writer: ModelHandle = agent;
  let writerMessages = messages;
  let narrative = draft;

  if (narrator) {
    writer = narrator;
    writerMessages = [
      { role: "system", content: narratorSystemPrompt(skill.instructions(input.question)) },
      { role: "user", content: fullPacket },
    ];
    narrative = await complete(narrator, writerMessages, skill.maxTokens).catch(() => draft);
  }

  // 5. Verify, with one corrective retry.
  const allowed = collectNumbers(fullPacket, collected.rawToolResults);
  let check = verifyNarrative(narrative, allowed, { maxSentences: skill.maxSentences });
  if (!check.ok && narrative) {
    const feedback = [
      check.unsupported.length ? `These values are not in the data: ${check.unsupported.join(", ")}.` : "",
      ...check.problems,
      "Rewrite the answer using only numbers from the data, following the rules.",
    ].join(" ");
    // Retry without tools, but with the full facts packet (incl. tool results) inline.
    const retryMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      writerMessages[0],
      { role: "user", content: fullPacket },
      { role: "assistant" as const, content: narrative },
      { role: "user" as const, content: feedback },
    ];
    narrative = await complete(writer, retryMessages, skill.maxTokens).catch(() => narrative);
    check = verifyNarrative(narrative, allowed, { maxSentences: skill.maxSentences });
  }

  // 6. Fallback.
  if (!check.ok || !narrative) {
    console.warn("[skyline-agent] verification failed, using fallback", check);
    return {
      response: {
        narrative: fallbackNarrative(input.locationLabel, stats, false),
        degraded: true,
        verified: true,
        skill: skill.id,
        toolsUsed: collected.toolsUsed,
        alerts: collected.alerts ?? undefined,
      },
      facts: fullPacket,
      check,
    };
  }

  const response: TrendResponse = {
    narrative,
    degraded: false,
    verified: true,
    skill: skill.id,
    toolsUsed: collected.toolsUsed,
    alerts: collected.alerts ?? undefined,
    model: writer.model,
  };

  logForTraining({ skill: skill.id, question: input.question, facts: fullPacket, narrative, model: writer.model });
  return { response, facts: fullPacket, check };
}

async function complete(
  h: ModelHandle,
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  maxTokens: number
): Promise<string> {
  const res = await h.client.chat.completions.create({ model: h.model, messages, ...completionParams(h, maxTokens) });
  return res.choices[0]?.message?.content?.trim() ?? "";
}

function recordToolResult(c: Collected, name: string, result: unknown) {
  c.toolsUsed.push(name);
  c.rawToolResults.push(result);
  const r = result as Record<string, unknown>;
  if (name === "get_climate_normals" && Array.isArray(r?.normals)) c.normals = r.normals as ClimateNormal[];
  if (name === "get_active_alerts" && Array.isArray(r?.alerts)) c.alerts = r.alerts as WeatherAlert[];
  if (name === "search_knowledge" && Array.isArray(r?.results)) {
    for (const k of r.results as { source: string; text: string }[]) {
      if (!c.knowledge.some((x) => x.source === k.source)) c.knowledge.push(k);
    }
  }
}

/**
 * When LOG_NARRATIVES=true, every verified narrative is appended to
 * data/finetune/collected.jsonl. Review those with `npm run ft:review`
 * and they become fine-tuning examples. Dev-only: serverless filesystems
 * are read-only.
 */
export type TrainingRecord = {
  skill: string;
  question?: string;
  facts: string;
  narrative: string;
  model: string;
  status?: "pending" | "approved" | "rejected";
  createdAt?: string;
};

export const COLLECTED_PATH = path.join(process.cwd(), "data", "finetune", "collected.jsonl");

export function appendTrainingRecord(rec: TrainingRecord) {
  fs.mkdirSync(path.dirname(COLLECTED_PATH), { recursive: true });
  fs.appendFileSync(
    COLLECTED_PATH,
    JSON.stringify({ status: "pending", createdAt: new Date().toISOString(), ...rec }) + "\n"
  );
}

function logForTraining(rec: TrainingRecord) {
  if (process.env.LOG_NARRATIVES !== "true") return;
  try {
    appendTrainingRecord(rec);
  } catch (err) {
    console.warn("[skyline-agent] could not log narrative", err);
  }
}

export function fallbackNarrative(locationLabel: string, s: TrendStats, noKey: boolean): string {
  const prefix = noKey
    ? "AI summaries are off until you add an OPENAI_API_KEY (see README). Quick read from the numbers: "
    : "";
  if (s.firstForecastHigh == null || s.lastForecastHigh == null) {
    return `${prefix}there isn't enough forecast data for ${locationLabel} to call a trend yet, so check the chart for the raw numbers.`;
  }
  const dir =
    s.highDirection === "warming" ? "warming up" : s.highDirection === "cooling" ? "cooling off" : "holding pretty steady";
  const wet = s.wettestDay?.chance != null && s.wettestDay.chance >= 30
    ? ` The best shot at rain is ${s.wettestDay.label} at ${s.wettestDay.chance}%.`
    : "";
  return `${prefix}highs in ${locationLabel} are ${dir}, going from ${s.firstForecastHigh}°F to ${s.lastForecastHigh}°F over the forecast.${wet}`;
}
