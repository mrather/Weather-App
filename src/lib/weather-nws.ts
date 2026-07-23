import type { DailyWeather } from "./types";

// NWS requires a descriptive User-Agent with contact info. Override via env
// var in production so the National Weather Service can reach you if there's
// an issue with your traffic.
const USER_AGENT =
  process.env.NWS_USER_AGENT ||
  "SkylineTrendsApp/1.0 (contact: set NWS_USER_AGENT in .env.local)";

function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Fetches a ~7-day forward forecast from the National Weather Service
 * (api.weather.gov) — free, keyless, but US-only. NWS does not expose a
 * simple historical-observations endpoint, so the "trend" here is the
 * forward-looking week rather than past + future.
 */
export async function fetchNwsForecast(
  latitude: number,
  longitude: number
): Promise<{ days: DailyWeather[]; city?: string; region?: string }> {
  const headers = { "User-Agent": USER_AGENT, Accept: "application/geo+json" };

  const pointRes = await fetch(
    `https://api.weather.gov/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`,
    { headers, cache: "no-store" }
  );
  if (!pointRes.ok) {
    throw new Error(
      "The National Weather Service couldn't resolve a forecast grid for this location."
    );
  }
  const point = await pointRes.json();
  const forecastUrl: string | undefined = point.properties?.forecast;
  const city = point.properties?.relativeLocation?.properties?.city;
  const region = point.properties?.relativeLocation?.properties?.state;
  if (!forecastUrl) {
    throw new Error("No NWS forecast endpoint returned for this location.");
  }

  const forecastRes = await fetch(forecastUrl, { headers, cache: "no-store" });
  if (!forecastRes.ok) {
    throw new Error("The National Weather Service forecast request failed.");
  }
  const forecast = await forecastRes.json();
  const periods: Array<{
    startTime: string;
    isDaytime: boolean;
    temperature: number;
    probabilityOfPrecipitation?: { value: number | null };
    shortForecast?: string;
  }> = forecast.properties?.periods ?? [];

  const byDate = new Map<
    string,
    { high?: number; low?: number; pop?: number; summary?: string }
  >();

  for (const period of periods) {
    const key = dateKey(period.startTime);
    const entry = byDate.get(key) ?? {};
    const pop = period.probabilityOfPrecipitation?.value ?? undefined;
    if (period.isDaytime) {
      entry.high = period.temperature;
      entry.summary = entry.summary ?? period.shortForecast;
    } else {
      entry.low = period.temperature;
      entry.summary = entry.summary ?? period.shortForecast;
    }
    if (pop !== undefined && (entry.pop === undefined || pop > entry.pop)) {
      entry.pop = pop;
    }
    byDate.set(key, entry);
  }

  const days: DailyWeather[] = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v], idx) => ({
      date,
      label:
        idx === 0
          ? "Today"
          : new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
              weekday: "short",
            }),
      tempHigh: v.high ?? null,
      tempLow: v.low ?? null,
      precipitationChance: v.pop ?? null,
      precipitationAmount: null,
      isForecast: true,
      summary: v.summary,
    }));

  return { days, city, region };
}
