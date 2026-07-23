import OpenAI from "openai";
import type { DailyWeather, TrendResponse } from "./types";

function buildDataTable(days: DailyWeather[]): string {
  return days
    .map((d) => {
      const tag = d.isForecast ? "forecast" : "observed";
      const high = d.tempHigh ?? "?";
      const low = d.tempLow ?? "?";
      const precip =
        d.precipitationChance != null
          ? `${d.precipitationChance}% chance`
          : d.precipitationAmount != null
            ? `${d.precipitationAmount}in`
            : "n/a";
      return `${d.date} (${d.label}, ${tag}): high ${high}°F / low ${low}°F, precipitation ${precip}${d.summary ? `, conditions: ${d.summary}` : ""}`;
    })
    .join("\n");
}

/**
 * Sends the normalized weather data to OpenAI and asks for a short,
 * conversational trend summary. Falls back to a locally-generated summary
 * (no AI) if OPENAI_API_KEY isn't configured, so the app stays usable
 * before you've added a key.
 */
export async function generateTrendNarrative(
  locationLabel: string,
  days: DailyWeather[]
): Promise<TrendResponse> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return {
      narrative: fallbackNarrative(locationLabel, days),
      degraded: true,
    };
  }

  const client = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const table = buildDataTable(days);

  const completion = await client.chat.completions.create({
    model,
    temperature: 0.6,
    max_tokens: 220,
    messages: [
      {
        role: "system",
        content:
          "You are a friendly weather analyst. Given a table of daily high/low temperatures and precipitation for a location, write a concise, conversational 3-5 sentence trend summary. Call out whether temperatures are rising, falling, or steady; whether rain/snow chances are increasing; and any notable swings. Do not repeat the raw numbers for every day — synthesize the pattern. No markdown headers, no bullet lists, plain prose only.",
      },
      {
        role: "user",
        content: `Location: ${locationLabel}\n\nDaily data (chronological, some rows may be recent history and some may be forecast):\n${table}`,
      },
    ],
  });

  const narrative =
    completion.choices[0]?.message?.content?.trim() ||
    fallbackNarrative(locationLabel, days);

  return { narrative, degraded: false };
}

function fallbackNarrative(locationLabel: string, days: DailyWeather[]): string {
  const forecastDays = days.filter((d) => d.isForecast && d.tempHigh != null);
  if (forecastDays.length === 0) {
    return `No AI trend summary is available yet for ${locationLabel} — add an OPENAI_API_KEY in your .env.local file to enable AI-generated insights. In the meantime, check the chart above for the raw temperature and precipitation trend.`;
  }
  const first = forecastDays[0];
  const last = forecastDays[forecastDays.length - 1];
  const direction =
    (last.tempHigh ?? 0) > (first.tempHigh ?? 0)
      ? "warming"
      : (last.tempHigh ?? 0) < (first.tempHigh ?? 0)
        ? "cooling"
        : "holding steady";
  return `AI summaries are disabled until you add an OPENAI_API_KEY (see README). As a placeholder: highs in ${locationLabel} look to be ${direction} over the next several days, moving from about ${first.tempHigh}°F toward ${last.tempHigh}°F.`;
}
