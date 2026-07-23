export type LocationInfo = {
  postalCode: string;
  countryCode: string; // ISO 3166-1 alpha-2
  countryName: string;
  city?: string;
  region?: string;
  latitude: number;
  longitude: number;
  source: "ip" | "manual";
};

export type DailyWeather = {
  date: string; // ISO date (YYYY-MM-DD)
  label: string; // short display label, e.g. "Mon" or "Today"
  tempHigh: number | null; // °F
  tempLow: number | null; // °F
  precipitationChance: number | null; // % (0-100), when available
  precipitationAmount: number | null; // inches
  isForecast: boolean; // false = observed/historical, true = forecast
  summary?: string; // short conditions text, forecast days only
};

export type WeatherResponse = {
  location: {
    city?: string;
    region?: string;
    countryName: string;
    countryCode: string;
    latitude: number;
    longitude: number;
  };
  source: "NWS" | "Open-Meteo";
  days: DailyWeather[];
};

export type TrendResponse = {
  narrative: string;
  degraded?: boolean; // true if returned without a real OpenAI call (no key configured)
};
