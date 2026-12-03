import type OpenAI from "openai";
import type { DailyWeather, TrendRequestLocation, WeatherAlert } from "../types";
import type { ToolName } from "./skills";
import { searchKnowledge } from "./rag";

/**
 * Tools the agent can call. Each tool has an OpenAI function schema and an
 * executor that returns plain JSON. Tool results are also fed into the facts
 * packet and the verifier, so any number a tool returns is "allowed" in the
 * final narrative.
 */

export type ToolContext = {
  days: DailyWeather[];
  location?: TrendRequestLocation;
};

export type ClimateNormal = {
  date: string;
  normalHigh: number | null;
  normalLow: number | null;
  highVsNormal: number | null; // forecast/observed high minus normal high
  decadeRecordHigh: { value: number; year: number } | null;
  decadeRecordLow: { value: number; year: number } | null;
  yearsSampled: number;
};

const NWS_USER_AGENT =
  process.env.NWS_USER_AGENT || "SkylineTrendsApp/1.0 (contact: set NWS_USER_AGENT in .env.local)";

const round1 = (n: number) => Math.round(n * 10) / 10;

function shiftDate(iso: string, { years = 0, days = 0 }: { years?: number; days?: number }): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Typical highs/lows for the same calendar dates over the last N years,
 * using Open-Meteo's historical (ERA5 reanalysis) archive. One request covers
 * every year; we then bucket by month-day with a +/-3 day window.
 */
export async function getClimateNormals(
  ctx: ToolContext,
  years = 10
): Promise<{ source: string; normals: ClimateNormal[] } | { error: string }> {
  if (!ctx.location) return { error: "No coordinates available for climate normals." };
  const dates = ctx.days.map((d) => d.date).sort();
  if (dates.length === 0) return { error: "No dates to compare." };

  const start = shiftDate(dates[0], { years: -years, days: -3 });
  const end = shiftDate(dates[dates.length - 1], { years: -1, days: 3 });

  const params = new URLSearchParams({
    latitude: ctx.location.latitude.toFixed(4),
    longitude: ctx.location.longitude.toFixed(4),
    start_date: start,
    end_date: end,
    daily: "temperature_2m_max,temperature_2m_min",
    temperature_unit: "fahrenheit",
    timezone: "auto",
  });

  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`, {
    next: { revalidate: 60 * 60 * 24 },
  } as RequestInit);
  if (!res.ok) return { error: `Open-Meteo archive request failed (${res.status}).` };
  const data = await res.json();
  const time: string[] = data?.daily?.time ?? [];
  const highs: (number | null)[] = data?.daily?.temperature_2m_max ?? [];
  const lows: (number | null)[] = data?.daily?.temperature_2m_min ?? [];

  // Index archive rows by day-of-year-ish key so we can grab a +/-3 day window.
  const rows = time.map((t, i) => ({ t, year: Number(t.slice(0, 4)), high: highs[i], low: lows[i] }));
  const byDate = new Map(rows.map((r) => [r.t, r]));

  const normals: ClimateNormal[] = ctx.days.map((day) => {
    const sampleHighs: { v: number; year: number }[] = [];
    const sampleLows: { v: number; year: number }[] = [];
    const yearSet = new Set<number>();
    for (let y = 1; y <= years; y++) {
      for (let off = -3; off <= 3; off++) {
        const r = byDate.get(shiftDate(day.date, { years: -y, days: off }));
        if (!r) continue;
        yearSet.add(r.year);
        if (r.high != null) sampleHighs.push({ v: r.high, year: r.year });
        if (r.low != null) sampleLows.push({ v: r.low, year: r.year });
      }
    }
    const mean = (xs: { v: number }[]) =>
      xs.length ? Math.round(xs.reduce((a, b) => a + b.v, 0) / xs.length) : null;
    const normalHigh = mean(sampleHighs);
    const normalLow = mean(sampleLows);
    const maxH = sampleHighs.reduce<{ v: number; year: number } | null>((m, x) => (!m || x.v > m.v ? x : m), null);
    const minL = sampleLows.reduce<{ v: number; year: number } | null>((m, x) => (!m || x.v < m.v ? x : m), null);
    return {
      date: day.date,
      normalHigh,
      normalLow,
      highVsNormal: day.tempHigh != null && normalHigh != null ? round1(day.tempHigh - normalHigh) : null,
      decadeRecordHigh: maxH ? { value: Math.round(maxH.v), year: maxH.year } : null,
      decadeRecordLow: minL ? { value: Math.round(minL.v), year: minL.year } : null,
      yearsSampled: yearSet.size,
    };
  });

  return { source: `Open-Meteo ERA5 archive, ${years} years, +/-3 day window`, normals };
}

/** Active NWS watches/warnings/advisories for a point (US only). */
export async function getActiveAlerts(
  ctx: ToolContext
): Promise<{ alerts: WeatherAlert[] } | { error: string }> {
  if (!ctx.location) return { error: "No coordinates available for alerts." };
  if (ctx.location.countryCode.toUpperCase() !== "US") {
    return { error: "Official alerts are only wired up for US locations (NWS)." };
  }
  const { latitude, longitude } = ctx.location;
  const res = await fetch(
    `https://api.weather.gov/alerts/active?point=${latitude.toFixed(4)},${longitude.toFixed(4)}`,
    { headers: { "User-Agent": NWS_USER_AGENT, Accept: "application/geo+json" }, cache: "no-store" }
  );
  if (!res.ok) return { error: `NWS alerts request failed (${res.status}).` };
  const data = await res.json();
  const alerts: WeatherAlert[] = (data?.features ?? []).slice(0, 5).map(
    (f: { id?: string; properties?: Record<string, string> }) => ({
      event: f.properties?.event ?? "Alert",
      severity: f.properties?.severity ?? "Unknown",
      headline: f.properties?.headline,
      expires: f.properties?.expires,
      url: f.id,
    })
  );
  return { alerts };
}

