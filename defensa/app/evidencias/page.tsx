import type { Metadata } from "next";
import { manifest } from "@shared/data";
import { DataTag } from "@shared/ui/DataTag";
import { PedidosList } from "@dashboard/PedidosList";
import "@dashboard/dashboard.css";

export const metadata: Metadata = { title: "Evidencias · SAPI Defensa 2026" };

export default function EvidenciasPage() {
  return (
    <section className="page page--wide evidencias">
      <h1>Evidencias</h1>
      <p>
        Inventario de <code>data/MANIFEST.json</code>. Origen: {manifest.origen.repo} @{" "}
        <span className="mono">{manifest.origen.sha}</span>.
      </p>
      <h2>Snapshots ({manifest.snapshots.length})</h2>
      <ul className="evidence-list" data-testid="snapshot-list">
        {manifest.snapshots.map((s) => (
          <li key={s.id} id={s.id}>
            <strong>{s.id}</strong> · <span className="mono">{s.archivo}</span>
            <br />
            <DataTag clase={s.clase} fuente={s.fuente} sha256={s.sha256} refId={s.id} />
            <br />
            <span className="mono small">sha256 origen {s.sha256}</span>
            <br />
            <span className="mono small">sha256 snapshot {s.sha256_archivo}</span>
          </li>
        ))}
      </ul>
      <h2>Archivos de evidencia ({manifest.evidencias.length})</h2>
      <ul className="evidence-list" data-testid="evidence-list">
        {manifest.evidencias.map((e) => (
          <li key={e.id} id={e.id}>
            <strong>{e.titulo}</strong> · <span className="mono">{e.ruta}</span> · {e.bytes} B
            <br />
            <DataTag clase={e.clase} fuente={e.fuente} sha256={e.sha256} refId={e.id} {...(e.rotulo ? { rotulo: e.rotulo } : {})} />
            <br />
            <span className="mono small">sha256 {e.sha256}</span>
          </li>
        ))}
      </ul>
      <h2>Pedidos de snapshot y límites de cobertura</h2>
      <PedidosList />
    </section>
  );
}
