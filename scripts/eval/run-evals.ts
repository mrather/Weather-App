/**
 * Evals: run the pipeline against fixed cases and score it.
 *
 *   npm run eval                       # current config (agent model)
 *   NARRATOR_BASE_URL=... NARRATOR_MODEL=skyline-narrator npm run eval   # fine-tuned narrator
 *
 * Checks per case: number verification, length/format rules, and simple
 * expectations (words that should / shouldn't appear). Results are saved to
 * data/eval/results/<timestamp>.json so you can compare prompt or model
 * changes over time. Exits non-zero if the pass rate drops below EVAL_MIN_PASS
 * (default 0.75), so you can wire it into CI.
 */
import "../_env";
import fs from "node:fs";
import path from "node:path";
import { runTrendAgentDetailed } from "../../src/lib/ai/agent";
import { getSkill } from "../../src/lib/ai/skills";
import { collectNumbers, verifyNarrative } from "../../src/lib/ai/verifier";
import type { DailyWeather } from "../../src/lib/types";

type Case = {
  id: string;
  skill: string;
  question?: string;
  locationLabel: string;
  days: DailyWeather[];
  expect?: { mentionAny?: string[]; mentionAll?: string[]; avoid?: string[] };
};

async function main() {
  const cases: Case[] = JSON.parse(fs.readFileSync(path.join("data", "eval", "cases.json"), "utf8"));
  const results = [];

  for (const c of cases) {
    const started = Date.now();
    const { response, facts } = await runTrendAgentDetailed({
      locationLabel: c.locationLabel,
      days: c.days,
      skill: c.skill,
      question: c.question,
    });
    const text = response.narrative;
    const lower = text.toLowerCase();
    const skill = getSkill(c.skill);
    const v = verifyNarrative(text, collectNumbers(facts), { maxSentences: skill.maxSentences });
    const failures: string[] = [];
    if (response.degraded) failures.push("fell back to deterministic narrative");
    if (!v.ok) failures.push(...v.unsupported.map((u) => `unsupported: ${u}`), ...v.problems);
    if (c.expect?.mentionAny && !c.expect.mentionAny.some((w) => lower.includes(w.toLowerCase())))
      failures.push(`missing any of: ${c.expect.mentionAny.join("/")}`);
    for (const w of c.expect?.mentionAll ?? []) if (!lower.includes(w.toLowerCase())) failures.push(`missing: ${w}`);
    for (const w of c.expect?.avoid ?? []) if (lower.includes(w.toLowerCase())) failures.push(`should avoid: ${w}`);

    const pass = failures.length === 0;
    results.push({ id: c.id, pass, failures, narrative: text, model: response.model, ms: Date.now() - started });
    console.log(`${pass ? "PASS" : "FAIL"}  ${c.id}  (${Date.now() - started}ms)${pass ? "" : "\n      " + failures.join("\n      ")}`);
    console.log(`      "${text}"\n`);
  }

  const rate = results.filter((r) => r.pass).length / results.length;
  const outDir = path.join("data", "eval", "results");
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(
    out,
    JSON.stringify(
      {
        passRate: rate,
        agentModel: process.env.OPENAI_MODEL || "gpt-6-luna",
        narratorModel: process.env.NARRATOR_MODEL || null,
        results,
      },
      null,
      2
    )
  );
  console.log(`Pass rate: ${(rate * 100).toFixed(0)}%  -> ${out}`);
  if (rate < Number(process.env.EVAL_MIN_PASS ?? 0.75)) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
