import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Pruebas propias del dashboard (DEF-02). Ejecutar:
//   npx vitest run --config apps/dashboard/vitest.config.ts
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r("../.."),
  resolve: {
    alias: {
      "@dashboard": r("."),
      "@shared": r("../../shared"),
      "@data": r("../../data"),
    },
  },
  test: {
    include: ["apps/dashboard/test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
