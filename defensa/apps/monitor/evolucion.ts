/** Capas de evolución del Frente D (Reserve A). Detecciones y envolventes: nunca área quemada ni propagación. */
import raw from "../../data/monitor/evolucion.json";

export const EVOLUCION = raw as unknown as {
  meta: { goesRegionales: number; goesImagenes: number; envolventesRegionales: number; perimetroDisponibleDesde: string };
  /** [ms, lon, lat, potencia MW o −1] ordenados por hora. */
  goes: [number, number, number, number][];
  envolventes: { grupo: string; t: number; n: number; anillo: number[] }[];
};

/** Licencia de los archivos GOES: contradicción declarada y sin resolver. Se informa; no se decide aquí. */
export const LICENCIA_GOES =
  "Licencia de GOES-16 sin resolver: el atributo de los archivos NetCDF dice «acceso restringido a usuarios aprobados» y el manifiesto de adquisición dice «NOAA sin copyright». Mientras no se aclare por escrito, la capa se puede ocultar.";

/** Instante desde el que existe el perímetro final (adquisición de la imagen): antes no se dibuja. */
export const PERIMETRO_DESDE = Date.parse(EVOLUCION.meta.perimetroDisponibleDesde);

/** Píxeles GOES de la última hora hasta `tMs` (imágenes cada 10 min). Sin interpolación. */
export function goesEn(tMs: number, ventanaMin = 60): [number, number, number, number][] {
  return EVOLUCION.goes.filter((g) => g[0] <= tMs && tMs - g[0] < ventanaMin * 60_000);
}

/** Envolventes vigentes: horas ya transcurridas dentro de la vigencia, cada grupo por separado. */
export function envolventesEn(tMs: number, vigenciaH: number) {
  return EVOLUCION.envolventes.filter((e) => e.t <= tMs && tMs - e.t < vigenciaH * 3_600_000);
}

/** Píxeles GOES anteriores a la última hora (rastro tenue de lo ya observado). */
export function goesAnteriores(tMs: number, ventanaMin = 60): [number, number, number, number][] {
  return EVOLUCION.goes.filter((g) => tMs - g[0] >= ventanaMin * 60_000);
}
