"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { EMISOR, IMPACTO, UNIDAD, fecha, nf, visibles } from "./impacto.ts";
import type { Certeza, Indicador } from "./impacto.ts";
import { fmtChile } from "./model.ts";
import { NARR } from "./datos.ts";
import { publicadaEn, publicadoHasta } from "./publicado.ts";

/** El texto del chip dice la certeza; el estilo del borde la refuerza (nunca solo color). */
function Chip({ c }: { c: Certeza }) {
  return <span className={`imp-chip imp-chip--${c.replace(" ", "-").toLowerCase()}`} title={IMPACTO.meta.certeza[c]}>{c}</span>;
}

function verFuente(id: string) {
  const d = document.getElementById("imp-fuentes") as HTMLDetailsElement | null;
  if (!d) return;
  d.open = true;
  document.getElementById(`imp-f-${id}`)?.scrollIntoView({ block: "center" });
}

function Fuentes({ ids }: { ids: string }) {
  return <>{ids.split(";").filter((x) => x.startsWith("S")).map((x) => (<button key={x} type="button" className="imp-ref" onClick={() => verFuente(x)} aria-label={`Ver la ficha de la fuente ${x}`}>{x}</button>))}</>;
}

const Cifra = ({ v, u }: { v: string; u: string }) => (<p className="imp-cifra"><b>{v}</b> <span>{u}</span></p>);

const obj = (i: Indicador) => i.valor as Record<string, number>;

/** Presentación específica de algunos indicadores; cualquier otro usa la genérica. */
const CUERPO: Record<string, (i: Indicador) => ReactNode> = {
  "H-FALLECIDOS": (i) => <p className="imp-linea">{nf(i.valor as number)} personas perdieron la vida</p>,
  "P-FIBE": (i) => <><Cifra v={nf(obj(i).hogares!)} u="hogares" /><Cifra v={nf(obj(i).personas!)} u="personas" /></>,
  "V-EMSN188": (i) => (
    <>
      <Cifra v={nf(i.valor as number)} u="edificaciones (satélite, área parcial)" />
      <p>{nf(i.desglose!.destruidas!)} destruidas · {nf(i.desglose!.danadas!)} dañadas · {nf(i.desglose!.posible_dano!)} con posible daño</p>
    </>
  ),
  "T-SUPERFICIE": (i) => {
    const r = i.rango!;
    return (
      <>
        <Cifra v={nf(i.valor as number)} u="ha" />
        <div className="imp-rango" aria-hidden="true"><i style={{ left: `${(((i.valor as number) - r.min) / (r.max - r.min)) * 100}%` }} /></div>
        <p>Otras mediciones del mismo incendio: entre {nf(r.min)} y {nf(r.max)} ha.</p>
        <details>
          <summary>Todas las mediciones</summary>
          <ul className="imp-rev">{i.alternativas!.map((a, k) => (<li key={k}><b>{typeof a.valor === "number" ? nf(a.valor) : a.valor}</b> ha · {a.emisor}{a.no_comparable ? " · NO comparable" : ""} · {a.certeza} <Fuentes ids={a.fuente} /></li>))}</ul>
        </details>
      </>
    );
  },
  "T-URBANO": (i) => <><Cifra v={nf(obj(i).formal_ha!)} u="ha edificadas formales" /><Cifra v={nf(obj(i).informal_ha!)} u="ha informales" /></>,
  "U-AGUA": (i) => <Cifra v={`~${nf(i.valor as number)}`} u="arranques" />,
  "A-COBERTURA": (i) => {
    const e = Object.entries(obj(i));
    const max = Math.max(...e.map((x) => x[1]));
    return <ul className="mon-bars">{e.map(([k, v]) => (<li key={k}><span>{k}</span><i style={{ width: `${(v / max) * 100}%` }} /><b>{nf(v)} ha</b></li>))}</ul>;
  },
  "A-BOSQUE-NATIVO": (i) => <><Cifra v={nf(obj(i).bosque_nativo_ha!)} u="ha de bosque nativo" /><Cifra v={nf(obj(i).palmares_ha!)} u="ha de palmares" /></>,
  "A-JARDIN-BOTANICO": (i) => <Cifra v={`${nf(obj(i).min_pct!)}–${nf(obj(i).max_pct!)} %`} u={i.unidad.replace("% de ~", "de unas ")} />,
};

