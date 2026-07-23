import { Sparkles, Info } from "lucide-react";

type Props = {
  narrative: string | null;
  loading: boolean;
  degraded?: boolean;
};

export function TrendCard({ narrative, loading, degraded }: Props) {
  return (
    <div className="card p-5 sm:p-6 animate-fade-up">
      <div className="flex items-center gap-2 mb-3">
        <div className="rounded-full bg-accent-soft text-accent p-1.5">
          <Sparkles size={16} />
        </div>
        <h2 className="font-display text-base font-semibold">AI trend summary</h2>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-full" />
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-11/12" />
          <div className="h-3.5 rounded bg-border animate-pulse-soft w-4/5" />
        </div>
      ) : (
        <p className="text-[15px] leading-relaxed text-foreground">
          {narrative}
        </p>
      )}

      {!loading && degraded && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-warm-soft border border-border px-3 py-2.5 text-sm text-foreground-muted">
          <Info size={16} className="shrink-0 mt-0.5 text-warm" />
          <span>
            This is a placeholder summary. Add an{" "}
            <code className="text-xs bg-background px-1 py-0.5 rounded">
              OPENAI_API_KEY
            </code>{" "}
            to <code className="text-xs bg-background px-1 py-0.5 rounded">.env.local</code> to
            enable real AI-generated trend insights.
          </span>
        </div>
      )}
    </div>
  );
}
