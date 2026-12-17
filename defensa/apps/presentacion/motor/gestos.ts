/**
 * Clasificación pura de gestos táctiles (DEF-01-CONCEPTO §4.5 T1): deslizar ←/→, tocar mitades,
 * mantener = índice. Para no chocar con el paneo de un mapa o con una demo, el gesto se ignora
 * si empieza en una zona libre (`[data-gesto="libre"]`, iframes, controles) o con varios dedos.
 */
export type Gesto = "siguiente" | "anterior" | "indice" | null;

export interface Trazo {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Duración en ms. */
  dt: number;
  /** Ancho del área de toque (para las mitades). */
  ancho: number;
  /** Más de un dedo en algún momento. */
  multiToque?: boolean;
  /** El gesto empezó en una zona libre (mapa con paneo, demo, control). */
  zonaLibre?: boolean;
}

export const UMBRAL = {
  deslizarPx: 50,
  /** |dx| debe superar a |dy| por este factor. */
  dominancia: 1.5,
  quietoPx: 10,
  mantenerMs: 600,
} as const;

export function clasificarGesto(t: Trazo): Gesto {
  if (t.zonaLibre || t.multiToque) return null;
  const dx = t.x1 - t.x0;
  const dy = t.y1 - t.y0;
  const dist = Math.hypot(dx, dy);
  if (Math.abs(dx) >= UMBRAL.deslizarPx && Math.abs(dx) > UMBRAL.dominancia * Math.abs(dy)) {
    // Sin límite de tiempo: en la lámina no hay paneo que confundir, y bajo carga (o con un dedo
    // lento) un deslizamiento claro sigue siendo intención de navegar.
    return dx < 0 ? "siguiente" : "anterior";
  }
  if (dist < UMBRAL.quietoPx) {
    if (t.dt >= UMBRAL.mantenerMs) return "indice";
    return t.x1 >= t.ancho / 2 ? "siguiente" : "anterior";
  }
  return null;
}

/** ¿Sigue siendo una pulsación sostenida (para disparar el índice sin esperar a soltar)? */
export function esMantener(dx: number, dy: number, dt: number): boolean {
  return Math.hypot(dx, dy) < UMBRAL.quietoPx && dt >= UMBRAL.mantenerMs;
}
