"use client";

import { useId, useState } from "react";
import { megaevento20240203, rankingT } from "@shared/data";
import { parseUtcInput } from "@shared/platform/retrospective";

export const RANKING_TIME = rankingT.valor.forecast_time;
export const LEGACY_DAY = megaevento20240203.valor.fecha;
export const LEGACY_DAY_START = `${LEGACY_DAY}T00:00:00Z`;

export function CutSelector({
  instant,
  onSelect,
  onLatest,
}: {
  instant: string | null;
  onSelect: (instant: string) => void;
  onLatest?: () => void;
}) {
  const id = useId();
  const [input, setInput] = useState<string | null>(null);
  const draft = input ?? instant?.slice(0, 19) ?? "";
  const parsed = parseUtcInput(draft);
  return (
    <section className="cut-selector" aria-label="Selección temporal">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!parsed) return;
        setInput(null);
        onSelect(parsed);
      }}>
        <label htmlFor={id}>Instante T (UTC) · H6</label>
        <input id={id} type="datetime-local" step="1" required value={draft}
          onChange={(event) => setInput(event.target.value)} />
        <button type="submit" disabled={!parsed}>Aplicar instante</button>
      </form>
      <div className="cut-selector__presets">
        <button type="button" onClick={() => { setInput(null); onSelect(RANKING_TIME); }}>1 sep 2026 · 00:00 UTC</button>
        <button type="button" onClick={() => { setInput(null); onSelect(LEGACY_DAY_START); }}>3 feb 2024 · día legado</button>
        {onLatest ? <button type="button" onClick={() => { setInput(null); onLatest(); }}>Consultar servicio sin fijar T</button> : null}
      </div>
      <p className="small" aria-live="polite" data-testid="selected-cut">
        {instant ? `Corte seleccionado: ${instant} · H6` : "Consulta sin instante fijado"}
      </p>
    </section>
  );
}
