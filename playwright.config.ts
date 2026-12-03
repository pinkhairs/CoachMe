import { defineConfig } from "@playwright/test";

const db = process.env.COACH_TEST_DATABASE_URL;
export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: "http://127.0.0.1:4174",
    viewport: { width: 390, height: 844 },
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : undefined,
  },
  webServer: [
    {
      command: "pnpm --filter @coachme/web exec vite --host 127.0.0.1 --port 4174 --strictPort",
      url: "http://127.0.0.1:4174",
    },
    ...(db ? [{
      command: "pnpm --filter @coachme/api start",
      url: "http://127.0.0.1:3001/health",
      env: { DATABASE_URL: db, COACH_ALLOW_REGISTRATION: "true", COACH_INSECURE_LOCAL_COOKIE: "true", PORT: "3001", HOST: "127.0.0.1" },
    }] : []),
  ],
});
