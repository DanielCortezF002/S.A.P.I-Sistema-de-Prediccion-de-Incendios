/**
 * FULLSTACK-04: capa de integración local (mismo origen) entre el export
 * estático Next.js y el backend Spring Boot real.
 *
 * Por qué existe: el backend acreditado no emite cabeceras CORS, así que el
 * navegador no puede leer sus respuestas desde otro origen. Este servidor
 * SOLO-LOOPBACK sirve `out/` y reenvía dos rutas GET autorizadas al backend:
 *   GET /health              -> {backend}/health
 *   GET /api/v1/ranking[?…]  -> {backend}/api/v1/ranking[?…]
 * Nada más se proxifica; el destino debe ser loopback (127.0.0.1/localhost).
 * Sin secretos: la URL del backend llega por entorno, nunca al bundle como
 * credencial (el bundle solo conoce este origen local).
 *
 *   node tools/integration/serve-connected.ts [out] [puerto=4173]
 *   SAPI_BACKEND_PROXY_URL=http://127.0.0.1:18080 (defecto)
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".geojson": "application/geo+json",
};

export function backendBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.SAPI_BACKEND_PROXY_URL ?? "").trim() || "http://127.0.0.1:18080";
  const url = new URL(raw);
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "::1";
  if (!loopback || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new Error(`Destino no autorizado para el proxy: ${raw} (solo loopback http/https)`);
  }
  return url.toString().replace(/\/$/, "");
}

export function startConnectedServer(dir: string, port: number, backend: string) {
  const root = resolve(dir);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const isHealth = url.pathname === "/health";
    const isRanking = url.pathname === "/api/v1/ranking";
    if (isHealth || isRanking) {
      if (req.method !== "GET") {
        res.writeHead(405, { "Content-Type": "application/json" }).end(JSON.stringify({ status: "error", error_type: "invalid_request", message: "Solo GET está autorizado en la capa de integración." }));
        return;
      }
      try {
        const target = `${backend}${url.pathname}${url.search}`;
        const upstream = await fetch(target, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(90_000) });
        const body = await upstream.text();
        res.writeHead(upstream.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(body);
      } catch {
        res
          .writeHead(502, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
          .end(JSON.stringify({ status: "error", error_type: "upstream_unavailable", message: "La capa de integración no pudo contactar el backend local." }));
      }
      return;
    }

    let path = decodeURIComponent(url.pathname);
    const target = normalize(join(root, path));
    if (target !== root && !target.startsWith(root + sep)) {
      res.writeHead(403).end("prohibido");
      return;
    }
    let file = target;
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith("/")) {
        res.writeHead(308, { Location: path + "/" + url.search }).end();
        return;
      }
      file = join(file, "index.html");
    } else if (!existsSync(file) && existsSync(file + ".html")) {
      file += ".html";
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "Content-Type": TYPES[".html"] as string }).end("no encontrado");
      return;
    }
    path = file;
    res.writeHead(200, {
      "Content-Type": TYPES[extname(path).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    createReadStream(path).pipe(res);
  });
  server.listen(port, "127.0.0.1");
  return server;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/integration/serve-connected.ts")) {
  const dir = process.argv[2] ?? "out";
  const port = Number(process.argv[3] ?? 4173);
  if (!existsSync(join(dir, "index.html"))) {
    console.error(`No existe ${dir}/index.html: ejecuta primero el build`);
    process.exit(1);
  }
  const backend = backendBase();
  startConnectedServer(dir, port, backend).on("listening", () => {
    console.log(`SAPI conectado (FULLSTACK-04): http://127.0.0.1:${port}/ -> backend ${backend} (Ctrl+C para salir)`);
  });
}
