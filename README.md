# Skyline Trends

A Next.js + React app that detects a visitor's location (by IP, or by US ZIP / international postcode) and uses OpenAI to generate a plain-language weather **trend** summary — is it warming up, cooling down, getting wetter — alongside a chart of the underlying data.

## How it works

1. **Location** — on load, the browser calls the free [ipapi.co](https://ipapi.co/) API directly to guess your location from your IP. You can override this at any time with a manual ZIP/postal code + country.
2. **Weather data**
   - **US locations** (ZIP code) → [National Weather Service](https://www.weather.gov/documentation/services-web-api) (`api.weather.gov`) — free, no key, official US government data. Because NWS doesn't expose a simple historical-observations endpoint, the US trend is the forward-looking **7-day forecast**.
   - **Everywhere else** (postal code + country) → [Open-Meteo](https://open-meteo.com/) — free, no key, global coverage. The trend window is **7 days of recent history + 7 days of forecast**, so you see where the weather has been and where it's headed.
   - Manual postal codes are geocoded to latitude/longitude via the free [Zippopotam.us](https://www.zippopotam.us/) API (supports ~60 countries — see `src/lib/countries.ts`).
3. **AI trend summary**: an agent pipeline (`src/lib/ai/`) turns the data into a short, casual summary. See [AI architecture](#ai-architecture) below.

If `OPENAI_API_KEY` isn't set, the app still works — it shows a locally-generated placeholder summary and a note explaining how to enable real AI summaries, instead of erroring out.

## AI architecture

The app has three layers, and each one works without the next.

| Layer | What it does | Where |
|---|---|---|
| **1. Tool-calling agent** | Precomputes trend stats, then lets the model call tools for **10-year climate normals** (Open-Meteo archive), **official NWS alerts**, and the **knowledge base**. Writes the summary under shared **rules**. | `agent.ts`, `tools.ts`, `rules.ts`, `skills.ts` |
| **2. RAG** | Style guide, interpretation notes, and example narratives in `data/knowledge/*.md`, embedded into `data/rag/index.json`. Falls back to keyword search with no key or index. | `rag.ts`, `npm run rag:build` |
| **3. Fine-tuned narrator** | Optional small open model (LoRA) that writes the final prose from the facts packet, served on any OpenAI-compatible endpoint. | `models.ts`, `finetune/`, `scripts/finetune/` |

Every answer goes through a **verifier** (`verifier.ts`): each temperature, percentage, and amount must match the data or a tool result. If it doesn't, the model gets one corrective retry, and after that the app falls back to a deterministic summary. The UI shows a "numbers checked" badge, active alerts, and which tools were used.

**Skills** (`POST /api/trend` with `skill`):
- `trend` (default): 3-5 sentence trend summary with climate context and alerts.
- `plan`: answers a question like "best day for a long run?" (the "Ask about this week" card).
- `chart`: explains what the chart shows.

**Scripts**
```bash
npm test             # unit tests: stats, verifier, RAG, fallbacks
npm run rag:build    # (re)embed data/knowledge -> data/rag/index.json (also runs before build)
npm run eval         # run data/eval/cases.json through the pipeline and score it
npm run ft:generate  # collect training examples with a teacher model
npm run ft:review    # approve / edit / reject them
npm run ft:export    # write train.jsonl + valid.jsonl
```
See `finetune/README.md` for training and serving the LoRA narrator.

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
| `OPENAI_MODEL` | No | Defaults to `gpt-6-luna` (`gpt-4o-mini` shuts down Jan 14, 2027). |
| `OPENAI_EMBEDDING_MODEL` | No | Defaults to `text-embedding-3-small`, used for RAG. |
| `NARRATOR_BASE_URL` / `NARRATOR_MODEL` / `NARRATOR_API_KEY` | No | Point at your fine-tuned model's OpenAI-compatible server to use it as the narrator. |
| `LOG_NARRATIVES` | No | `true` saves verified summaries to `data/finetune/collected.jsonl` for training (dev only). |
| `TEACHER_MODEL` | No | Model used by `npm run ft:generate`. |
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
    ai/agent.ts                # pipeline: stats -> RAG -> tools -> write -> verify -> fallback
    ai/tools.ts                # climate normals, NWS alerts, knowledge search
    ai/rag.ts                  # embeddings index + keyword fallback
    ai/rules.ts / skills.ts    # guardrails + skill definitions
    ai/verifier.ts             # number + format checks
    ai/facts.ts                # facts packet shared by app and training data
    ai/models.ts               # agent vs. fine-tuned narrator wiring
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
