# Encore AI

**Live music discovery, personalized recommendations and AI-assisted night planning.**

[**Explore Encore →**](https://encoreconcerts.vercel.app/) · [Austin concert guide](https://encoreconcerts.vercel.app/city/austin) · [Technical setup](standalone/README.md)

Encore turns fragmented concert listings into a searchable, personalized event catalog. Users can discover shows, follow artists and venues, save events, export calendar entries and share a venue-centered night plan.

## Product and engineering

| Capability | Implementation |
| --- | --- |
| Event discovery | Ticketmaster, SeatGeek and supported public venue calendars; optional Songkick |
| Personalization | First-party preferences, artist and genre signals, recent feedback and constraint-aware ranking |
| Spotify | OAuth authorization code flow with PKCE; encrypted token storage; Development Mode access restrictions |
| AI assistant | Optional OpenAI Responses API, structured application functions and guided fallback |
| Persistence | PostgreSQL in production; SQLite for local manual accounts |
| MCP | Authorized, read-only concert discovery via Streamable HTTP at `/api/mcp` when configured |
| Testing | TypeScript checks, production build and Playwright integration tests using provider fixtures |

```mermaid
flowchart LR
    A[Event providers and venue calendars] --> B[Normalize and deduplicate]
    B --> C[Event catalog]
    D[First-party preferences and feedback] --> E[Personalized ranking]
    C --> E
    E --> F[Next.js discovery and calendar]
    C --> G[Planner and read-only MCP]
    F --> H[(PostgreSQL)]
    G --> H
```

**Stack:** Next.js, React, TypeScript, Node.js, PostgreSQL, Zod, Playwright, OpenAI, Spotify and MCP SDK.

## Recommendation evaluation

A small chronological replay on 149 labeled candidates across 10 sessions from one account compared the ranking versions:

| Method | Precision@3 | NDCG@10 |
| --- | ---: | ---: |
| Chronological ordering | 0.233 | 0.501 |
| Personalized v1 | 0.567 | 0.658 |
| Personalized v2 | 0.533 | 0.751 |

This is a retrospective single-account result, not evidence of population-wide lift. Spotify listening data is kept out of the standalone model, embedding and Copilot inputs. Feedback affects first-party ranking without automatically retraining a model after each click.

## Local development

Node.js 24:

```sh
cd standalone
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. For provider credentials, PostgreSQL, Spotify callbacks and deployment, see the [technical setup guide](standalone/README.md).

```sh
npm run check
npm run build
npx playwright install chromium
npm test
```

Vercel builds the `standalone/` directory. The root Dockerfile also builds the Next.js app. Keep credentials in environment variables, never in source control.

## Scope and limitations

Live inventory depends on provider availability and market coverage; ticket prices and event details can change. Spotify connection is restricted to approved listeners while the developer app remains in Development Mode. Demo data is fictional. MCP requires a dedicated authorization secret. External integrations need their own credentials.

[Portfolio](https://www.andrewwhitedata.com/ai-concert-copilot) · [GitHub](https://github.com/awhite121)
