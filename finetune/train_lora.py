"""
Step 4 of fine-tuning: LoRA-train a small open model as the Skyline narrator.

Input:  data/finetune/train.jsonl + valid.jsonl  (from `npm run ft:export`)
Output: finetune/out/skyline-narrator/            (LoRA adapter, ~tens of MB)
        finetune/out/skyline-narrator-merged/     (optional, with --merge)

Needs an NVIDIA GPU (a single 24GB card, or a Colab/RunPod/Lambda instance).
On a Mac, use the MLX path in finetune/README.md instead.

    pip install -r finetune/requirements.txt
    python finetune/train_lora.py                      # defaults below
    python finetune/train_lora.py --base Qwen/Qwen3-1.7B --epochs 2 --load-in-4bit
"""

import argparse
import json
from pathlib import Path

import torch
from datasets import load_dataset
from peft import LoraConfig
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer


def to_prompt_completion(example):
    """messages -> prompt/completion so loss is computed on the narrative only."""
    msgs = example["messages"]
    return {"prompt": msgs[:-1], "completion": msgs[-1:]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="Qwen/Qwen3-4B-Instruct-2507")
    p.add_argument("--train", default="data/finetune/train.jsonl")
    p.add_argument("--valid", default="data/finetune/valid.jsonl")
    p.add_argument("--out", default="finetune/out/skyline-narrator")
    p.add_argument("--epochs", type=float, default=3)
    p.add_argument("--lr", type=float, default=2e-4)
    p.add_argument("--rank", type=int, default=16)
    p.add_argument("--max-length", type=int, default=3072)
    p.add_argument("--batch-size", type=int, default=2)
    p.add_argument("--grad-accum", type=int, default=8)
    p.add_argument("--load-in-4bit", action="store_true", help="QLoRA: fits bigger bases on smaller GPUs")
    p.add_argument("--merge", action="store_true", help="also save a merged full model (for GGUF/Ollama)")
    args = p.parse_args()

    files = {"train": args.train}
    if Path(args.valid).exists() and Path(args.valid).stat().st_size > 1:
        files["validation"] = args.valid
    ds = load_dataset("json", data_files=files).map(to_prompt_completion, remove_columns=["messages"])

    tok = AutoTokenizer.from_pretrained(args.base)
    quant = (
        BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16)
        if args.load_in_4bit
        else None
    )
    model = AutoModelForCausalLM.from_pretrained(
        args.base, torch_dtype=torch.bfloat16, device_map="auto", quantization_config=quant
    )

    peft_config = LoraConfig(
        r=args.rank,
        lora_alpha=args.rank * 2,
        lora_dropout=0.05,
        target_modules="all-linear",
        task_type="CAUSAL_LM",
    )

    cfg = SFTConfig(
        output_dir=args.out,
        num_train_epochs=args.epochs,
        learning_rate=args.lr,
        lr_scheduler_type="cosine",
        warmup_ratio=0.05,
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        max_length=args.max_length,
        bf16=True,
        logging_steps=10,
        eval_strategy="epoch" if "validation" in ds else "no",
        save_strategy="epoch",
        save_total_limit=2,
        report_to="none",
    )

    trainer = SFTTrainer(
        model=model,
        args=cfg,
        train_dataset=ds["train"],
        eval_dataset=ds.get("validation"),
        processing_class=tok,
        peft_config=peft_config,
    )
    trainer.train()
    trainer.save_model(args.out)
    tok.save_pretrained(args.out)
    Path(args.out, "skyline_base_model.json").write_text(json.dumps({"base": args.base}))
    print(f"Saved LoRA adapter to {args.out}")

    if args.merge:
        merged_dir = f"{args.out}-merged"
        merged = trainer.model.merge_and_unload()
        merged.save_pretrained(merged_dir, safe_serialization=True)
        tok.save_pretrained(merged_dir)
        print(f"Saved merged model to {merged_dir}")


if __name__ == "__main__":
    main()
