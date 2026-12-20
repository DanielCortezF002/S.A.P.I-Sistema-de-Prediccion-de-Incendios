/**
 * Proyección del mapa propio (SVG, sin teselas): equirectangular con
 * corrección cos(lat0), adecuada para un área de ~40 × 20 km. Pura.
 */
import type { BBox } from "@shared/geo/geo-core";

export interface Projection {
  width: number;
  height: number;
  project: (lon: number, lat: number) => [number, number];
}

export function makeProjection(frame: BBox, width: number, pad = 12): Projection {
  const [w, s, e, n] = frame;
  const lat0 = ((s + n) / 2) * (Math.PI / 180);
  const kx = Math.cos(lat0);
  const spanX = (e - w) * kx;
  const spanY = n - s;
  const scale = (width - 2 * pad) / spanX;
  const height = Math.round(spanY * scale + 2 * pad);
  return {
    width,
    height,
    project: (lon, lat) => [pad + (lon - w) * kx * scale, pad + (n - lat) * scale],
  };
}
