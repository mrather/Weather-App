# Skyline Trends

A Next.js + React app that detects a visitor's location (by IP, or by US ZIP / international postcode) and uses OpenAI to generate a plain-language weather **trend** summary — is it warming up, cooling down, getting wetter — alongside a chart of the underlying data.

## How it works

1. **Location** — on load, the browser calls the free [ipapi.co](https://ipapi.co/) API directly to guess your location from your IP. You can override this at any time with a manual ZIP/postal code + country.
2. **Weather data**
   - **US locations** (ZIP code) → [National Weather Service](https://www.weather.gov/documentation/services-web-api) (`api.weather.gov`) — free, no key, official US government data. Because NWS doesn't expose a simple historical-observations endpoint, the US trend is the forward-looking **7-day forecast**.
   - **Everywhere else** (postal code + country) → [Open-Meteo](https://open-meteo.com/) — free, no key, global coverage. The trend window is **7 days of recent history + 7 days of forecast**, so you see where the weather has been and where it's headed.
   - Manual postal codes are geocoded to latitude/longitude via the free [Zippopotam.us](https://www.zippopotam.us/) API (supports ~60 countries — see `src/lib/countries.ts`).
3. **AI trend summary** — the normalized daily data is sent to OpenAI (`gpt-4o-mini` by default) with a prompt asking for a short, conversational summary of the trend (warming/cooling, rain chances rising/falling, notable swings).

If `OPENAI_API_KEY` isn't set, the app still works — it shows a locally-generated placeholder summary and a note explaining how to enable real AI summaries, instead of erroring out.

## Getting started

```bash
npm install
cp .env.example .env.local
# edit .env.local and add your OpenAI key
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables (`.env.local`)

| Variable | Required | Notes |
|---|---|---|
| `OPENAI_API_KEY` | For AI summaries | Get one at [platform.openai.com/api-keys](https://platform.openai.com/api-keys). Without it, the app falls back to a placeholder summary. |
| `OPENAI_MODEL` | No | Defaults to `gpt-4o-mini`. Any OpenAI chat-completions model works. |
| `NWS_USER_AGENT` | Recommended for production | The National Weather Service asks API consumers to identify themselves, e.g. `MyApp/1.0 (contact: you@example.com)`. |

## Project structure

```
src/
  app/
    page.tsx                 # main UI — orchestrates location -> weather -> AI trend
    api/weather/route.ts     # geocodes + fetches NWS or Open-Meteo data
    api/trend/route.ts       # calls OpenAI to summarize the trend
  components/
    LocationForm.tsx         # IP auto-detect + manual ZIP/postcode override
    WeatherChart.tsx         # Recharts chart of highs/lows/precipitation
    TrendCard.tsx            # AI narrative + setup notice
    Logo.tsx
  lib/
    geocode.ts                # Zippopotam.us postal-code -> lat/lon
    weather-nws.ts             # National Weather Service integration (US)
    weather-openmeteo.ts       # Open-Meteo integration (international)
    openai.ts                  # OpenAI call + graceful no-key fallback
    countries.ts                # countries supported for manual postcode entry
    types.ts
```

## Notes & known limitations

- **US vs. international trend windows differ.** NWS (US) gives a 7-day-forward forecast trend; Open-Meteo (international) gives 7-days-back + 7-days-forward. This was a deliberate tradeoff to use NWS specifically for US data as requested, since NWS doesn't offer a simple historical endpoint.
- **UK, Canadian (and similar) postcodes** are normalized to their outward/FSA code (e.g. `SW1A 1AA` → `SW1A`) before geocoding, since Zippopotam.us only indexes at that granularity for those countries.
- **IP geolocation accuracy** depends on the visitor's ISP/VPN — it's an approximation, which is why manual override is always available.
- Not all countries have postal-code lookup support. `src/lib/countries.ts` lists the ~60 countries Zippopotam.us covers; that's the manual-entry dropdown.
- This app makes outbound calls to `ipapi.co`, `api.weather.gov`, `api.open-meteo.com`, `api.zippopotam.us`, and `api.openai.com`. All are free/keyless except OpenAI.

## Deploying

Works on any Next.js host (Vercel, etc.). Just set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL` / `NWS_USER_AGENT`) as environment variables on your host.
