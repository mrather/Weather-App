"use client";

import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import type { TrendResponse, WeatherResponse } from "@/lib/types";

type Props = { weather: WeatherResponse; locationLabel: string };

/** Runs the "plan" skill: free-form questions about the week's weather. */
export function AskCard({ weather, locationLabel }: Props) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setAnswer(null);
    try {
      const res = await fetch("/api/trend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skill: "plan",
          question,
          days: weather.days,
          locationLabel,
          source: weather.source,
          location: {
            latitude: weather.location.latitude,
            longitude: weather.location.longitude,
            countryCode: weather.location.countryCode,
          },
        }),
      });
      const data = (await res.json()) as TrendResponse & { error?: string };
      setAnswer(res.ok ? data.narrative : data.error || "Couldn't answer that.");
    } catch {
      setAnswer("Couldn't answer that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5 sm:p-6 animate-fade-up">
      <div className="flex items-center gap-2 mb-3">
        <div className="rounded-full bg-accent-soft text-accent p-1.5">
          <MessageCircleQuestion size={16} />
        </div>
        <h2 className="font-display text-base font-semibold">Ask about this week</h2>
      </div>
      <form onSubmit={ask} className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Best day for a long run?"
          maxLength={300}
          className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-accent text-white px-4 py-2 text-sm font-medium disabled:opacity-60"
        >
          {busy ? "Thinking…" : "Ask"}
        </button>
      </form>
      {answer && <p className="mt-3 text-[15px] leading-relaxed">{answer}</p>}
    </div>
  );
}
