/**
 * Demostración local del monitor, sin Docker y sin conexión externa.
 * Sirve la exportación estática `out/` solo en 127.0.0.1.
 *
 *   npm run monitor:demo                 # solo el servidor
 *   npm run monitor:demo -- --open       # además abre Edge/Chrome en pantalla completa y reproduce
 *   npm run monitor:demo -- --defensa    # abre el modo defensa (guion de ~5 min) con la portada de pantalla completa
 *   npm run monitor:demo -- --port 4180
 *
 * Requiere haber generado `out/` una vez (npm run build:offline).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "../lib/util.ts";
import { startServer } from "../serve-offline.ts";

const { values } = parseArgs({ options: { port: { type: "string", default: "4175" }, open: { type: "boolean", default: false }, defensa: { type: "boolean", default: false }, t: { type: "string", default: "previo" }, speed: { type: "string", default: "1" } } });
const out = join(ROOT, "out");
if (!existsSync(join(out, "monitor", "index.html"))) {
  console.error("No existe out/monitor/index.html: ejecuta primero `npm run build:offline`.");
  process.exit(1);
}
const port = Number(values.port);
const base = `http://127.0.0.1:${port}/monitor/`;
const url = values.defensa ? `${base}?defensa=1&fs=1` : `${base}?t=${values.t}&speed=${values.speed}&play=1&fs=1`;

startServer(out, port).on("listening", () => {
  console.log("SAPI · Monitor territorial histórico (sin Docker, sin red externa)");
  console.log(`  Monitor:                ${base}`);
  console.log(`  Con inicio guiado:      ${url}`);
  console.log("  Pantalla completa:      tecla F, botón «Pantalla completa», o abrir el enlace con inicio guiado y pulsar el botón");
  console.log(`  Modo defensa (~5 min):  ${base}?defensa=1&fs=1  (o tecla D dentro del monitor)`);
  console.log("  Reproducir / pausar:    Espacio · avanzar/retroceder 1 h: flechas · velocidad: [ ]");
  console.log("  Salir:                  Ctrl+C en esta ventana");
  if (values.open) {
    const cands = [
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    ];
    const exe = cands.find((c) => existsSync(c));
    if (!exe) console.log("  (No se encontró Edge ni Chrome: abre el enlace a mano.)");
    else {
      spawn(exe, [`--app=${url}`, "--start-fullscreen"], { detached: true, stdio: "ignore" }).unref();
      console.log(`  Navegador abierto:      ${exe} (F11 o Alt+F4 para salir de la pantalla completa)`);
    }
  }
});
