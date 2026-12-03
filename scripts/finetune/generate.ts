/**
 * Step 1 of fine-tuning: generate candidate training examples ("distillation").
 *
 * Fetches real weather for every city in data/finetune/cities.json, runs the
 * full agent pipeline with a strong TEACHER_MODEL (tools + RAG + verifier),
 * and appends verified outputs to data/finetune/collected.jsonl as "pending".
 * Nothing is used for training until you approve it with `npm run ft:review`.
 *
 *   npm run ft:generate
 *   TEACHER_MODEL=gpt-6.2-sol npm run ft:generate -- --skills trend,plan
 *
 * Run it on different days/weeks: the weather changes, so you collect a
 * varied dataset (warm spells, fronts, storms) over time.
 */
import "../_env";
import fs from "node:fs";
import path from "node:path";
import { fetchNwsForecast } from "../../src/lib/weather-nws";
import { fetchOpenMeteoTrend } from "../../src/lib/weather-openmeteo";
import { appendTrainingRecord, runTrendAgentDetailed } from "../../src/lib/ai/agent";
import type { SkillId } from "../../src/lib/ai/skills";

const PLAN_QUESTIONS = [
  "Which day is best for a long run?",
  "When should I plan a picnic this week?",
  "What's the best day to wash the car?",
  "Is there a good evening for grilling outside?",
  "Which day should I avoid for a bike commute?",
];

type City = { label: string; latitude: number; longitude: number; countryCode: string };

function arg(name: string, fallback: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

async function main() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is required to generate examples.");
  // The teacher writes the examples; never let a local narrator write its own training data.
  process.env.OPENAI_MODEL = process.env.TEACHER_MODEL || process.env.OPENAI_MODEL || "gpt-6-luna";
  delete process.env.NARRATOR_BASE_URL;

  const skills = arg("skills", "trend,plan,chart").split(",") as SkillId[];
  const cities: City[] = JSON.parse(fs.readFileSync(path.join("data", "finetune", "cities.json"), "utf8"));
  let kept = 0;
  let dropped = 0;

  for (const city of cities) {
    let days;
    let source: string;
    try {
      if (city.countryCode === "US") {
        days = (await fetchNwsForecast(city.latitude, city.longitude)).days;
        source = "NWS";
      } else {
        days = await fetchOpenMeteoTrend(city.latitude, city.longitude);
        source = "Open-Meteo";
      }
    } catch (e) {
      console.warn(`skip ${city.label}: ${(e as Error).message}`);
      continue;
    }

    for (const skill of skills) {
      const question = skill === "plan" ? PLAN_QUESTIONS[Math.floor(Math.random() * PLAN_QUESTIONS.length)] : undefined;
      const { response, facts } = await runTrendAgentDetailed({
        locationLabel: city.label,
        days,
        source,
        skill,
        question,
        location: { latitude: city.latitude, longitude: city.longitude, countryCode: city.countryCode },
      });
      if (response.degraded) {
        dropped++;
        console.log(`  x ${city.label} [${skill}] failed verification, dropped`);
        continue;
      }
      appendTrainingRecord({ skill, question, facts, narrative: response.narrative, model: response.model ?? "unknown" });
      kept++;
      console.log(`  + ${city.label} [${skill}]`);
    }
  }
  console.log(`\nDone: ${kept} pending examples added, ${dropped} dropped. Next: npm run ft:review`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
