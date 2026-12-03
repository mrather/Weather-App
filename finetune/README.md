# Fine-tuning the Skyline narrator

Goal: a small open model that writes Skyline-style summaries as well as the big
model does, at a fraction of the cost and latency, and that you own.

Why an open model and not OpenAI fine-tuning: OpenAI is winding down its
fine-tuning platform. New jobs can only be created until **Dec 15, 2026**, and
fine-tuned `gpt-4.1-mini` models shut down **Jan 14, 2027**
(https://developers.openai.com/api/docs/guides/supervised-fine-tuning).

## Pipeline

```
ft:generate  ->  ft:review  ->  ft:export  ->  train (LoRA)  ->  serve  ->  eval
 teacher model    you approve     train.jsonl     GPU or Mac      vLLM/MLX     compare
 writes drafts    / edit / reject valid.jsonl                      /Ollama      vs baseline
```

1. **Collect.** `npm run ft:generate` runs the full agent (tools + RAG + verifier)
   with `TEACHER_MODEL` on real weather for every city in `data/finetune/cities.json`.
   You can also set `LOG_NARRATIVES=true` while using the app locally.
   Everything lands in `data/finetune/collected.jsonl` as `pending`.
   Run it on different days so you capture warm spells, fronts, storms, and quiet weeks.
2. **Review.** `npm run ft:review` lets you approve, edit, or reject each example.
   Edits are the most valuable data you have, since they teach the model your voice.
3. **Export.** `npm run ft:export` re-verifies the approved examples and writes `train.jsonl` and `valid.jsonl`.
   The system prompt is the same `narratorSystemPrompt()` the app uses, so
   training and inference inputs match. Aim for 200-500+ examples.
4. **Train.** Pick one:

   **NVIDIA GPU** (local, Colab, RunPod, Lambda):
   ```bash
   python -m venv finetune/.venv && source finetune/.venv/bin/activate
   pip install -r finetune/requirements.txt
   python finetune/train_lora.py                    # Qwen3-4B-Instruct, LoRA r=16, 3 epochs
   python finetune/train_lora.py --load-in-4bit     # QLoRA for smaller GPUs
   ```

   **Apple Silicon Mac** (MLX reads the same files):
   ```bash
   pip install mlx-lm
   mlx_lm.lora --model Qwen/Qwen3-4B-Instruct-2507 --train --data data/finetune \
     --iters 600 --batch-size 2 --mask-prompt --adapter-path finetune/out/skyline-narrator-mlx
   ```

5. **Serve** through any OpenAI-compatible endpoint:
   ```bash
   # vLLM (GPU) - serves base + adapter under the name "skyline-narrator"
   vllm serve Qwen/Qwen3-4B-Instruct-2507 --enable-lora \
     --lora-modules skyline-narrator=finetune/out/skyline-narrator --max-lora-rank 16
   # -> NARRATOR_BASE_URL=http://localhost:8000/v1  NARRATOR_MODEL=skyline-narrator

   # MLX (Mac)
   mlx_lm.server --model Qwen/Qwen3-4B-Instruct-2507 --adapter-path finetune/out/skyline-narrator-mlx
   # -> NARRATOR_BASE_URL=http://localhost:8080/v1  NARRATOR_MODEL=Qwen/Qwen3-4B-Instruct-2507
   ```
   For Ollama, train with `--merge`, convert the merged folder to GGUF with
   llama.cpp's `convert_hf_to_gguf.py`, and `ollama create` it.

6. **Evaluate** before switching over:
   ```bash
   npm run eval                                            # baseline: agent model writes
   NARRATOR_BASE_URL=... NARRATOR_MODEL=... npm run eval   # fine-tuned narrator writes
   ```
   Results are saved to `data/eval/results/`. Only ship the narrator if it
   matches or beats the baseline pass rate.

## How it plugs into the app

The agent model still does the research (tool calls for climate normals,
alerts, and knowledge search). The fine-tuned narrator only turns the finished
facts packet into prose, which is the part small models are good at. The verifier
checks the narrator's numbers too, and falls back safely if it makes things up.
