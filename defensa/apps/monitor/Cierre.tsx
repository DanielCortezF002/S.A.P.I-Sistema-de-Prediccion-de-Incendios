"use client";

import { useState } from "react";
import { primerCumplimiento, relativo } from "./guion.ts";
import { EMISOR, UNIDAD, fecha, indicador, nf } from "./impacto.ts";
import { fmtChile } from "./model.ts";
import type { MonitorData } from "./model.ts";
import type { NarrData } from "./narrative.ts";
import { pasadaCritica, pasadaMaxFrp } from "./paradas.ts";
import type { RankingOP19 } from "./op19.ts";

const CIFRAS: readonly [string, string][] = [
  ["H-FALLECIDOS", "Personas fallecidas"],
  ["H-QUEMADOS", "Personas con quemaduras graves"],
  ["T-SUPERFICIE", "Superficie quemada (Las Tablas–Peñuelas)"],
  ["V-EMSN188", "Edificaciones afectadas (área parcial)"],
  ["V-MINVU-CATASTRO", "Unidades habitacionales con daño"],
  ["P-FIBE", "Personas catastradas"],
  ["U-ELECTRICIDAD", "Empalmes eléctricos destruidos"],
  ["U-AGUA", "Arranques de agua dañados (aprox.)"],
];

export type Zona = "perimetro" | "urbano" | "forestal";
export const ZONAS: readonly { id: Zona; label: string }[] = [
  { id: "perimetro", label: "Perímetro completo" },
  { id: "urbano", label: "Sectores urbanos dañados" },
  { id: "forestal", label: "Interior forestal (sur)" },
];

const valores = (id: string) => indicador(id).valor as Record<string, number>;

/** Pie de una cifra: quién la publica, con qué corte y con qué certeza. */
function Fuente({ id }: { id: string }) {
  const i = indicador(id);
  return <small>{EMISOR[id]} · corte {fecha(i.fecha_corte)} · {i.certeza}</small>;
}

function Ocurrido({ onZona, zona }: { onZona: (z: Zona) => void; zona: Zona }) {
  const cob = valores("A-COBERTURA");
  const urbano = valores("T-URBANO");
  const nativo = valores("A-BOSQUE-NATIVO");
  return (
    <>
      <div className="mon-cierre__zonas" role="group" aria-label="Explorar zonas del resultado" data-testid="zonas">
        {ZONAS.map((z) => (<button key={z.id} type="button" className="mon-btn" aria-pressed={zona === z.id} onClick={() => onZona(z.id)} data-testid={`zona-${z.id}`}>{z.label}</button>))}
      </div>
      <p className="mon-cierre__nota" data-testid="retrospectivo">Todo lo de este panel se evaluó <b>después</b> del incendio: no son observaciones hora a hora.</p>
      <ul>
        {CIFRAS.map(([id, texto]) => {
          const i = indicador(id);
          const valor = typeof i.valor === "number" ? i.valor : (i.valor as Record<string, number>).personas!;
          return (
            <li key={id} data-testid={`cierre-${id}`} title={i.alcance_territorial}>
              <b>{nf(valor, 1)}{id === "T-SUPERFICIE" ? " ha" : ""}</b>
              <span>{texto}{UNIDAD[id] ? ` · ${UNIDAD[id]}` : ""}</span>
              {id === "V-MINVU-CATASTRO" && <span data-testid="cierre-desglose">{nf(i.desglose!.poblacion_consolidada!, 0)} en poblaciones consolidadas + {nf(i.desglose!.familias_campamentos!, 0)} familias de campamentos</span>}
              <Fuente id={id} />
            </li>
          );
        })}
      </ul>
      <h3>Medio ambiente y territorio</h3>
      <ul data-testid="cierre-ambiente">
        <li data-testid="cierre-A-COBERTURA"><b>{nf(cob["31 Bosques"]! + cob["311 Bosque latifoliado"]!, 0)} ha</b><span>de bosque dentro del perímetro, más {nf(cob["32 Matorral y/o herbáceas"]!, 0)} ha de matorral y herbáceas</span><Fuente id="A-COBERTURA" /></li>
        <li data-testid="cierre-T-URBANO"><b>{nf(urbano.formal_ha! + urbano.informal_ha!, 0)} ha</b><span>edificadas afectadas ({nf(urbano.formal_ha!, 0)} formales y {nf(urbano.informal_ha!, 0)} informales) en el área evaluada, que es parcial</span><Fuente id="T-URBANO" /></li>
        <li data-testid="cierre-A-BOSQUE-NATIVO"><b>{nf(nativo.bosque_nativo_ha!, 0)} ha</b><span>de bosque nativo y {nf(nativo.palmares_ha!, 0)} ha de palmares, sumando dos incendios (incluye Lo Moscoso)</span><Fuente id="A-BOSQUE-NATIVO" /></li>
        <li data-testid="cierre-A-JARDIN-BOTANICO"><b>90–98 %</b><span>del Jardín Botánico Nacional afectado (de unas 400 ha)</span><Fuente id="A-JARDIN-BOTANICO" /></li>
      </ul>
      <p className="mon-cierre__nota">Balances de fuentes y fechas distintas: no se suman entre sí. El contorno del mapa es de Copernicus y su superficie difiere de la cifra de CONAF.</p>
    </>
  );
}

