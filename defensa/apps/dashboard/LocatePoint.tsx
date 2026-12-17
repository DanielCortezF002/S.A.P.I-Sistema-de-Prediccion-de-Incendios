"use client";

import { useState } from "react";
import type { RiskCell } from "@shared/geo/geo-core";
import { assign } from "@shared/geo/geo-core";

/** Lee un número con punto o coma decimal. */
export function parseCoord(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/**
 * Ubica una coordenada en la grilla con la regla del contrato (geo-core.assign:
 * bordes inclusivos, en un borde gana el menor índice; C5).
 */
export function LocatePoint({ cells, onSelect }: { cells: readonly RiskCell[]; onSelect: (id: string) => void }) {
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [msg, setMsg] = useState("");
  return (
    <form
      className="locate"
      data-testid="locate-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        const la = parseCoord(lat);
        const lo = parseCoord(lon);
        if (la === null || lo === null) {
          setMsg("Coordenada inválida (grados decimales, p. ej. -33,105 y -71,49677).");
          return;
        }
        const id = assign(cells, la, lo);
        if (id) {
          setMsg(`(${la}, ${lo}) → ${id}`);
          onSelect(id);
        } else setMsg(`(${la}, ${lo}) está fuera de la grilla SAPI Risk: no se asigna ninguna VP.`);
      }}
    >
      <label>
        Latitud <input name="lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} size={10} />
      </label>
      <label>
        Longitud <input name="lon" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} size={10} />
      </label>
      <button type="submit">Ubicar</button>
      <output className="mono small" data-testid="locate-result" aria-live="polite">
        {msg}
      </output>
    </form>
  );
}
