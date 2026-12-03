import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const origin = "http://127.0.0.1:3199";
const fixtureDb = join(mkdtempSync(join(tmpdir(), "encore-browser-")), "fixture.sqlite");
export default defineConfig({
  testDir: "tests",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: origin, launchOptions: { executablePath: process.env.ENCORE_TEST_BROWSER || undefined }, trace: "retain-on-failure" },
  webServer: {
    command: "next dev --hostname 127.0.0.1 --port 3199",
    url: origin,
    timeout: 40000,
    env: {
      NODE_OPTIONS: "--import=" + join(process.cwd(), "tests/provider-fixture.mjs"),
      ENCORE_LOCAL_DB: fixtureDb,
      TICKETMASTER_API_KEY: "fixture-" + fixtureDb.split("/").at(-2),
      SEATGEEK_CLIENT_ID: "fixture-" + fixtureDb.split("/").at(-2),
      GOOGLE_MAPS_API_KEY: "fixture-only",
      OPENAI_API_KEY: "fixture-only",
      ENCORE_SECRET: "fixture-only-spotify-secret-at-least-32-characters",
      SPOTIFY_CLIENT_ID: "fixture-spotify",
      SPOTIFY_REDIRECT_URI: origin + "/api/spotify/callback",
    },
  },
});
