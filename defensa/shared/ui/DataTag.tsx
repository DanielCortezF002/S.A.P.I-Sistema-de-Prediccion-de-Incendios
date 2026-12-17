import type { Clase, Fuente } from "../schemas/types.ts";

/**
 * Rótulo obligatorio de clase de dato (DEF-02 §6): forma + texto, nunca solo
 * color, con enlace a la fuente. Sin `fuente` no compila (y check:data
 * impide que un snapshot sin fuente llegue al build).
 */
export interface DataTagProps {
  clase: Clase;
  fuente: Fuente;
  sha256: string;
  /** id del snapshot/evidencia en data/MANIFEST.json; el enlace va a /evidencias/#<id>. */
  refId: string;
  /** Rótulo adicional obligatorio (p. ej. Modelo D, simulación). */
  rotulo?: string;
}

const LABEL: Record<Clase, string> = {
  real: "REAL",
  retrospectivo: "RETROSPECTIVO",
  simulado: "SIMULADO",
  pendiente_validacion: "PENDIENTE DE VALIDACIÓN",
};

function Shape({ clase }: { clase: Clase }) {
  // Formas distintas por clase: cuadrado lleno, rombo, triángulo, círculo punteado.
  switch (clase) {
    case "real":
      return <rect x="2" y="2" width="10" height="10" fill="currentColor" />;
    case "retrospectivo":
      return <polygon points="7,1 13,7 7,13 1,7" fill="currentColor" />;
    case "simulado":
      return <polygon points="7,1 13,13 1,13" fill="none" stroke="currentColor" strokeWidth="1.6" />;
    case "pendiente_validacion":
      return <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 2" />;
  }
}

export function DataTag({ clase, fuente, sha256, refId, rotulo }: DataTagProps) {
  const short = fuente.sha_origen === "no-versionado" ? "no versionado" : fuente.sha_origen.slice(0, 7);
  return (
    <span className={`data-tag data-tag--${clase}`} data-clase={clase}>
      <svg className="data-tag__shape" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <Shape clase={clase} />
      </svg>
      <strong className="data-tag__label">{LABEL[clase]}</strong>
      {rotulo ? <span className="data-tag__rotulo">{rotulo}</span> : null}
      <a
        className="data-tag__source"
        href={`/evidencias/#${refId}`}
        title={`${fuente.repo} · ${fuente.ruta} @ ${fuente.sha_origen} · sha256 ${sha256}`}
      >
        Fuente: {fuente.ruta} @ {short}
      </a>
    </span>
  );
}

export const CLASE_LABEL = LABEL;