/** OpenAI function schemas, filtered per skill. */
export function toolSchemas(allowed: ToolName[]): OpenAI.Chat.Completions.ChatCompletionTool[] {
  const all: Record<ToolName, OpenAI.Chat.Completions.ChatCompletionTool> = {
    get_climate_normals: {
      type: "function",
      function: {
        name: "get_climate_normals",
        description:
          "Typical high/low for each date in the table over the last 10 years, plus how far each day's high is above/below typical and the decade's warmest/coldest values.",
        parameters: { type: "object", properties: {}, additionalProperties: false },
      },
    },
    get_active_alerts: {
      type: "function",
      function: {
        name: "get_active_alerts",
        description: "Active official watches, warnings, and advisories for this location (US only).",
        parameters: { type: "object", properties: {}, additionalProperties: false },
      },
    },
    search_knowledge: {
      type: "function",
      function: {
        name: "search_knowledge",
        description:
          "Search the Skyline Trends knowledge base: style guide, example narratives, and notes on interpreting precipitation chances, temperature swings, and alerts.",
        parameters: {
          type: "object",
          properties: { query: { type: "string", description: "What you want guidance on." } },
          required: ["query"],
          additionalProperties: false,
        },
      },
    },
  };
  return allowed.map((n) => all[n]);
}

export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<unknown> {
  try {
    switch (name) {
      case "get_climate_normals":
        return await getClimateNormals(ctx);
      case "get_active_alerts":
        return await getActiveAlerts(ctx);
      case "search_knowledge": {
        const args = rawArgs ? JSON.parse(rawArgs) : {};
        const hits = await searchKnowledge(String(args.query ?? ""), 3);
        return { results: hits.map((h) => ({ source: h.source, text: h.text })) };
      }
      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Tool failed." };
  }
}
