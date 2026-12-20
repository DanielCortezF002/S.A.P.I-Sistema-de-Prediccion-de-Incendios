"use client";

import { useEffect, useState } from "react";
import { deck } from "../contenido/deck.ts";
import {
  avisoSeccion,
  desfase,
  formatoTiempo,
  presupuestos,
  sugerenciasRecorte,
  tiempoSeccion,
  transcurrido,
} from "../motor/cronometro.ts";
import type { Accion, EstadoApp } from "../motor/estado.ts";
import { diapositivaDe, diapositivaSiguiente, numBeats, seccionDe, zoomDe } from "../motor/motor.ts";
import { ZOOM_ETIQUETA } from "../motor/tipos.ts";

export interface ExpositorProps {
  estado: EstadoApp;
  pantallaCompleta: boolean;
  enviar: (a: Accion) => void;
  /** "ventana" = segunda ventana por BroadcastChannel; "panel" = respaldo en la misma ventana. */
  modo: "ventana" | "panel";
  conectado?: boolean;
  onCerrar?: () => void;
}

/** Vista de expositor: actual y siguiente, notas privadas, cronómetro con presupuesto y recortes. */
export function Expositor({ estado, pantallaCompleta, enviar, modo, conectado = true, onCerrar }: ExpositorProps) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const pos = estado.pos;
  const sec = seccionDe(deck, pos);
  const dia = diapositivaDe(deck, pos);
  const sig = diapositivaSiguiente(deck, pos);
  const diaSig = sig ? diapositivaDe(deck, sig) : null;
  const secSig = sig ? seccionDe(deck, sig) : null;

  const dur = estado.durMin;
  const p = presupuestos(deck, dur);
  const total = transcurrido(estado.crono, ahora);
  const tSec = tiempoSeccion(estado.crono, sec.clave, ahora);
  const pSec = p?.[sec.clave] ?? null;
  const aviso = avisoSeccion(tSec, pSec);
  const des = desfase(deck, estado.crono, ahora, dur, sec.clave);
  const sugerencias = sugerenciasRecorte(deck, sec.clave, des, dur);
  const [campo, setCampo] = useState(dur === null ? "" : String(dur));

  return (
    <section className={`expositor expositor--${modo}`} aria-label="Vista de expositor" data-testid="expositor" data-gesto="libre">
      <header className="expositor__cabeza">
        <h2>Vista de expositor</h2>
        <span className="mono">
          {modo === "ventana" ? (conectado ? "Sincronizada (BroadcastChannel)" : "Esperando la vista pública…") : "Panel en la misma ventana"}
        </span>
        {modo === "ventana" && !pantallaCompleta ? (
          <span className="expositor__alerta" data-testid="aviso-pantalla-completa">
            La vista pública no está en pantalla completa
          </span>
        ) : null}
        {onCerrar ? (
          <button type="button" className="boton" onClick={onCerrar}>
            Cerrar panel (S)
          </button>
        ) : null}
      </header>

      <div className="expositor__cuerpo">
        <div className="expositor__actual">
          <p className="mono">
            {sec.anexo ? "A" : sec.clave.padStart(2, "0")} · {sec.titulo} · {ZOOM_ETIQUETA[zoomDe(deck, pos)]} · prioridad {sec.prioridad}
          </p>
          <h3 data-testid="expositor-titulo">{dia.titulo}</h3>
          <p className="mono">
            diapositiva {pos.d + 1}/{sec.diapositivas.length} · beat {pos.b + 1}/{numBeats(dia)}
          </p>
          <p className="expositor__notas" data-testid="notas">
            {dia.notas}
          </p>
          <p className="expositor__siguiente">
            Siguiente: {diaSig && secSig ? `${secSig.clave} · ${diaSig.titulo}` : "— (fin de la exposición)"}
          </p>
          <div className="expositor__nav">
            <button type="button" className="boton" onClick={() => enviar({ tipo: "anterior" })}>
              ← Anterior
            </button>
            <button type="button" className="boton boton--primario" onClick={() => enviar({ tipo: "siguiente" })}>
              Siguiente →
            </button>
            <button type="button" className="boton" onClick={() => enviar({ tipo: "negro" })}>
              Negro (B)
            </button>
            <button type="button" className="boton" onClick={() => enviar({ tipo: "demos" })}>
              Demos (D)
            </button>
          </div>
        </div>

        <div className="expositor__reloj" data-testid="cronometro" data-aviso={aviso}>
          <p className="expositor__grande mono" data-testid="crono-total">
            {formatoTiempo(total)}
          </p>
          <p className="mono">{dur ? `de ${formatoTiempo(dur * 60_000)} · quedan ${formatoTiempo(dur * 60_000 - total)}` : "Duración no configurada"}</p>
          <p className="mono" data-testid="crono-seccion">
            Sección: {formatoTiempo(tSec)}
            {pSec !== null ? ` / ${formatoTiempo(pSec)} (${sec.peso} %)` : ` · peso ${sec.peso} %`}
          </p>
          {pSec !== null ? (
            <div className={`expositor__progreso aviso-${aviso}`} role="meter" aria-label="Presupuesto de la sección" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1.5, tSec / pSec) * 100)}>
              <span style={{ width: `${Math.min(100, (tSec / pSec) * 100)}%` }} />
            </div>
          ) : null}
          {aviso !== "ok" ? (
            <p className="expositor__alerta" data-testid="aviso-seccion">
              {aviso === "80" ? "80 % del presupuesto de la sección" : "Presupuesto de la sección agotado"}
            </p>
          ) : null}
          {des !== null ? (
            <p className="mono" data-testid="ritmo">
              Ritmo: {Math.abs(des) < 1000 ? "en tiempo" : des > 0 ? `atrasado ${formatoTiempo(des)}` : `adelantado ${formatoTiempo(-des)}`}
            </p>
          ) : null}
          <div className="expositor__nav">
            <button type="button" className="boton boton--primario" onClick={() => enviar({ tipo: "crono" })} data-testid="crono-alternar">
              {estado.crono.corriendo ? "Pausar (T)" : "Iniciar (T)"}
            </button>
            <button type="button" className="boton" onClick={() => enviar({ tipo: "crono-reiniciar" })}>
              Reiniciar (Mayús+T)
            </button>
          </div>
          <form
            className="expositor__dur"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(campo.replace(",", "."));
              enviar({ tipo: "duracion", min: campo.trim() === "" ? null : Number.isFinite(n) ? n : null });
            }}
          >
            <label htmlFor="dur">Duración (min)</label>
            <input id="dur" inputMode="decimal" value={campo} onChange={(e) => setCampo(e.target.value)} data-testid="campo-duracion" />
            <button type="submit" className="boton">
              Aplicar
            </button>
          </form>
          {sugerencias.length ? (
            <div className="expositor__recortes" data-testid="recortes">
              <p>
                <strong>Sugerencias de recorte</strong> (nada avanza solo; nunca se omiten E ni rótulos):
              </p>
              <ul>
                {sugerencias.map((s) => (
                  <li key={`${s.accion}-${s.clave}`}>{s.texto}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
