/** Lógica pura de navegación por teclado (sin DOM), probada en tests/unit. */
export type NavAction = "next" | "prev" | "first" | "last" | null;

export function keyToAction(key: string, focusInControl: boolean): NavAction {
  // Con foco en un control solo se aceptan PageUp/PageDown (clicker), como en ExpoSmart.
  if (focusInControl && key !== "PageUp" && key !== "PageDown") return null;
  switch (key) {
    case "ArrowRight":
    case "PageDown":
    case " ":
    case "Enter":
      return "next";
    case "ArrowLeft":
    case "PageUp":
    case "Backspace":
      return "prev";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

export function applyAction(index: number, total: number, a: NavAction): number {
  switch (a) {
    case "next":
      return Math.min(index + 1, total - 1);
    case "prev":
      return Math.max(index - 1, 0);
    case "first":
      return 0;
    case "last":
      return total - 1;
    default:
      return index;
  }
}

/** Hash `#s/<n>` (1-based) ↔ índice. */
export function indexFromHash(hash: string, total: number): number {
  const m = /^#?s\/(\d+)$/.exec(hash);
  if (!m) return 0;
  const n = Number(m[1]) - 1;
  return n >= 0 && n < total ? n : 0;
}

export const hashFromIndex = (i: number) => `#s/${i + 1}`;
