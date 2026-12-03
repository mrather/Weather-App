import type { DailyWeather, WeatherAlert } from "../types";
import type { TrendStats } from "./trend-stats";
import type { ClimateNormal } from "./tools";

/**
 * The facts packet is the single, canonical text input the narrator sees.
 * The same builder is used by the live app and by the fine-tuning dataset
 * export, so training inputs match production inputs exactly.
 */
export type FactsPacketInput = {
  locationLabel: string;
  source?: string;
  days: DailyWeather[];
  stats: TrendStats;
  normals?: ClimateNormal[] | null;
  alerts?: WeatherAlert[] | null;
  knowledge?: { source: string; text: string }[] | null;
  question?: string;
};

export function buildDataTable(days: DailyWeather[]): string {
  return days
    .map((d) => {
      const tag = d.isForecast ? "forecast" : "observed";
      const precip =
        d.precipitationChance != null
          ? `${d.precipitationChance}% chance`
          : d.precipitationAmount != null
            ? `${d.precipitationAmount}in`
            : "n/a";
      return `${d.date} (${d.label}, ${tag}): high ${d.tempHigh ?? "?"}°F / low ${d.tempLow ?? "?"}°F, precipitation ${precip}${d.summary ? `, conditions: ${d.summary}` : ""}`;
    })
    .join("\n");
}

export function buildStatsBlock(s: TrendStats): string {
  const lines = [
    `Direction of forecast highs: ${s.highDirection}${s.highSlopePerDay != null ? ` (${s.highSlopePerDay}°F per day)` : ""}`,
    s.highChange != null
      ? `Forecast highs go from ${s.firstForecastHigh}°F to ${s.lastForecastHigh}°F (change ${s.highChange}°F)`
      : null,
    s.warmestDay ? `Warmest day: ${s.warmestDay.label} ${s.warmestDay.date} at ${s.warmestDay.high}°F` : null,
    s.coldestNight ? `Coldest night: ${s.coldestNight.label} ${s.coldestNight.date} at ${s.coldestNight.low}°F` : null,
    s.biggestSwing ? `Biggest day-to-day swing in highs: ${s.biggestSwing.from} -> ${s.biggestSwing.to}, ${s.biggestSwing.delta}°F` : null,
    s.wettestDay
      ? `Wettest day: ${s.wettestDay.label} ${s.wettestDay.date}${s.wettestDay.chance != null ? `, ${s.wettestDay.chance}% chance` : ""}${s.wettestDay.amount != null ? `, ${s.wettestDay.amount}in` : ""}`
      : "No meaningful precipitation in the window",
    `Wet days (>=50% chance or >=0.1in): ${s.wetDays}`,
    s.avgObservedHigh != null ? `Average observed high (past days): ${s.avgObservedHigh}°F` : null,
    s.avgForecastHigh != null ? `Average forecast high: ${s.avgForecastHigh}°F` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

export function buildNormalsBlock(normals: ClimateNormal[]): string {
  return normals
    .map(
      (n) =>
        `${n.date}: typical high ${n.normalHigh ?? "?"}°F / low ${n.normalLow ?? "?"}°F` +
        (n.highVsNormal != null ? `, this high is ${n.highVsNormal > 0 ? "+" : ""}${n.highVsNormal}°F vs typical` : "") +
        (n.decadeRecordHigh ? `, decade max ${n.decadeRecordHigh.value}°F (${n.decadeRecordHigh.year})` : "") +
        (n.decadeRecordLow ? `, decade min ${n.decadeRecordLow.value}°F (${n.decadeRecordLow.year})` : "")
    )
    .join("\n");
}

export function buildFactsPacket(input: FactsPacketInput): string {
  const parts = [
    `Location: ${input.locationLabel}${input.source ? ` (data: ${input.source})` : ""}`,
    "",
    "Daily data (chronological):",
    buildDataTable(input.days),
    "",
    "Trend stats (precomputed, trust these):",
    buildStatsBlock(input.stats),
  ];
  if (input.alerts && input.alerts.length) {
    parts.push("", "ACTIVE OFFICIAL ALERTS:", ...input.alerts.map((a) => `- ${a.event} (${a.severity})${a.headline ? `: ${a.headline}` : ""}`));
  } else if (input.alerts) {
    parts.push("", "Active official alerts: none");
  }
  if (input.normals && input.normals.length) {
    parts.push("", "Climate context (last 10 years, same dates):", buildNormalsBlock(input.normals));
  }
  if (input.knowledge && input.knowledge.length) {
    parts.push("", "Style and interpretation notes:", ...input.knowledge.map((k) => `[${k.source}] ${k.text}`));
  }
  if (input.question) parts.push("", `User question: ${input.question}`);
  return parts.join("\n");
}
