import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// `npm test` incluye las pruebas de la base (tests/unit) y las del dashboard
// (apps/dashboard/test, dueño DEF-02). Si apps/dashboard/test aún no existe en
// la rama, el patrón simplemente no encuentra archivos.
export default defineConfig({
  resolve: {
    alias: {
      "@presentacion": r("./apps/presentacion"),
      "@dashboard": r("./apps/dashboard"),
      "@shared": r("./shared"),
      "@data": r("./data"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "apps/dashboard/test/**/*.test.{ts,tsx}", "apps/monitor/test/**/*.test.ts"],
    environment: "node",
  },
});
