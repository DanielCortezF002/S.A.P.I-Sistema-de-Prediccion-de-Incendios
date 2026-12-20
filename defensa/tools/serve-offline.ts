/**
 * Servidor estático mínimo (solo biblioteca estándar) para el paquete offline.
 * Escucha SOLO en 127.0.0.1. Equivalente PowerShell: tools/serve-offline.ps1.
 *
 *   node tools/serve-offline.ts [carpeta=out] [puerto=4173]
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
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

export function startServer(dir: string, port: number): Server {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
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
      const nf = join(root, "404.html");
      res.writeHead(404, { "Content-Type": TYPES[".html"] as string });
      if (existsSync(nf)) createReadStream(nf).pipe(res);
      else res.end("no encontrado");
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

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/serve-offline.ts")) {
  const dir = process.argv[2] ?? "out";
  const port = Number(process.argv[3] ?? 4173);
  if (!existsSync(join(dir, "index.html"))) {
    console.error(`No existe ${dir}/index.html: ejecuta primero npm run build:offline`);
    process.exit(1);
  }
  startServer(dir, port).on("listening", () => {
    console.log(`SAPI Defensa offline: http://127.0.0.1:${port}/  (carpeta ${resolve(dir)}; Ctrl+C para salir)`);
  });
}
