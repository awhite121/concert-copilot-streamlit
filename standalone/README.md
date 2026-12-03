# Encore AI standalone

The Next.js app runs independently of the Streamlit app at the repository root. The production Vercel project is **encore-ai**. Discover checks billed performers against the connected listener’s top Spotify artists in the browser. Encore favorites and feedback supply additional personal picks. Browse by date opens the full filtered catalog.

## Run locally

Use Node.js 24. Run the following from this directory.

```sh
npm ci
cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1
```

Visit http://127.0.0.1:3000. Demo uses a fictional catalog and stores its activity in the current browser. A local SQLite file under `.encore/` holds manual account data when no PostgreSQL URL is set. The Vercel app requires PostgreSQL for durable history and Spotify. Preview and production resources should use separate databases.

## Integration settings

| Setting | Role |
| --- | --- |
| `DATABASE_URL` | Pooled PostgreSQL URL. The app creates its document table on first use. |
| `ENCORE_SECRET` | Stable random secret for Spotify token encryption and account identity. Store it securely before migration. Regenerating it changes account identifiers. |
| `SPOTIFY_CLIENT_ID` | App registration ID from Spotify for Developers. |
| `SPOTIFY_REDIRECT_URI` | Exact, registered callback for this deployment, such as `https://encore-concerts-five.vercel.app/api/spotify/callback`. Register loopback separately for local testing. |
| `TICKETMASTER_API_KEY` | Live event and artist discovery. |
| `SEATGEEK_CLIENT_ID`, `SEATGEEK_CLIENT_SECRET` | SeatGeek discovery and published listing prices. Key requirements depend on your SeatGeek app. |
| `SONGKICK_API_KEY` | Optional Songkick event listings in supported metro areas. |
| `YELP_API_KEY`, `OPENWEATHER_API_KEY` | Optional nearby-place fallback and short-horizon venue forecasts in the planner. |
| `GOOGLE_MAPS_API_KEY` | Server-side Places API (New) and Routes API. Without it Encore returns a venue-centered itinerary. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional Responses API Copilot. Guided mode uses the same app functions if the model is unavailable. |

Spotify uses the authorization code flow with PKCE and requests `user-top-read`. The app stores encrypted tokens server-side. It displays listening taste in Profile. Encore preferences and actions drive standalone ranking, and Spotify listening data stays out of model, embedding, and Copilot inputs. The existing Spotify developer app is in Development Mode.

Vercel deployments should upload this directory only. Use `vercel deploy --target preview` for staging and `vercel deploy --prod` to update the verified public alias. Preserve the registered Streamlit callback when adding a new Encore callback. A release can be rolled back by restoring the previous Vercel production deployment. Streamlit continues to serve its own code and database independently.

## Legacy implementation and migration

The legacy sidebar calls `cached_event_search` and `search_all_sources` with market, dates, radius and optional Spotify-derived targets. Ticketmaster and SeatGeek responses are normalized, deduplicated and merged before `rank_events_v6` computes artist, genre, time, catalog, popularity and price features for the cards. The Python code also contains a Songkick adapter, disabled in the traced recommendation path. Spotify uses Spotipy and stores tokens in Streamlit session state and local Spotipy cache. Spotify refresh occurs before reusing expired tokens. The standalone app has an explicit disconnect action.

Legacy Want, Maybe and Not for me actions replace a user/event preference in SQLite. They affect hidden and shortlist views immediately and provide labels for later training. They do not retrain or update XGBoost at click time. The old Copilot enriches candidates with provider place/route/weather facts where configured, adds listening context, and generates narrative through a Python LLM client or a structured fallback. The deployed Streamlit interface identified an active feedback model trained on 507 ratings. The local loader considers configured, fallback and promoted history bundles. When no eligible artifact loads, the legacy app uses its baseline. Local XGBoost inputs include Spotify-derived affinity, durability, popularity and embedding signals. The standalone uses the auditable `encore-baseline-v1` and keeps the original artifacts in the private backup for review.

Use a SQLite backup snapshot as the importer source. Dry run by default, including per-owner counts, unmapped rows and any unsupported event. The original SQLite is the archive for impressions, raw training features, original labels, LLM logs and any cloud-only records that must be exported separately. The importer keeps the timestamp and equivalent rating for each eligible first-party preference. Duplicate runs preserve later standalone changes and reconcile the same rows by stable import reference.

```sh
node scripts/import-legacy.mjs --source /absolute/path/to/feedback.sqlite
```

