import { defineConfig, devices } from "@playwright/test";

// Pruebas e2e propias del dashboard (DEF-02). Requiere `npm run build:offline`.
//   npx playwright test --config apps/dashboard/playwright.config.ts
// Capturas: CAPTURAS_DIR (por defecto tmp/capturas-dashboard, ignorado por git).
const PORT = 4174;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: 0,
  reporter: "list",
  outputDir: "../../test-results/dashboard",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node tools/serve-offline.ts out ${PORT}`,
    cwd: "../..",
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
