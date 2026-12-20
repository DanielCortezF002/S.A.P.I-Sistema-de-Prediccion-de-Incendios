import { defineConfig, devices } from "@playwright/test";

// Requiere el export estático: npm run build (o build:offline).
//   npx playwright test -c apps/monitor/playwright.config.ts
const PORT = Number(process.env.MONITOR_E2E_PORT ?? 4175);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure", serviceWorkers: "block", viewport: { width: 1920, height: 1080 } },
  webServer: {
    command: `node tools/serve-offline.ts out ${PORT}`,
    cwd: "../..",
    url: `http://127.0.0.1:${PORT}/monitor/`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
