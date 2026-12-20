/**
 * Codificación de capas SAPI Spread: enteros Uint8/Uint16 little-endian en
 * base64. valor_real = raw * scale + offset; raw === nodata → sin dato.
 * Puro: funciona en Node y en el navegador (usa atob/btoa globales).
 */

export type DType = "uint8" | "uint16";

export interface Quantization {
  dtype: DType;
  nodata: number;
  scale: number;
  offset: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Elige cuantización: enteros 0..254 → uint8 exacto; resto → uint16 lineal. */
export function chooseQuantization(values: ReadonlyArray<number | null>): Quantization {
  const present = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (present.length === 0) return { dtype: "uint8", nodata: 255, scale: 1, offset: 0 };
  let min = Infinity;
  let max = -Infinity;
  let allInt = true;
  for (const v of present) {
    if (v < min) min = v;
    if (v > max) max = v;
    if (!Number.isInteger(v)) allInt = false;
  }
  if (allInt && min >= 0 && max <= 254) return { dtype: "uint8", nodata: 255, scale: 1, offset: 0 };
  if (allInt && min >= 0 && max <= 65534) return { dtype: "uint16", nodata: 65535, scale: 1, offset: 0 };
  const span = max - min;
  return { dtype: "uint16", nodata: 65535, scale: span === 0 ? 1 : span / 65534, offset: min };
}

export function encodeValues(values: ReadonlyArray<number | null>, q: Quantization): string {
  const max = q.dtype === "uint8" ? 255 : 65535;
  const raw = q.dtype === "uint8" ? new Uint8Array(values.length) : new Uint16Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) {
      raw[i] = q.nodata;
      continue;
    }
    let r = Math.round((v - q.offset) / q.scale);
    if (r < 0) r = 0;
    if (r > max) r = max;
    if (r === q.nodata) r = q.nodata - 1;
    raw[i] = r;
  }
  const bytes = new Uint8Array(raw.byteLength);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < raw.length; i++) {
    if (q.dtype === "uint8") view.setUint8(i, raw[i] as number);
    else view.setUint16(i * 2, raw[i] as number, true);
  }
  return bytesToBase64(bytes);
}

/** Decodifica a valores reales (null = nodata). */
export function decodeValues(b64: string, q: Quantization, count: number): Array<number | null> {
  const bytes = base64ToBytes(b64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = q.dtype === "uint8" ? 1 : 2;
  if (bytes.length !== count * width) {
    throw new Error(`longitud inválida: ${bytes.length} bytes para ${count} valores ${q.dtype}`);
  }
  const out: Array<number | null> = new Array<number | null>(count);
  for (let i = 0; i < count; i++) {
    const r = q.dtype === "uint8" ? view.getUint8(i) : view.getUint16(i * 2, true);
    out[i] = r === q.nodata ? null : r * q.scale + q.offset;
  }
  return out;
}
