import { defineConfig, devices } from "@playwright/test";

// Requiere el export estático: npm run build:offline (o npm run build).
// Dos proyectos, cada uno con su servidor estático sobre out/:
//   base      → tests/e2e            (puerto 4173, dueño Release)
//   dashboard → apps/dashboard/e2e   (puerto 4174, dueño DEF-02)
// Si apps/dashboard/e2e aún no existe en la rama, ese proyecto no aporta pruebas.
const BASE_PORT = 4173;
const DASHBOARD_PORT = 4174;

export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "base",
      testDir: "tests/e2e",
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${BASE_PORT}` },
    },
    {
      name: "dashboard",
      testDir: "apps/dashboard/e2e",
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${DASHBOARD_PORT}` },
    },
    {
      name: "monitor",
      testDir: "apps/monitor/e2e",
      use: { ...devices["Desktop Chrome"], baseURL: `http://127.0.0.1:${BASE_PORT}` },
    },
  ],
  webServer: [
    {
      command: `node tools/serve-offline.ts out ${BASE_PORT}`,
      url: `http://127.0.0.1:${BASE_PORT}/`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `node tools/serve-offline.ts out ${DASHBOARD_PORT}`,
      url: `http://127.0.0.1:${DASHBOARD_PORT}/`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
