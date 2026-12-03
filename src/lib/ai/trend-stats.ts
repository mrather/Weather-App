import type { DailyWeather } from "../types";

/**
 * Deterministic trend math. The model gets these numbers precomputed so it
 * doesn't do arithmetic (where LLMs are weakest) and the verifier can treat
 * them as ground truth.
 */
export type TrendStats = {
  forecastDays: number;
  observedDays: number;
  highDirection: "warming" | "cooling" | "steady" | "unknown";
  highSlopePerDay: number | null; // °F per day, linear fit over forecast highs
  firstForecastHigh: number | null;
  lastForecastHigh: number | null;
  highChange: number | null; // last - first forecast high
  warmestDay: { date: string; label: string; high: number } | null;
  coldestNight: { date: string; label: string; low: number } | null;
  biggestSwing: { from: string; to: string; delta: number } | null; // day-to-day change in highs
  wettestDay: { date: string; label: string; chance: number | null; amount: number | null } | null;
  wetDays: number; // days with >=50% chance or >=0.1in
  avgObservedHigh: number | null;
  avgForecastHigh: number | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return round1(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function slope(values: number[]): number | null {
  if (values.length < 2) return null;
  const n = values.length;
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - xMean) * (y - yMean);
    den += (x - xMean) ** 2;
  });
  return den === 0 ? 0 : round1(num / den);
}

export function computeTrendStats(days: DailyWeather[]): TrendStats {
  const forecast = days.filter((d) => d.isForecast);
  const observed = days.filter((d) => !d.isForecast);
  const fHighs = forecast.filter((d) => d.tempHigh != null) as (DailyWeather & { tempHigh: number })[];

  const s = slope(fHighs.map((d) => d.tempHigh));
  const highDirection: TrendStats["highDirection"] =
    s == null ? "unknown" : s >= 1 ? "warming" : s <= -1 ? "cooling" : "steady";

  const withHigh = days.filter((d) => d.tempHigh != null) as (DailyWeather & { tempHigh: number })[];
  const withLow = days.filter((d) => d.tempLow != null) as (DailyWeather & { tempLow: number })[];

  const warmest = withHigh.reduce<(typeof withHigh)[number] | null>(
    (best, d) => (best == null || d.tempHigh > best.tempHigh ? d : best),
    null
  );
  const coldest = withLow.reduce<(typeof withLow)[number] | null>(
    (best, d) => (best == null || d.tempLow < best.tempLow ? d : best),
    null
  );

  let biggestSwing: TrendStats["biggestSwing"] = null;
  for (let i = 1; i < withHigh.length; i++) {
    const delta = round1(withHigh[i].tempHigh - withHigh[i - 1].tempHigh);
    if (biggestSwing == null || Math.abs(delta) > Math.abs(biggestSwing.delta)) {
      biggestSwing = { from: withHigh[i - 1].label, to: withHigh[i].label, delta };
    }
  }

  const wetScore = (d: DailyWeather) =>
    d.precipitationChance ?? (d.precipitationAmount != null ? d.precipitationAmount * 100 : -1);
  const wettest = days.reduce<DailyWeather | null>(
    (best, d) => (wetScore(d) > (best ? wetScore(best) : -1) ? d : best),
    null
  );

  const wetDays = days.filter(
    (d) => (d.precipitationChance ?? 0) >= 50 || (d.precipitationAmount ?? 0) >= 0.1
  ).length;

  const first = fHighs[0]?.tempHigh ?? null;
  const last = fHighs[fHighs.length - 1]?.tempHigh ?? null;

  return {
    forecastDays: forecast.length,
    observedDays: observed.length,
    highDirection,
    highSlopePerDay: s,
    firstForecastHigh: first,
    lastForecastHigh: last,
    highChange: first != null && last != null ? round1(last - first) : null,
    warmestDay: warmest ? { date: warmest.date, label: warmest.label, high: warmest.tempHigh } : null,
    coldestNight: coldest ? { date: coldest.date, label: coldest.label, low: coldest.tempLow } : null,
    biggestSwing,
    wettestDay:
      wettest && wetScore(wettest) > 0
        ? {
            date: wettest.date,
            label: wettest.label,
            chance: wettest.precipitationChance,
            amount: wettest.precipitationAmount,
          }
        : null,
    wetDays,
    avgObservedHigh: avg(observed.filter((d) => d.tempHigh != null).map((d) => d.tempHigh as number)),
    avgForecastHigh: avg(fHighs.map((d) => d.tempHigh)),
  };
}