function Aporte({ narr, data, goes, op19 }: { narr: NarrData; data: MonitorData; goes: boolean; op19?: RankingOP19["status"] }) {
  const cob = data.meta.cobertura.firms;
  const [a, b, c] = [1, 2, 3].map((n) => primerCumplimiento(narr, n));
  const tarde = pasadaMaxFrp(data);
  const muchas = pasadaCritica(data);
  return (
    <div data-testid="aporte">
      <div className="mon-aporte">
        <section>
          <h3>Lo que ocurrió, según las fuentes</h3>
          <ul>
            <li>La estación pasó de 30 °C antes del primer aviso.</li>
            <li>Los avisos de prensa empiezan a las 11:56{goes ? "; el primer píxel satelital, a las 12:10" : ""}.</li>
            <li data-testid="aporte-maximos">Más detecciones en una pasada: {fmtChile(muchas.t)} ({muchas.n}). Más potencia radiativa sumada: {fmtChile(tarde.t)}. Son métricas distintas.</li>
            <li>El fuego principal comenzó al sur, fuera de la matriz de 50 celdas.</li>
          </ul>
        </section>
        <section className="mon-aporte__concepto" data-testid="contrafactual">
          <h3>Lo que un sistema así podría apoyar</h3>
          <p className="mon-aporte__rotulo">Explicación conceptual · escenario contrafactual exploratorio, no validado causalmente</p>
          <ul>
            <li><b>Antes:</b> vigilar condiciones meteorológicas y preparar turnos en días críticos.</li>
            <li><b>Antes:</b> ordenar sectores para patrullaje y prevención, con la fuente de cada dato a la vista.</li>
            <li><b>Durante:</b> reunir en un solo mapa estaciones, satélites y avisos.</li>
            <li>La decisión y los recursos siguen siendo de CONAF, SENAPRED y Bomberos.</li>
          </ul>
          <p>No se estima ningún porcentaje de daño evitado, ni vidas, viviendas o superficie salvadas.</p>
        </section>
      </div>
      <h3>Lo que sí se puede medir con estos datos</h3>
      <table className="mon-aporte__tabla" data-testid="indicadores-reales">
        <tbody>
          <tr><th scope="row">Cobertura de la matriz de 50 celdas</th><td><b>{cob.dentroDeLaGrilla} de {cob.dentroDelEncuadre}</b> puntos de calor del mapa caen dentro ({Math.round((cob.dentroDeLaGrilla / cob.dentroDelEncuadre) * 100)} %). {cob.alSurDeLaGrilla} quedan al sur.</td></tr>
          <tr><th scope="row">Anticipación de la regla en la estación</th><td data-testid="anticipacion">1 de 3 criterios {relativo(a!)}; 2 de 3, {relativo(b!)}; 3 de 3, {relativo(c!)}.</td></tr>
          <tr><th scope="row">Coincidencia territorial de una priorización</th><td>{op19 ? "Se omite el cruce con detecciones posteriores. El Modelo D se ajustó con este período." : <><b>No calculable:</b> no hay una salida sellada de un modelo para esas fechas.</>}</td></tr>
          <tr><th scope="row">Desempeño predictivo o daño evitado</th><td><b>No se informa.</b> Febrero de 2024 no es una prueba independiente del Modelo D congelado.</td></tr>
        </tbody>
      </table>
      <h3>Cuatro cosas distintas</h3>
      <table className="mon-aporte__tabla" data-testid="cuatro">
        <tbody>
          <tr><th scope="row">A · Regla 30-30-30</th><td>Tres umbrales en un punto. No es probabilidad.</td></tr>
          <tr><th scope="row">B · Modelo D H6, 50 celdas</th><td>{op19 === "passed" ? "Inferencia descriptiva dentro de muestra. FIRMS SP reprocesado, DMC sin hora de publicación y origen fuera de cobertura. Score relativo sin calibración." : op19 === "failed" ? "Referencia reproducible de septiembre de 2026, disponible aparte del mapa histórico." : "Modelo académico congelado. No se ejecuta ni se evalúa aquí."}</td></tr>
          <tr><th scope="row">C · Monitor, 207 celdas</th><td>Describe lo observado. No predice.</td></tr>
          <tr><th scope="row">D · LSTM</th><td>Experimental: sin pesos ni métricas acreditadas; no es operacional.</td></tr>
        </tbody>
      </table>
    </div>
  );
}

