import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTrendStats } from "./trend-stats";
import { collectNumbers, verifyNarrative } from "./verifier";
import { chunkMarkdown, keywordRank } from "./rag";
import { buildFactsPacket } from "./facts";
import { fallbackNarrative } from "./agent";
import { completionParams } from "./models";
import type { DailyWeather } from "../types";
import type OpenAI from "openai";

const day = (date: string, label: string, hi: number, lo: number, pop: number | null): DailyWeather => ({
  date, label, tempHigh: hi, tempLow: lo, precipitationChance: pop, precipitationAmount: null, isForecast: true,
});
const warming = [day("2026-04-06", "Mon", 51, 34, 5), day("2026-04-07", "Tue", 55, 36, 10), day("2026-04-08", "Wed", 60, 40, 60), day("2026-04-09", "Thu", 64, 44, 20)];

test("trend stats: detects warming, swing, wettest day", () => {
  const s = computeTrendStats(warming);
  assert.equal(s.highDirection, "warming");
  assert.equal(s.highChange, 13);
  assert.equal(s.wettestDay?.label, "Wed");
  assert.equal(s.wetDays, 1);
  assert.equal(s.biggestSwing?.delta, 5);
});

test("trend stats: steady and cooling", () => {
  assert.equal(computeTrendStats([day("a", "a", 50, 1, 0), day("b", "b", 50, 1, 0), day("c", "c", 51, 1, 0)]).highDirection, "steady");
  assert.equal(computeTrendStats([day("a", "a", 70, 1, 0), day("b", "b", 60, 1, 0), day("c", "c", 50, 1, 0)]).highDirection, "cooling");
});

test("verifier: accepts numbers that are in the data", () => {
  const facts = buildFactsPacket({ locationLabel: "X", days: warming, stats: computeTrendStats(warming) });
  const allowed = collectNumbers(facts);
  const r = verifyNarrative("Highs climb from 51°F to 64°F, with a 60% chance of rain Wednesday.", allowed, { maxSentences: 5 });
  assert.ok(r.ok, JSON.stringify(r));
});

test("verifier: rejects invented numbers, allows hedged rounding and decades", () => {
  const allowed = collectNumbers(buildFactsPacket({ locationLabel: "X", days: warming, stats: computeTrendStats(warming) }));
  assert.deepEqual(verifyNarrative("Expect 85°F and a 90% chance of storms.", allowed).unsupported, ["85°F", "90%"]);
  assert.ok(verifyNarrative("Highs reach around 62° by Thursday, in the low 60s.", allowed).ok);
  assert.ok(!verifyNarrative("Highs hit the 80s.", allowed).ok);
});

test("verifier: flags markdown and overlong answers", () => {
  assert.ok(!verifyNarrative("- bullet\n- list", []).ok);
  const long = Array.from({ length: 9 }, () => "Nice day.").join(" ");
  assert.ok(!verifyNarrative(long, [], { maxSentences: 3 }).ok);
});

test("rag: chunks by heading and keyword search finds precipitation notes", () => {
  const chunks = chunkMarkdown("p.md", "# Precip\n\n## Percent chance\nA 40% chance of rain means measurable rain at a point.\n\n## Snow\nIf lows are below freezing say snow rather than rain here.");
  assert.equal(chunks.length, 2);
  assert.equal(keywordRank("what does percent chance of rain mean", chunks, 1)[0].source, "Precip / Percent chance");
});

test("fallback narrative only uses real numbers", () => {
  const s = computeTrendStats(warming);
  const text = fallbackNarrative("X", s, false);
  const allowed = collectNumbers(buildFactsPacket({ locationLabel: "X", days: warming, stats: s }));
  assert.ok(verifyNarrative(text, allowed).ok, text);
});

test("model params: reasoning-family models get reasoning_effort none", () => {
  const fake = {} as OpenAI;
  assert.deepEqual(completionParams({ client: fake, model: "gpt-6-luna", local: false }, 100), { max_completion_tokens: 100, reasoning_effort: "none" });
  assert.deepEqual(completionParams({ client: fake, model: "skyline-narrator", local: true }, 100), { max_tokens: 100, temperature: 0.4 });
});
