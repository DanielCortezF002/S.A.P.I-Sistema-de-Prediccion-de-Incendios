import { useEffect, useState } from "react";

type Motor = ReturnType<NonNullable<Window["SapiLab"]>["create"]>;
type EstadoLab = ReturnType<Motor["getState"]>;
const PRESETS = [
  ["regla-30-30-30", "Regla 30-30-30"],
  ["viento-cambia", "Cambio de viento"],
] as const;

export function LaboratorioIlustrativo({ captura }: { captura: boolean }) {
  const [preset, setPreset] = useState<string>(PRESETS[0][0]);
  const [paso, setPaso] = useState(0);
  const [estado, setEstado] = useState<EstadoLab | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vigente = true;
    void import("./recursos/lab-engine.js").then(() => {
      if (!vigente) return;
      if (!window.SapiLab) throw new Error("Motor no disponible");
      const motor = window.SapiLab.create();
      motor.preset(preset);
      const pasos = captura ? motor.getState().maxSteps : paso;
      for (let i = 0; i < pasos; i++) motor.step();
      setEstado(motor.getState());
      motor.destroy();
    }).catch(() => { if (vigente) setError(true); });
    return () => { vigente = false; };
  }, [preset, paso, captura]);

  return (
    <div className="def-lab">
      <p className="def-stamp" data-claim="CL-09">
        SIMULACIÓN ILUSTRATIVA — ESCENARIO SINTÉTICO. NO CONSTITUYE UNA PREDICCIÓN OPERACIONAL.
      </p>
      {error ? <p>Carga del motor ilustrativo pendiente.</p> : estado ? <>
        <div className="def-lab-grid" aria-label="Grilla sintética de 50 celdas">
          {estado.cells.map((cell) => (
            <span key={cell.id} data-estado={cell.state} aria-label={`${cell.id} · ${cell.state}`}>
              {cell.state === "origen" ? "◆" : cell.state === "expuesta" ? "●" : "·"}
            </span>
          ))}
        </div>
        <p aria-live="polite">Paso {estado.step} de {estado.maxSteps} · ◆ Origen · ● Expuesta · · Inactiva</p>
        {!captura && <div className="def-controls">
          <label>Escenario <select value={preset} onChange={(e) => { setPreset(e.currentTarget.value); setPaso(0); }}>
            {PRESETS.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select></label>
          <button type="button" disabled={paso >= estado.maxSteps} onClick={() => setPaso((p) => p + 1)}>Siguiente paso</button>
          <button type="button" onClick={() => setPaso(estado.maxSteps)}>Estado final</button>
        </div>}
      </> : <p role="status">Preparando simulación…</p>}
    </div>
  );
}