/** Cierre de la narración: lo publicado después del evento y, aparte, el aporte posible de un sistema de apoyo. */
export function Cierre({ narr, data, goes, zona, onZona, onClose, onDetalle, op19 }: { narr: NarrData; data: MonitorData; goes: boolean; zona: Zona; onZona: (z: Zona) => void; onClose: () => void; onDetalle: () => void; op19?: RankingOP19["status"] }) {
  const [vista, setVista] = useState<"ocurrido" | "aporte">("ocurrido");
  return (
    <aside className="mon-cierre" role="dialog" aria-labelledby="mon-cierre-t" data-testid="cierre" data-vista={vista} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <div>
          <p>{vista === "ocurrido" ? "Impacto documentado posterior al evento" : "Reflexión para la preparación preventiva"}</p>
          <h2 id="mon-cierre-t">{vista === "ocurrido" ? "Megaincendio de Valparaíso, febrero de 2024" : "¿Qué habría aportado SAPI?"}</h2>
        </div>
        <button type="button" className="mon-btn" onClick={onClose} data-testid="cierre-cerrar">✕ Cerrar</button>
      </header>
      <div className="mon-cierre__tabs" role="tablist" aria-label="Partes del cierre">
        <button type="button" role="tab" className="mon-btn" aria-selected={vista === "ocurrido"} onClick={() => setVista("ocurrido")} data-testid="tab-ocurrido">Lo que ocurrió</button>
        <button type="button" role="tab" className="mon-btn" aria-selected={vista === "aporte"} onClick={() => setVista("aporte")} data-testid="tab-aporte">¿Qué habría aportado SAPI?</button>
      </div>
      {vista === "ocurrido" ? <Ocurrido zona={zona} onZona={onZona} /> : <Aporte narr={narr} data={data} goes={goes} op19={op19} />}
      <button type="button" className="mon-btn" onClick={onDetalle} data-testid="cierre-detalle">Ver fuentes, revisiones y daños ambientales</button>
    </aside>
  );
}
