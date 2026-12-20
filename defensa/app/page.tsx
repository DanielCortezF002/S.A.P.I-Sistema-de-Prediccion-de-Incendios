import Link from "next/link";
import { megaevento20240203, modelDMetadata, rankingT } from "@shared/data";
import { Metric, PageHeader, StatusPill } from "@shared/ui/Product";

const MODULES = [
  {
    href: "/operaciones/",
    title: "Centro de operaciones",
    text: "Mapa operacional de Valparaíso con la grilla SAPI Risk, capas, inspector de celdas, modelos y estado de la plataforma.",
  },
  {
    href: "/dashboard/",
    title: "Dashboard",
    text: "Mapa, matriz 10 × 5 y ranking retrospectivo del Modelo D (50 celdas), con procedencia trazable.",
  },
  {
    href: "/laboratorio/",
    title: "Laboratorio",
    text: "Experimento ABCD-H6, viabilidad LSTM y caso megaevento 2024: resultados preliminares, sin validación científica.",
  },
  {
    href: "/evidencias/",
    title: "Evidencias",
    text: "Centro de datos: evidencias con sha256, manifiestos y pedidos pendientes. Nada se presenta sin fuente verificable.",
  },
] as const;

export default function Home() {
  const r = rankingT.valor;
  const mega = megaevento20240203.valor;
  return (
    <section className="page page--wide home">
      <PageHeader eyebrow="Valparaíso · Plataforma territorial" title="SAPI · Inteligencia territorial">
        <p>
          Centro de operaciones para consultar riesgo territorial retrospectivo con evidencia verificable: cada dato lleva su
          fuente, su instante de observación y su estado científico. Funciona sin conexión, con snapshots versionados.
        </p>
        <p className="home__mode">
          <StatusPill kind="ok">Modo histórico · sin red</StatusPill>{" "}
          <span className="small">
            {modelDMetadata.valor.model_version} · ranking del {r.forecast_time.slice(0, 10)} · score relativo, no probabilidad
            calibrada.
          </span>
        </p>
      </PageHeader>

      <p className="home__principal">
        <strong>Interfaz principal de la versión académica:</strong>{" "}
        <Link href="/monitor/">Monitor territorial histórico</Link>
        <span className="small"> Reconstrucción descriptiva de febrero de 2024; no es una nueva validación del sistema predictivo.</span>
      </p>

      <dl className="home__metrics">
        <Metric label="Celdas SAPI Risk" value="50" detail="VP-001 … VP-050 · EPSG:4326" />
        <Metric label="Ranking histórico" value={r.forecast_time.slice(0, 10)} detail={`${r.model_version} · horizonte ${r.horizon_hours} h`} />
        <Metric
          label="Megaevento analizado"
          value={mega.fecha}
          detail={`${mega.n_detecciones_firms} detecciones FIRMS · ${mega.n_celdas_afectadas} celdas`}
        />
        <Metric label="LSTM" value="No entrenada" detail="Viabilidad INVIABLE con los datos actuales" />
      </dl>

      <ul className="module-grid">
        {MODULES.map((m) => (
          <li key={m.href} className="module-card">
            <h2>
              <Link href={m.href}>{m.title}</Link>
            </h2>
            <p>{m.text}</p>
          </li>
        ))}
      </ul>

      <p className="home__academic small">
        Material académico de la defensa: <Link href="/presentacion/">Presentación</Link> (navegación ← → PgUp PgDn). El
        producto SAPI no depende de ella para operar.
      </p>
    </section>
  );
}
