# Encore AI

**[Open Encore — live concert discovery](https://encoreconcerts.vercel.app/)**

Browse concerts near you, follow artists and venues, save shows, sync your calendar, and share a night plan. Invited Spotify listeners can also connect their accounts. [Browse this week in Austin](https://encoreconcerts.vercel.app/city/austin).

## Run locally

Use Node.js 24. From the repository root:

```sh
cd standalone
npm ci
npm run dev
```

Open http://localhost:3000. The macOS launcher runs the same app. For API credentials, Spotify configuration, data migration and tests, see the [standalone setup guide](standalone/README.md).

## Deployment

Vercel serves the Next.js application from the `standalone` project directory. The root Dockerfile also builds that app. The previous Streamlit URL displays a link to the live site. Its original implementation is preserved in `app_legacy.py`.