After the same owner connects Spotify on Encore, supply the target database URL and its matching Encore secret through the shell’s protected environment. Add `--match-connected` to dry-run using exact matches against verified, connected accounts. An operator can also supply a private `--mapping` JSON object from legacy user IDs to independently verified Spotify IDs. Use `--apply` only after checking the reconciliation. Run the dry run again after migration. Keep the snapshot and mapping outside the deployment and version control.

## Verification

```sh
npm run check
npm run build
npx playwright install chromium
npm test
```

The integration tests use local SQLite and recorded-shape provider fixtures. They cover mobile and desktop discovery, city switching, genres, save and reload, calendar export, undo, attendance, session isolation, positive and negative ranking signals, provider failure and partial results, missing prices, reschedule status, the OpenAI tool exchange, and planner routes. Live checks require a separate browser pass with real credentials. The external Encore MCP endpoint and offline learned-ranker evaluation are separate from the standalone release.

### Offline personalization replay

`node scripts/evaluate-legacy.mjs --source /absolute/path/to/feedback.sqlite` runs the current ranker and the chronological baseline on the same testing candidates. The replay uses a time split at July 1, 2026, excludes repeated listings and nearby dates for the same artist and venue, and uses direct labels with catalog artist and genre fields. The reconciled backup yielded 10 eligible sessions and 149 candidates from one person. Precision@3 was 0.567 with personalization and 0.233 with chronology. NDCG@10 was 0.658 and 0.501 respectively. This retrospective estimate applies only to labeled items for this person. It does not measure performance across users or against the legacy XGBoost artifact.

### External Encore MCP

`POST /api/mcp` is a stateless Streamable HTTP endpoint for authorized clients. When `ENCORE_MCP_TOKEN` is configured, send it as an `Authorization: Bearer` header. Use a dedicated random value and store it as a sensitive deployment secret. The endpoint exposes public search options, concerts, event details and city comparison. It shares the on-site catalog and validation, and it has a persistent request limit. It exposes no personal data or write tools.

### Artwork

`public/encore-live.jpg` was generated with the built-in imagegen tool and saved as an optimized JPEG. Prompt: “Original photorealistic editorial still for a premium concert discovery app, landscape 3:2. View from within a packed outdoor concert audience, at night, silhouettes of hands and heads, amber-gold spotlights through haze, a small indistinct artist center stage in distance, deep near-black shadow areas, not neon, high contrast film grain, immersive and expansive. No lettering, no branding, no readable signage. Intended as a background with separate interface text.”

### Concert cards, calendar, and ranking

Cards prefer event photos, followed by the provider’s headliner photos, then a selection of original illustrative concert imagery. When multiple photos are available the card includes gallery controls. The card links to the exact Spotify artist when the listing supplies a verified link, and otherwise opens a Spotify search for its headliner. Calendar date cells show up to two concert titles, with the remaining events in the agenda. The Calendar also has a separate view for the current Discover results. The AI Assistant is available in the main navigation.

The evaluated scoring version, `encore-personal-v2`, normalizes genre evidence, gives artist matches more influence, distinguishes saved and attended shows from Maybe feedback, ignores date-only passes for taste, and decays older feedback. Featured picks have room for a close match from another genre. Using the same 10-session, 149-candidate replay described above, v2 produced NDCG@10 of 0.751 versus 0.658 for v1. Precision@3 was 0.533 versus 0.567. This is a small, single-account retrospective sample.

For near-term U.S. shows, the planner can use National Weather Service hourly forecasts without an API key. OpenWeather remains supported when its key is configured. The separate Songkick catalog requires an approved provider credential.

`public/encore-artwork.jpg` was generated with built-in imagegen as a 3×2 set of six generic, photorealistic live-music scenes. The prompt used rock, electronic, acoustic, pop, jazz, and indie settings with distinct lighting and no identifiable performers, lettering or trademarks.


## Austin MVP release

Browse live shows opens the catalog immediately. Austin also includes upcoming listings from Antone’s and Mohawk’s published calendars and The Saxon Pub’s public events API. Local venue listings can be filtered in Discover. The venue pilot includes identifiable rooms and dates from the published pages. Listings without a confirmed venue are skipped. Venue reads are cached for 30 minutes. The Saxon feed reads up to 150 events per search. Antone’s and Mohawk contribute from their upcoming calendar pages.

Cross-provider matching uses venue, city, region, local date, local time and billing. An event keeps its original provider IDs in the listings collection so feedback saved under a secondary listing is recognized. The v2.1 ranking change treats distance, cost and scheduling passes as constraints. An artist-specific pass affects artist affinity.

Building a night plan prepares a signed snapshot. Choosing **Share night plan** publishes the public stops and times under an unlisted link. Recipients can open it without signing in. The public snapshot omits the departure leg, starting address, budget, account and listening profile. Timings and venue details reflect the itinerary when shared.
