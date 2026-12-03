/**
 * Verifier: checks a narrative against the data before it's shown.
 *
 * Every temperature / percentage / amount the model writes must be within a
 * small tolerance of some number that actually appears in the facts packet or
 * tool results. Also enforces format rules (length, no markdown).
 */

export type VerifyResult = {
  ok: boolean;
  unsupported: string[]; // claims with no matching number in the data
  problems: string[]; // format problems
};

/** Pull every number out of arbitrary text/JSON so it becomes "allowed". */
export function collectNumbers(...sources: unknown[]): number[] {
  const out: number[] = [];
  const visit = (v: unknown) => {
    if (v == null) return;
    if (typeof v === "number" && Number.isFinite(v)) out.push(v);
    else if (typeof v === "string") {
      for (const m of v.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
    } else if (Array.isArray(v)) v.forEach(visit);
    else if (typeof v === "object") Object.values(v as Record<string, unknown>).forEach(visit);
  };
  sources.forEach(visit);
  // Allow absolute values too ("5 degrees cooler" when the data says -5).
  return Array.from(new Set([...out, ...out.map(Math.abs)]));
}

// Groups: 1 = hedge word ("around"), 2 = number, 3 = unit.
const CLAIM =
  /(\b(?:around|about|near|roughly|nearly|close to|up to)\s+)?(-?\d+(?:\.\d+)?)\s*(°\s*F?|degrees?|%|percent|inch(?:es)?|in\b|")/gi;
// Group 1 = decade, e.g. "mid-50s" -> 50.
const DECADE = /\b(?:low|mid|upper|high)?-?\s*(\d0)s\b/gi;

export function verifyNarrative(
  narrative: string,
  allowed: number[],
  opts: { maxSentences?: number } = {}
): VerifyResult {
  const unsupported: string[] = [];
  const problems: string[] = [];

  for (const m of narrative.matchAll(CLAIM)) {
    const n = Number(m[2]);
    const tol = m[1] ? 3 : 1;
    if (!allowed.some((a) => Math.abs(a - n) <= tol)) unsupported.push(m[0].trim());
  }
  // "the mid-50s" is fine as long as some value actually falls in the 50s.
  for (const m of narrative.matchAll(DECADE)) {
    const d = Number(m[1]);
    if (!allowed.some((a) => a >= d && a < d + 10)) unsupported.push(m[0].trim());
  }

  if (/^\s*(#|[-*]\s)/m.test(narrative)) problems.push("Contains markdown headers or bullets.");
  if (opts.maxSentences) {
    const sentences = narrative.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
    if (sentences.length > opts.maxSentences + 1) {
      problems.push(`Too long: ${sentences.length} sentences (max ${opts.maxSentences}).`);
    }
  }

  return { ok: unsupported.length === 0 && problems.length === 0, unsupported, problems };
}
