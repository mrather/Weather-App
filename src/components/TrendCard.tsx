import { Sparkles, Info, ShieldCheck, TriangleAlert } from "lucide-react";
import type { WeatherAlert } from "@/lib/types";

type Props = {
  narrative: string | null;
  loading: boolean;
  degraded?: boolean;
  verified?: boolean;
  toolsUsed?: string[];
  alerts?: WeatherAlert[];
};

const TOOL_LABELS: Record<string, string> = {
  get_climate_normals: "10-year climate normals",
  get_active_alerts: "NWS alerts",
  search_knowledge: "style guide",
};

export function TrendCard({ narrative, loading, degraded, verified, toolsUsed, alerts }: Props) {
  const usedLabels = Array.from(new Set((toolsUsed ?? []).map((t) => TOOL_LABELS[t] ?? t)));

  return (
    <div className="card p-5 sm:p-6 animate-fade-up">
      <div className="flex items-center gap-2 mb-3">
        <div className="rounded-full bg-accent-soft text-accent p-1.5">
          <Sparkles size={16} />
        </div>
        <h2 className="font-display text-base font-semibold">AI trend summary</h2>
      </div>

      {!loading && alerts && alerts.length > 0 && (
        <div className="mb-4 rounded-xl border border-danger/30 px-3 py-2.5 text-sm">
          {alerts.map((a, i) => (
            <div key={i} className="flex items-start gap-2">
              <TriangleAlert size={16} className="shrink-0 mt-0.5 text-danger" />
              <span>
                <strong>{a.event}</strong>
                {a.headline ? ` — ${a.headline}` : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-full" />
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-11/12" />
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-4/5" />
        </div>
      ) : (
        <p className="text-[15px] leading-relaxed text-foreground">{narrative}</p>
      )}

      {!loading && !degraded && verified && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-foreground-muted">
          <ShieldCheck size={14} className="text-accent" />
          Numbers checked against the data
          {usedLabels.length > 0 ? ` · used ${usedLabels.join(", ")}` : ""}
        </p>
      )}

      {!loading && degraded && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-warm-soft border border-border px-3 py-2.5 text-sm text-foreground-muted">
          <Info size={16} className="shrink-0 mt-0.5 text-warm" />
          <span>
            This is a simple summary built straight from the numbers. Add an{" "}
            <code className="text-xs bg-background px-1 py-0.5 rounded">OPENAI_API_KEY</code> to{" "}
            <code className="text-xs bg-background px-1 py-0.5 rounded">.env.local</code> to enable
            AI-generated insights.
          </span>
        </div>
      )}
    </div>
  );
}
