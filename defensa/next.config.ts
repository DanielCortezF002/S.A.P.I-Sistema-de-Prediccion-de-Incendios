import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";

/** SHA de lo que se compila: se pasa por SAPI_BUILD_SHA (clon sin .git) o se lee del repositorio. */
function sha(): string {
  if (process.env.SAPI_BUILD_SHA) return process.env.SAPI_BUILD_SHA;
  try {
    const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8" }).trim();
    return git("rev-parse", "HEAD") + (git("status", "--porcelain", "--", "app", "apps", "data", "shared", "public") ? "+cambios-locales" : "");
  } catch {
    return "desconocido";
  }
}

// Export estático puro: sin servidor, sin rutas API, sin optimización de
// imágenes en servidor. El resultado (`out/`) se sirve desde cualquier
// servidor estático (Vercel preview o tools/serve-offline.*).
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SAPI_SHA: sha() },
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
