import type { DailyWeather } from "./types";

/**
 * Fetches a 7-day-past + 7-day-forward trend window from Open-Meteo
 * (open-meteo.com) — free, keyless, and global. Used for all non-US
 * locations since the National Weather Service only covers the US.
 */
export async function fetchOpenMeteoTrend(
  latitude: number,
  longitude: number
): Promise<DailyWeather[]> {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
    temperature_unit: "fahrenheit",
    precipitation_unit: "inch",
    timezone: "auto",
    past_days: "7",
    forecast_days: "7",
  });

  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error("Open-Meteo weather request failed for this location.");
  }
  const data = await res.json();
  const daily = data.daily;
  if (!daily?.time) {
    throw new Error("Open-Meteo returned no daily forecast data.");
  }

  const today = new Date().toISOString().slice(0, 10);

  const days: DailyWeather[] = daily.time.map((date: string, i: number) => {
    const isForecast = date >= today;
    return {
      date,
      label:
        date === today
          ? "Today"
          : new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
              weekday: "short",
            }),
      tempHigh: daily.temperature_2m_max?.[i] ?? null,
      tempLow: daily.temperature_2m_min?.[i] ?? null,
      precipitationChance: daily.precipitation_probability_max?.[i] ?? null,
      precipitationAmount: daily.precipitation_sum?.[i] ?? null,
      isForecast,
    };
  });

  return days;
}