function generico(i: Indicador): ReactNode {
  if (i.valor === null) return <p className="imp-sindato">Sin balance oficial localizado</p>;
  if (typeof i.valor === "number") return <Cifra v={nf(i.valor)} u={UNIDAD[i.id] ?? i.unidad} />;
  return <>{Object.entries(i.valor).map(([k, v]) => (<Cifra key={k} v={nf(v)} u={k.replaceAll("_", " ")} />))}</>;
}

function Dato({ i }: { i: Indicador }) {
  return (
    <article className="imp-dato" data-testid={`imp-${i.id}`}>
      <h4>{i.id === "H-FALLECIDOS" ? "Vidas perdidas" : i.id === "A-BOSQUE-NATIVO" ? "Bosque nativo y palmares (dos incendios)" : i.etiqueta}</h4>
      {(i.valor !== null && CUERPO[i.id]?.(i)) || generico(i)}
      <p className="imp-meta">
        <Chip c={i.certeza} /> {i.valor === null ? null : <>corte {fecha(i.fecha_corte)} · {EMISOR[i.id] ?? "ver fuente"} <Fuentes ids={i.fuente} /></>}
      </p>
      <details>
        <summary>Alcance y método</summary>
        {i.alcance_territorial !== "—" && <p>{i.alcance_territorial}</p>}
        <p>{i.metodologia}</p>
        {i.discrepancias && <p><b>Discrepancias:</b> {i.discrepancias}</p>}
      </details>
      {i.revisiones && (
        <details>
          <summary>Cifras anteriores y vigente ({i.revisiones.length})</summary>
          <ul className="imp-rev">
            {i.revisiones.map((r, k) => (<li key={k}>{fecha(r.fecha)}: <b>{typeof r.valor === "number" ? nf(r.valor) : r.valor}</b> {r.unidad ?? ""} {r.emisor ? `· ${r.emisor}` : ""} {r.nota ? `· ${r.nota}` : ""} <Fuentes ids={r.fuente} /></li>))}
          </ul>
        </details>
      )}
    </article>
  );
}

const GRUPOS: { titulo: string; dimensiones: string[] }[] = [
  { titulo: "Personas y hogares", dimensiones: ["personas", "perdidas_humanas"] },
  { titulo: "Vivienda y edificación", dimensiones: ["vivienda"] },
  { titulo: "Territorio", dimensiones: ["territorio"] },
  { titulo: "Servicios y educación", dimensiones: ["urbano", "educacion"] },
  { titulo: "Salud", dimensiones: ["salud"] },
  { titulo: "Ecosistemas", dimensiones: ["ambiente"] },
];

type Modo = "final" | "publicado";

/**
 * Panel de impacto documentado. «Balance final» no depende del reproductor. «Publicado hasta este momento» usa la
 * hora seleccionada solo para filtrar por fecha de publicación: no reparte ni anima los daños.
 */
