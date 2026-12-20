/**
 * Tokens del concepto C "Cartografía operacional" (DEF-01 §3, DEF-02 §6).
 * Fuente única: tokens.css replica estos valores como variables CSS (un test
 * comprueba que coinciden). Dueño: presentación; dashboard pide cambios.
 */
export const color = {
  /** Fondo pizarra media. */
  pizarra: "#1B2430",
  /** Grafito SAPI: fondo de aplicación (FULLSTACK-03). */
  grafito: "#0D1218",
  /** Superficie de paneles sobre grafito/pizarra. */
  superficie: "#18212C",
  /** Azul petróleo GIS: navegación y superficies destacadas. */
  petroleo: "#0F3547",
  /** Curvas de nivel / líneas y bordes (no apto para texto). */
  curvas: "#3A4A5C",
  /** Texto principal. */
  texto: "#EEF2F5",
  /** Ámbar señal: prioridad. */
  ambar: "#F2B544",
  /** Cian: datos. */
  cian: "#7FD1E0",
  /** Naranja SAPI: solo marcas gráficas (rellenos, marcadores), nunca texto. */
  naranja: "#FF7A29",
  /** Naranja suave: texto de acento sobre grafito/petróleo. */
  naranjaSuave: "#FFB26B",
  /** Verde éxito/disponible: texto sobre grafito. */
  exito: "#6FD598",
} as const;

export type ColorToken = keyof typeof color;

export const font = {
  sans: 'system-ui, "Segoe UI", "IBM Plex Sans", Inter, Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, "Cascadia Mono", "Cascadia Code", Consolas, "IBM Plex Mono", Menlo, monospace',
} as const;

/** Pares texto/fondo que la UI usa para texto: deben medir ≥ 7:1 (criterio ExpoSmart/DEF-01 §4.6). */
export const TEXT_PAIRS: ReadonlyArray<readonly [ColorToken, ColorToken]> = [
  ["texto", "pizarra"],
  ["ambar", "pizarra"],
  ["cian", "pizarra"],
  ["texto", "grafito"],
  ["cian", "grafito"],
  ["naranjaSuave", "grafito"],
  ["texto", "petroleo"],
  ["cian", "petroleo"],
  ["exito", "grafito"],
  ["texto", "superficie"],
];

/** Luminancia relativa WCAG 2.x de un color #RRGGBB. */
export function relativeLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`color inválido: ${hex}`);
  const lin = (h: string) => {
    const v = Number.parseInt(h, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(m[1] as string) + 0.7152 * lin(m[2] as string) + 0.0722 * lin(m[3] as string);
}

/** Razón de contraste WCAG 2.x entre dos colores. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
