/**
 * Step 3 of fine-tuning: export approved examples as chat-format JSONL.
 *
 *   npm run ft:export
 *
 * Writes data/finetune/train.jsonl and data/finetune/valid.jsonl, each line:
 *   {"messages":[{"role":"system",...},{"role":"user",...},{"role":"assistant",...}]}
 *
 * This format works with Hugging Face TRL (finetune/train_lora.py), Apple
 * MLX (`mlx_lm.lora --data data/finetune`), Unsloth, Axolotl, and most hosted
 * LoRA services. The system prompt is the same narratorSystemPrompt() the app
 * uses at inference time, and examples are re-verified before export.
 */
import fs from "node:fs";
import path from "node:path";
import { COLLECTED_PATH, type TrainingRecord } from "../../src/lib/ai/agent";
import { narratorSystemPrompt } from "../../src/lib/ai/rules";
import { getSkill } from "../../src/lib/ai/skills";
import { collectNumbers, verifyNarrative } from "../../src/lib/ai/verifier";

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function main() {
  if (!fs.existsSync(COLLECTED_PATH)) throw new Error("No collected.jsonl. Run ft:generate and ft:review first.");
  const records: TrainingRecord[] = fs
    .readFileSync(COLLECTED_PATH, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((r: TrainingRecord) => r.status === "approved");

  const train: string[] = [];
  const valid: string[] = [];
  let skipped = 0;

  for (const r of records) {
    const skill = getSkill(r.skill);
    const check = verifyNarrative(r.narrative, collectNumbers(r.facts), { maxSentences: skill.maxSentences });
    if (!check.ok) {
      skipped++;
      continue;
    }
    const line = JSON.stringify({
      messages: [
        { role: "system", content: narratorSystemPrompt(skill.instructions(r.question)) },
        { role: "user", content: r.facts },
        { role: "assistant", content: r.narrative },
      ],
    });
    // Deterministic ~10% validation split so re-exports are stable.
    (hash(r.facts) % 10 === 0 ? valid : train).push(line);
  }
  if (valid.length === 0 && train.length > 1) valid.push(train.pop()!);

  const dir = path.dirname(COLLECTED_PATH);
  fs.writeFileSync(path.join(dir, "train.jsonl"), train.join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "valid.jsonl"), valid.join("\n") + "\n");
  console.log(`train.jsonl: ${train.length}  valid.jsonl: ${valid.length}  skipped (failed re-verify): ${skipped}`);
  if (train.length < 100) {
    console.log("Tip: aim for at least 200-500 approved examples before a LoRA run is worth it.");
  }
}

main();