export function ImpactoPanel({ tMs, onClose }: { tMs: number; onClose: () => void }) {
  const [modo, setModo] = useState<Modo>("final");
  const cerrar = useRef<HTMLButtonElement>(null);
  useEffect(() => cerrar.current?.focus(), []);
  const lista = visibles();
  const vidas = lista.find((i) => i.id === "H-FALLECIDOS");
  const publicado = publicadoHasta(tMs);
  const conDato = publicado.filter((p) => p.balance);
  const imagenes = IMPACTO.imagenes.filter((m) => modo === "final" || (publicadaEn(m.fecha_publicacion) ?? Infinity) <= tMs);

  return (
    <div className="imp" role="dialog" aria-modal="true" aria-labelledby="imp-titulo" data-testid="impacto" data-modo={modo}>
      <div className="imp__caja">
        <header>
          <div>
            <h2 id="imp-titulo">Impacto documentado · megaincendio de febrero de 2024</h2>
            <p>
              {modo === "final"
                ? "Balances publicados después del evento, cada uno con su fecha de corte. No es un conteo en tiempo real ni se reparte por hora."
                : `Solo lo publicado hasta el ${fmtChile(tMs)}. La hora es la de publicación de la fuente, no la del daño.`}
            </p>
            <div className="imp-modos" role="group" aria-label="Modalidad del panel">
              <button type="button" className={`mon-btn${modo === "final" ? " mon-btn--primary" : ""}`} aria-pressed={modo === "final"} onClick={() => setModo("final")} data-testid="imp-modo-final">Balance retrospectivo final</button>
              <button type="button" className={`mon-btn${modo === "publicado" ? " mon-btn--primary" : ""}`} aria-pressed={modo === "publicado"} onClick={() => setModo("publicado")} data-testid="imp-modo-publicado">Publicado hasta este momento</button>
            </div>
          </div>
          <button type="button" className="mon-btn" onClick={onClose} ref={cerrar} data-testid="impacto-cerrar">Cerrar</button>
        </header>

        {modo === "publicado" ? (
          <section data-testid="imp-publicado">
            {conDato.length === 0 && <p className="imp-linea" data-testid="imp-sin-balance">Sin balance documentado a esta hora</p>}
            <div className="imp-grid">
              {publicado.map(({ indicador: i, balance: b }) => (
                <article key={i.id} className="imp-dato" data-testid={`pub-${i.id}`}>
                  <h4>{b ? b.titulo : i.id === "H-FALLECIDOS" ? "Personas fallecidas" : i.etiqueta}</h4>
                  {b ? (
                    <>
                      <Cifra v={b.valor} u={b.unidad} />
                      <p className="imp-meta"><Chip c={b.certeza} /> publicado {fmtChile(b.publicadoMs)} · {b.emisor} <Fuentes ids={b.fuente} /></p>
                    </>
                  ) : <p className="imp-sindato">sin balance documentado</p>}
                </article>
              ))}
            </div>
          </section>
        ) : (
          <>
            {vidas && <section className="imp-vidas"><Dato i={vidas} /></section>}
            <div className="imp-grid">
              {GRUPOS.map((g) => {
                const its = lista.filter((i) => i.id !== "H-FALLECIDOS" && g.dimensiones.includes(i.dimension));
                return its.length === 0 ? null : (
                  <section key={g.titulo}>
                    <h3>{g.titulo}</h3>
                    {its.map((i) => (<Dato key={i.id} i={i} />))}
                    {g.dimensiones.includes("vivienda") && <p className="imp-aviso" data-testid="imp-unidades">Edificación, vivienda y hogar son unidades distintas: no se suman ni se comparan como si fueran lo mismo.</p>}
                  </section>
                );
              })}
            </div>
          </>
        )}

        {modo === "final" && (
          <section data-testid="imp-sectores" className="imp-sectores">
            <h3>Celdas VP con más edificaciones destruidas (EMSN188)</h3>
            <ul>
              {[...NARR.celdas].filter((x) => x.dano.destruido > 0).sort((a, b) => b.dano.destruido - a.dano.destruido).slice(0, 4).map((x) => (
                <li key={x.id}><b>{x.id}</b> {nf(x.dano.destruido)} destruidas · {nf(x.dano.danado)} dañadas · {nf(x.dano.posible)} posible daño</li>
              ))}
            </ul>
            <p className="imp-meta"><Chip c="VERIFIED" /> Copernicus EMSN188, fotointerpretación de imagen del 05-02-2024. Edificaciones en un área parcial: no son viviendas ni hogares.</p>
          </section>
        )}

        {imagenes.length > 0 && (
          <section className="imp-imgs">
            <h3>Imágenes satelitales</h3>
            <div>
              {imagenes.map((m) => (
                <figure key={m.id} data-testid={`imp-${m.id}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- exportación estática sin red: imagen local */}
                  <img src={m.web} alt={m.descripcion} />
                  <figcaption>
                    {m.id === "IMG02" && <b>Falso color SWIR: el rojo es superficie quemada, no fuego. </b>}
                    {m.descripcion.replace(". El rojo es superficie quemada, no fuego activo", "")}. {m.autor}. Licencia: {m.licencia}. Reducida de tamaño. <Chip c="PARTIAL" /> localización aproximada: la imagen no está georreferenciada.
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        <details id="imp-fuentes" className="imp-fuentes">
          <summary>Fuentes y huellas SHA-256 ({IMPACTO.fuentes.length})</summary>
          <ul>
            {IMPACTO.fuentes.map((f) => (
              <li key={f.id} id={`imp-f-${f.id}`}><b>{f.id}</b> {f.titulo} · {f.tipo}{f.publicada ? ` · publicada ${fecha(f.publicada.slice(0, 10))}` : ""}<small>{f.url}</small><code title={f.sha256}>SHA-256 {f.sha256.slice(0, 16)}…</code></li>
            ))}
          </ul>
        </details>
        <p className="imp-aviso">Este panel describe el impacto. No valida el modelo ni el monitor como herramienta operativa y no afirma que el sistema lo habría anticipado.</p>
      </div>
    </div>
  );
}
