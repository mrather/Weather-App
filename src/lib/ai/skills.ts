/**
 * Skills: focused, reusable task definitions the agent can run.
 *
 * Each skill is a prompt module + output limits + the tools it is allowed to
 * use. Add a new skill here and it's available through POST /api/trend with
 * { skill: "<id>" }.
 */

export type SkillId = "trend" | "plan" | "chart";

export type ToolName = "get_climate_normals" | "get_active_alerts" | "search_knowledge";

export type Skill = {
  id: SkillId;
  label: string;
  instructions: (question?: string) => string;
  maxSentences: number;
  maxTokens: number;
  tools: ToolName[];
  /** Query used to pre-fetch style/interpretation notes from the knowledge base. */
  knowledgeQuery: string;
};

export const SKILLS: Record<SkillId, Skill> = {
  trend: {
    id: "trend",
    label: "Trend summary",
    instructions: () =>
      [
        "Write a 3-5 sentence trend summary for this location.",
        "Open with the single most useful takeaway (or the alert, if there is one).",
        "Say whether temperatures are rising, falling, or steady, and whether rain/snow chances are increasing.",
        "If climate normals are available, add one sentence on how this compares to typical for these dates.",
        "Synthesize the pattern; do not list every day's numbers.",
      ].join(" "),
    maxSentences: 5,
    maxTokens: 400,
    tools: ["get_climate_normals", "get_active_alerts", "search_knowledge"],
    knowledgeQuery: "trend summary style warming cooling notable swing",
  },
  plan: {
    id: "plan",
    label: "Plan my week",
    instructions: (question) =>
      [
        `The user asked: "${question ?? "Which days look best to be outside?"}"`,
        "Answer in 2-4 sentences. Name the best day(s) and the day(s) to avoid, and say why using temperature, rain chance, and conditions.",
        "If nothing in the data answers the question, say so plainly.",
      ].join(" "),
    maxSentences: 4,
    maxTokens: 300,
    tools: ["get_active_alerts", "search_knowledge"],
    knowledgeQuery: "planning outdoor activities best day rain chance",
  },
  chart: {
    id: "chart",
    label: "Explain the chart",
    instructions: () =>
      [
        "Explain what the chart of daily highs, lows, and precipitation shows, in 2-3 sentences, as if pointing at it.",
        "Mention the shape of the high/low lines and where precipitation bars cluster.",
      ].join(" "),
    maxSentences: 3,
    maxTokens: 250,
    tools: ["search_knowledge"],
    knowledgeQuery: "explaining the chart highs lows precipitation bars",
  },
};

export function getSkill(id: unknown): Skill {
  if (typeof id === "string" && id in SKILLS) return SKILLS[id as SkillId];
  return SKILLS.trend;
}
