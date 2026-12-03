"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { LocationForm, type LocationInput } from "@/components/LocationForm";
import { WeatherChart } from "@/components/WeatherChart";
import { TrendCard } from "@/components/TrendCard";
import { AskCard } from "@/components/AskCard";
import type { WeatherResponse, TrendResponse } from "@/lib/types";

export default function Home() {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLocate(input: LocationInput) {
    setError(null);
    setWeather(null);
    setTrend(null);
    setLoadingWeather(true);

    if (input.city) {
      setLocationLabel(
        [input.city, input.region || input.countryCode].filter(Boolean).join(", ")
      );
    }

    try {
      const res = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load weather data.");

      const weatherData = data as WeatherResponse;
      setWeather(weatherData);
      const label = [
        weatherData.location.city,
        weatherData.location.region || weatherData.location.countryName,
      ]
        .filter(Boolean)
        .join(", ");
      setLocationLabel(label || weatherData.location.countryName);
      setLoadingWeather(false);

      await fetchTrend(weatherData, label || weatherData.location.countryName);
    } catch (err) {
      setLoadingWeather(false);
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  async function fetchTrend(weatherData: WeatherResponse, label: string) {
    setLoadingTrend(true);
    try {
      const res = await fetch("/api/trend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          days: weatherData.days,
          locationLabel: label,
          source: weatherData.source,
          location: {
            latitude: weatherData.location.latitude,
            longitude: weatherData.location.longitude,
            countryCode: weatherData.location.countryCode,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate trend summary.");
      setTrend(data as TrendResponse);
    } catch (err) {
      setTrend({
        narrative:
          err instanceof Error
            ? `Couldn't generate an AI summary: ${err.message}`
            : "Couldn't generate an AI summary.",
        degraded: true,
      });
    } finally {
      setLoadingTrend(false);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <header className="flex items-center gap-3 mb-8">
          <div className="rounded-2xl bg-accent text-white p-2.5">
            <Logo className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold leading-tight">
              Skyline Trends
            </h1>
            <p className="text-sm text-foreground-muted">
              AI-powered weather trend insights, anywhere
            </p>
          </div>
        </header>

        <div className="flex flex-col gap-5">
          <LocationForm
            onLocate={handleLocate}
            detectedLabel={locationLabel}
            busy={loadingWeather}
          />

          {error && (
            <div className="card p-5 border-danger/30 flex items-start gap-2.5 animate-fade-up">
              <AlertCircle size={18} className="text-danger shrink-0 mt-0.5" />
              <p className="text-sm text-foreground">{error}</p>
            </div>
          )}

          {loadingWeather && !weather && (
            <div className="card p-6 animate-fade-up">
              <div className="h-72 rounded-xl bg-border/60 animate-pulse-soft" />
            </div>
          )}

          {weather && (
            <>
              <WeatherChart days={weather.days} />
              <TrendCard
                narrative={trend?.narrative ?? null}
                loading={loadingTrend}
                degraded={trend?.degraded}
                verified={trend?.verified}
                toolsUsed={trend?.toolsUsed}
                alerts={trend?.alerts}
              />
              {trend && !trend.degraded && locationLabel && (
                <AskCard weather={weather} locationLabel={locationLabel} />
              )}
              <p className="text-center text-xs text-foreground-muted">
                Weather data via{" "}
                {weather.source === "NWS" ? (
                  <a
                    href="https://www.weather.gov/documentation/services-web-api"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-accent"
                  >
                    National Weather Service
                  </a>
                ) : (
                  <a
                    href="https://open-meteo.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-accent"
                  >
                    Open-Meteo
                  </a>
                )}
                . Climate context via Open-Meteo archive. Summaries are AI-generated and number-checked against this data.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
