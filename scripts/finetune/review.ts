/**
 * Step 2 of fine-tuning: human review. Nothing trains until you approve it.
 *
 *   npm run ft:review
 *
 * For each pending example: [a]pprove, [e]dit (type a replacement), [r]eject,
 * [s]kip, [q]uit and save. Edited examples are the most valuable ones: that's
 * you teaching the model your voice.
 */
import fs from "node:fs";
import readline from "node:readline/promises";
import { COLLECTED_PATH, type TrainingRecord } from "../../src/lib/ai/agent";

async function main() {
  if (!fs.existsSync(COLLECTED_PATH)) {
    console.log("No data/finetune/collected.jsonl yet. Run npm run ft:generate or set LOG_NARRATIVES=true.");
    return;
  }
  const records: TrainingRecord[] = fs
    .readFileSync(COLLECTED_PATH, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pending = records.filter((r) => (r.status ?? "pending") === "pending");
  console.log(`${pending.length} pending of ${records.length} total.\n`);

  let i = 0;
  for (const rec of pending) {
    i++;
    const head = rec.facts.split("\n").slice(0, 3).join(" | ");
    console.log(`\n[${i}/${pending.length}] skill=${rec.skill}${rec.question ? ` q="${rec.question}"` : ""}`);
    console.log(`  ${head}`);
    console.log(`\n  ${rec.narrative}\n`);
    const ans = (await rl.question("  (a)pprove (e)dit (r)eject (s)kip (q)uit > ")).trim().toLowerCase();
    if (ans === "q") break;
    if (ans === "a") rec.status = "approved";
    if (ans === "r") rec.status = "rejected";
    if (ans === "e") {
      const edited = (await rl.question("  new text > ")).trim();
      if (edited) {
        rec.narrative = edited;
        rec.status = "approved";
        rec.model = `${rec.model}+human-edit`;
      }
    }
  }
  rl.close();
  fs.writeFileSync(COLLECTED_PATH, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const approved = records.filter((r) => r.status === "approved").length;
  console.log(`\nSaved. ${approved} approved examples. Next: npm run ft:export`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
