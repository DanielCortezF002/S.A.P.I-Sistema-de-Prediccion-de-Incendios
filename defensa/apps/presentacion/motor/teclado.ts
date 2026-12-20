/**
 * Mapa de teclas (DEF-01-CONCEPTO §4.2) como función pura: evento → comando.
 * Reglas heredadas de ExpoSmart (presenter.js @ cdf9410): F5 ignorado en modo presentación,
 * no se interceptan teclas con foco en controles (salvo PageUp/PageDown), un solo listener.
 */
import type { DemoId } from "./tipos.ts";

export type Comando =
  | { tipo: "siguiente" }
  | { tipo: "anterior" }
  | { tipo: "inicio" }
  | { tipo: "fin" }
  | { tipo: "seccion"; clave: string }
  | { tipo: "indice" }
  | { tipo: "demos" }
  | { tipo: "anexos" }
  | { tipo: "crono" }
  | { tipo: "crono-reiniciar" }
  | { tipo: "expositor" }
  | { tipo: "pantalla-completa" }
  | { tipo: "negro" }
  | { tipo: "blanco" }
  | { tipo: "reiniciar" }
  | { tipo: "hud" }
  | { tipo: "ayuda" }
  | { tipo: "escape" }
  /** Tecla absorbida sin efecto (F5). */
  | { tipo: "ignorar" }
  // Dentro de menús (índice / demos):
  | { tipo: "mover"; dx: number; dy: number }
  | { tipo: "elegir" }
  | { tipo: "cerrar" }
  | { tipo: "abrir-demo"; demo: DemoId; ancla?: string }
  | { tipo: "elegir-demo"; i: number }
  // Con una demo abierta:
  | { tipo: "volver-demo" };

/** Qué tiene el foco: un campo de texto, un botón/enlace, o nada relevante. */
export type Foco = "texto" | "boton" | null;

/** Modo de la interfaz (decide qué significan las teclas). */
export type Modo = "normal" | "indice" | "demos" | "ayuda" | "demo-abierta" | "pantalla";

