/**
 * Conversión UTM → lon/lat (WGS84), sin dependencias. Se usa SOLO en
 * tools/import para precomputar la malla de esquinas de SAPI Spread
 * (EPSG:32719 = UTM zona 19 Sur), de modo que el navegador no necesite proj4.
 *
 * Fórmulas: serie inversa de Krüger (Karney 2011, orden n^4), error
 * sub-milimétrico dentro de la zona.
 */

const A = 6378137.0; // semieje mayor WGS84
const F = 1 / 298.257223563;
const K0 = 0.9996;
const FALSE_EASTING = 500000;
const FALSE_NORTHING_SOUTH = 10000000;

const N = F / (2 - F);
const N2 = N * N;
const N3 = N2 * N;
const N4 = N3 * N;
const A_RECT = (A / (1 + N)) * (1 + N2 / 4 + N4 / 64);
const BETA = [
  N / 2 - (2 * N2) / 3 + (37 * N3) / 96 - N4 / 360,
  N2 / 48 + N3 / 15 - (437 * N4) / 1440,
  (17 * N3) / 480 - (37 * N4) / 840,
  (4397 * N4) / 161280,
] as const;
const E = Math.sqrt(F * (2 - F));

/** Inversa UTM (hemisferio sur) → [lon, lat] en grados. */
export function utmSouthToLonLat(x: number, y: number, zone: number): [number, number] {
  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const xi = (y - FALSE_NORTHING_SOUTH) / (K0 * A_RECT);
  const eta = (x - FALSE_EASTING) / (K0 * A_RECT);
  let xiP = xi;
  let etaP = eta;
  for (let j = 1; j <= 4; j++) {
    const b = BETA[j - 1] as number;
    xiP -= b * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= b * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  // Latitud conforme χ → latitud geodésica φ (iteración de Newton sobre tanφ).
  const tauP = Math.tan(chi);
  let tau = tauP;
  for (let it = 0; it < 8; it++) {
    const sigma = Math.sinh(E * Math.atanh((E * tau) / Math.sqrt(1 + tau * tau)));
    const tauI = tau * Math.sqrt(1 + sigma * sigma) - sigma * Math.sqrt(1 + tau * tau);
    const dTau =
      ((tauP - tauI) / Math.sqrt(1 + tauI * tauI)) *
      ((1 + (1 - E * E) * tau * tau) / ((1 - E * E) * Math.sqrt(1 + tau * tau)));
    tau += dTau;
    if (Math.abs(dTau) < 1e-14) break;
  }
  const lat = Math.atan(tau);
  const lon = lon0 + Math.atan2(Math.sinh(etaP), Math.cos(xiP));
  return [(lon * 180) / Math.PI, (lat * 180) / Math.PI];
}

/** EPSG:32719 → [lon, lat]. */
export function epsg32719ToLonLat(x: number, y: number): [number, number] {
  return utmSouthToLonLat(x, y, 19);
}
