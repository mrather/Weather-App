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

export type WeatherAlert = {
  event: string;
  severity: string;
  headline?: string;
  expires?: string;
  url?: string;
};

export type TrendRequestLocation = {
  latitude: number;
  longitude: number;
  countryCode: string;
};

export type TrendResponse = {
  narrative: string;
  degraded?: boolean; // true if returned without a real model call (no key configured, or fallback)
  verified?: boolean; // true if every number in the narrative was checked against the data
  skill?: string; // which skill produced the narrative
  toolsUsed?: string[]; // tools the agent called (climate normals, alerts, knowledge search, ...)
  alerts?: WeatherAlert[]; // active official alerts surfaced to the UI
  model?: string; // model that wrote the final narrative
};