export interface Tecla {
  key: string;
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

/** Dígito → clave de sección: 1–9, 0 = 10, Shift+1…Shift+6 = 11…16. Usa `code` (independiente del teclado). */
export function digitoASeccion(t: Tecla): string | null {
  const m = /^(?:Digit|Numpad)(\d)$/.exec(t.code ?? "");
  const dig = m ? Number(m[1]) : /^\d$/.test(t.key) ? Number(t.key) : null;
  if (dig === null) return null;
  if (t.shiftKey) return dig >= 1 && dig <= 6 ? String(10 + dig) : null;
  return dig === 0 ? "10" : String(dig);
}

const SIGUIENTE = new Set(["ArrowRight", "PageDown", " ", "Spacebar", "Enter"]);
const ANTERIOR = new Set(["ArrowLeft", "PageUp", "Backspace"]);

export function teclaAComando(t: Tecla, foco: Foco, modo: Modo = "normal"): Comando | null {
  if (t.altKey || t.metaKey) return null;
  // F5 se absorbe siempre en modo presentación (el clicker no recarga). Ctrl+F5 queda nativo.
  if (t.key === "F5" && !t.ctrlKey) return { tipo: "ignorar" };
  if (t.ctrlKey) return null;

  const k = t.key;
  // Con foco en un campo de texto solo pasan PageUp/PageDown (clicker) y Escape.
  if (foco === "texto" && k !== "PageUp" && k !== "PageDown" && k !== "Escape") return null;
  // Con foco en un botón/enlace, Espacio y Enter activan el control (comportamiento nativo).
  if (foco === "boton" && (k === " " || k === "Spacebar" || k === "Enter")) return null;

  switch (modo) {
    case "pantalla":
      if (k === "b" || k === "B" || k === "." || k === "w" || k === "W" || k === "Escape") return { tipo: "cerrar" };
      return null;
    case "ayuda":
      if (k === "Escape" || k === "?" || k === "h" || k === "H") return { tipo: "cerrar" };
      return null;
    case "indice":
      if (k === "Escape" || k === "g" || k === "G") return { tipo: "cerrar" };
      if (k === "ArrowRight") return { tipo: "mover", dx: 1, dy: 0 };
      if (k === "ArrowLeft") return { tipo: "mover", dx: -1, dy: 0 };
      if (k === "ArrowDown" || k === "PageDown") return { tipo: "mover", dx: 0, dy: 1 };
      if (k === "ArrowUp" || k === "PageUp") return { tipo: "mover", dx: 0, dy: -1 };
      if (k === "Enter" || k === " ") return { tipo: "elegir" };
      return null;
    case "demos": {
      if (k === "Escape" || k === "d" || k === "D") return { tipo: "cerrar" };
      if (k === "ArrowDown" || k === "ArrowRight" || k === "PageDown") return { tipo: "mover", dx: 0, dy: 1 };
      if (k === "ArrowUp" || k === "ArrowLeft" || k === "PageUp") return { tipo: "mover", dx: 0, dy: -1 };
      if (k === "Enter" || k === " ") return { tipo: "elegir" };
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(t.code ?? "") ?? /^([1-9])$/.exec(k);
      if (m && !t.shiftKey) return { tipo: "elegir-demo", i: Number(m[1]) - 1 };
      return null;
    }
    case "demo-abierta":
      // Volver con Esc/Backspace (DEF-01 §5) y también con el clicker (→/PgDn/←/PgUp): retorno exacto.
      if (k === "Escape" || SIGUIENTE.has(k) || ANTERIOR.has(k)) return { tipo: "volver-demo" };
      if (k === "r" || k === "R") return { tipo: "reiniciar" };
      if (k === "f" || k === "F") return { tipo: "pantalla-completa" };
      if (k === "b" || k === "B" || k === ".") return { tipo: "negro" };
      return null;
    case "normal":
      break;
  }

  if (SIGUIENTE.has(k)) return { tipo: "siguiente" };
  if (ANTERIOR.has(k)) return { tipo: "anterior" };
  if (k === "Home") return { tipo: "inicio" };
  if (k === "End") return { tipo: "fin" };
  if (k === "Escape") return { tipo: "escape" };
  if (k === "?") return { tipo: "ayuda" };
  const sec = digitoASeccion(t);
  if (sec) return { tipo: "seccion", clave: sec };
  switch (k) {
    case "g":
    case "G":
      return { tipo: "indice" };
    case "d":
    case "D":
      return { tipo: "demos" };
    case "a":
    case "A":
      return { tipo: "anexos" };
    case "t":
      return { tipo: "crono" };
    case "T":
      return t.shiftKey ? { tipo: "crono-reiniciar" } : { tipo: "crono" };
    case "s":
    case "S":
      return { tipo: "expositor" };
    case "f":
    case "F":
      return { tipo: "pantalla-completa" };
    case "b":
    case "B":
    case ".":
      return { tipo: "negro" };
    case "w":
    case "W":
      return { tipo: "blanco" };
    case "r":
    case "R":
      return { tipo: "reiniciar" };
    case "h":
    case "H":
      return { tipo: "hud" };
    default:
      return null;
  }
}

/** Tabla de ayuda (`?`), generada desde la misma fuente que el mapa de teclas. */
export const AYUDA_TECLAS: ReadonlyArray<readonly [string, string]> = [
  ["→ · Espacio · Enter · AvPág", "Siguiente beat / diapositiva"],
  ["← · Retroceso · RePág", "Anterior"],
  ["Inicio / Fin", "Portada / Conclusiones"],
  ["1–9, 0 (=10), Mayús+1…6 (=11…16)", "Ir a la sección"],
  ["G", "Índice de diapositivas"],
  ["D", "Demostraciones y evidencias"],
  ["A", "Anexos (Esc vuelve)"],
  ["T / Mayús+T", "Cronómetro: iniciar-pausar / reiniciar"],
  ["S", "Vista de expositor"],
  ["F", "Pantalla completa"],
  ["B o . / W", "Pantalla negra / blanca"],
  ["R", "Reiniciar diapositiva o demo"],
  ["H", "HUD de posición"],
  ["?", "Esta ayuda"],
  ["Táctil", "Deslizar ←/→ · tocar mitad izq./der. · mantener = índice"],
];
