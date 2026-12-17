/**
 * Catálogo de evidencias de la presentación: copia tipada de DEF-01-CATALOGO-EVIDENCIAS.md (§2–§3)
 * y de la adenda 1 §6. Cada afirmación del deck cita estos IDs; una prueba unitaria impide citar
 * un ID que no esté aquí. Los SHA-256 son los del catálogo (2026-12-04); los documentos de
 * coordinación son vivos y deben recalcularse si Release los importa.
 *
 * EX-01 (`reports/metrics.json`) está EXCLUIDO: solo se cita el relato de su corrección, nunca sus valores.
 */
import type { Clase } from "../motor/tipos.ts";

export interface EvidenciaCatalogo {
  id: string;
  titulo: string;
  /** Ruta (repo académico, OUTBOX o archivo local). */
  ruta: string;
  /** Commit o lugar de origen. */
  origen: string;
  /** SHA-256 del archivo (null si es un registro en línea sin hash). */
  sha256: string | null;
  clase: Clase;
  /** Matiz del catálogo (exploratorio, documental…). */
  nota?: string;
  excluida?: boolean;
}

const ACAD = "repo académico @ fd371cc3";
const OUTBOX = "C:\\SAPI-COORDINACION\\OUTBOX";

export const EVIDENCIAS: EvidenciaCatalogo[] = [
  { id: "EV-01", titulo: "Informe Hito 2 (final)", ruta: "docs/hito2/INFORME_HITO2_FINAL.md", origen: ACAD, sha256: "5be2249e173c01b6e210a79b3270a654d5938885fd570d91328490384fca930b", clase: "real", nota: "documental; dice «H3 hexagonal» (D1), la grilla real es rectangular" },
  { id: "EV-02", titulo: "ADR-006: Modelo D congelado como baseline", ruta: "docs/adr/ADR-006.md", origen: ACAD, sha256: "f9215e049dbbb0f716d45bfa7a1bb65eaa3e418908213b74d25ca0ca262e9309", clase: "real", nota: "estado de la decisión: propuesto" },
  { id: "EV-03", titulo: "Reproducción SAPI-63", ruta: "docs/evidence/sapi63-reproduction-20261015/README.md", origen: ACAD, sha256: "492cdd01e002824431e39d3fce70f33f9101d78f826f38e3ae07dc0c94244768", clase: "real" },
  { id: "EV-04", titulo: "Reporte de viabilidad LSTM (sin entrenamiento)", ruta: "reports/sapi63_lstm_viability_report.json", origen: ACAD, sha256: "4cfa0f414fc3edbc5f661b75722e55a60985c658d11d89758705b791964e9789", clase: "real" },
  { id: "EV-05", titulo: "Metadatos del Modelo D", ruta: "models/prototype_model_d_metadata.json", origen: ACAD, sha256: "3a03fe962bd75c86e4d706638ffd8a1607385892033fc3230f41164ad37a32f2", clase: "real", nota: "prototipo exploratorio" },
  { id: "EV-06", titulo: "Reporte del megaevento 2024-02-03", ruta: "reports/megaevento_2024-02-03_report.json", origen: ACAD, sha256: "4420145f65e51b999897c2a4b6741a4d60f0821016cc54003b800b3e834a9c44", clase: "retrospectivo" },
  { id: "EV-07", titulo: "Trazabilidad de eventos h6", ruta: "reports/event_traceability_h6.csv", origen: ACAD, sha256: "3681a9ad508211727c9657a9774d9399ec87a6a3a54f9278ec170c0e066f7a44", clase: "retrospectivo", nota: "event_id es construcción del clustering, no incendio confirmado" },
  { id: "EV-08", titulo: "Model card del baseline", ruta: "docs/model_card_baseline.md", origen: ACAD, sha256: "f84864cc5b701f424e3be960132fe13f229447f90a9d6e1034fef4358198c8b9", clase: "real", nota: "exploratorio" },
  { id: "EV-09", titulo: "Experimento ABCD h6", ruta: "reports/experiment_abcd_h6_results.json", origen: ACAD, sha256: "20da64d2dda535610571d4359c3884acafb4bebe116c4685c2a71c7347f406e4", clase: "retrospectivo", nota: "PRELIMINAR — NO presentar como resultado científico; métricas solo en el Lab" },
  { id: "EV-10", titulo: "Manifiesto del dataset temporal h6", ruta: "reports/temporal_dataset_h6_manifest.json", origen: ACAD, sha256: "2c70fd629ac87f4f9c8ba5d39f4ff67ac648ec9e73b08599b38a3dd40f005e0c", clase: "real", nota: "el parquet no está versionado" },
  { id: "EV-11", titulo: "Certificación E2E OC-20261024", ruta: "reports/OC-E2E-20261024-CERTIFICACION.md", origen: ACAD, sha256: "8cb87fcb7d5c019642e1a5516c992e14df5b51c8cb9fa1bf04969c0d1bdac39c", clase: "real", nota: "no declara GO" },
  { id: "EV-12", titulo: "Corrida de cobertura", ruta: "reports/coverage_run.txt", origen: ACAD, sha256: "123a1f32b0ebf75b4e79def26d1a8566e58b936b00a7995d2d70eb29377eea25", clase: "real", nota: "fecha de corrida a confirmar; no sumar con otras cifras" },
  { id: "EV-13", titulo: "Acta de prueba móvil (01-09-2026)", ruta: "docs/acta-pruebas-aceptacion-usuario.md", origen: ACAD, sha256: "79455d17361b97b0de235116d6a130b8b8bb3e81e4945f2df2ffce0764a7c09d", clase: "real", nota: "autoevaluación del desarrollador, no usuario externo" },
  { id: "EV-14", titulo: "Matriz de riesgos Sprint 2", ruta: "docs/hito2/MATRIZ_RIESGOS_SPRINT2.md", origen: ACAD, sha256: "41fb0cdd7983684937bddd65d7df23374cae960613f42d4d4ac5cb4b260ac1f3", clase: "real" },
  { id: "EV-15", titulo: "Trazabilidad HU → CA → evidencias", ruta: "docs/hito2/TRAZABILIDAD_HU_CA_EVIDENCIAS.md", origen: ACAD, sha256: "e2ba7cdf1e22d882089c41fbda0d0f1a04b02c7d93d9ed1ca53f5182cb9f1e09", clase: "real" },
  { id: "EV-16", titulo: "Preguntas técnicas preparadas", ruta: "docs/defensa-academica/03-preguntas-defensa-tecnica.md", origen: ACAD, sha256: "3b5d01349a2d0eebbdfe73b7420e4d5272f1b5c6233ce506990adca6348ee9f3", clase: "real", nota: "revisar vigencia antes de usar" },
  { id: "EV-17", titulo: "Preguntas de comisión del Hito 2", ruta: "docs/hito2/PREGUNTAS_COMISION_Y_RESPUESTAS.md", origen: ACAD, sha256: "16e33f51f44187fac58b498390c61f38f068b4234da32d1c84fbe726062bcf1f", clase: "real", nota: "del Hito 2, no de la defensa" },
  { id: "EV-18", titulo: "Definición de la grilla (grid.py)", ruta: "src/geo/grid.py", origen: ACAD, sha256: "2546361756d4506bd648419adc50bb6a249deeb076781af63ead6010dd07cb0a", clase: "real", nota: "hash CRLF; blob git LF = f7535f05…8c21b (snapshot sapi-risk-cells)" },
  { id: "EV-19", titulo: "Runbook del primer refresco controlado", ruta: "docs/ops/FIRST-CONTROLLED-REFRESH.md", origen: ACAD, sha256: "a3bab4606f3e16b8c3ae88d6fb58d57863ce52b0cd0e02711cb4142d8782713b", clase: "real", nota: "escrito y probado, no ejecutado" },
  { id: "EX-01", titulo: "reports/metrics.json (EXCLUIDO)", ruta: "reports/metrics.json", origen: ACAD, sha256: "a4b0f2a64dc822428d6a16e5654de6f83f1463175427174d86ff40fff8fc87eb", clase: "real", nota: "solo el relato de la corrección (commit c22c9a1); nunca sus valores", excluida: true },
  { id: "EV-26", titulo: "Auditoría del dashboard (DEF-02)", ruta: "DEF-02-DASHBOARD.md", origen: OUTBOX, sha256: "b396c7b84f2503d4daabc9fae9db0e7edd860b571c62df631d54983fe85669c9", clase: "real", nota: "auditoría" },
  { id: "EV-27", titulo: "Aviso de defecto en cell_center", ruta: "ML-03-AVISO-DEFECTO-GRID.md", origen: OUTBOX, sha256: "d7fbaa191a30156864c736312ce09a86574f6d429d220b6d2a288f27617dbc66", clase: "real", nota: "auditoría" },
  { id: "EV-28", titulo: "Contrato de las 50 celdas (DEF-02)", ruta: "DEF-02-GEO/sapi_risk_cells_v1.json", origen: OUTBOX, sha256: "b94792829825a12b8eec19f269de6c04a9459cad6722e2cd686ad9239062c6a1", clase: "real", nota: "derivado de EV-18" },
  { id: "EV-30", titulo: "INV-01: tres estudios primarios verificados", ruta: "INV-01.md", origen: "C:\\SAPI-COORDINACION", sha256: "8e4d57e6fd3e45e0a1cab3f21478206352e6d113cfa3461991b140eea5380dfc", clase: "real", nota: "literatura; cifras solo atribuidas a cada estudio" },
  { id: "EV-31", titulo: "ML-05: veredicto previo al entrenamiento", ruta: "ML-05-VEREDICTO-PRE-ENTRENAMIENTO.md", origen: OUTBOX, sha256: "6d015f1dedbbe930a9b0d3c31f7e147356d002d313a93a54c1d51ee649c8ea80", clase: "pendiente_validacion", nota: "estado cambia; citar fecha (2026-12-04)" },
  { id: "EV-32", titulo: "ML-03: fundamento físico", ruta: "ML-03-FUNDAMENTO-FISICO.md", origen: OUTBOX, sha256: "c945b43a36e71a5d6a92c122a961925dc04434f67c1b00eaa64eea729a67451b", clase: "real", nota: "literatura + análisis" },
  { id: "EV-33", titulo: "ML-03: resultados del piloto", ruta: "ML-03-PILOTO-RESULTADOS.md", origen: OUTBOX, sha256: "6d7916f11de92fe32eccc4d7d54687b9767ba9ee6699a0485a60561ed886e7cc", clase: "retrospectivo", nota: "experimental; fuera de snapshots hasta ML-05" },
  { id: "EV-34", titulo: "Snapshot geo de Spread (MANIFEST)", ruta: "ML-03-SNAPSHOT-GEO-DEF02/MANIFEST.json", origen: OUTBOX, sha256: "36c5e15a96a1162538b454cdb964e3a8745d1ababc02d2f505f37304f83b2807", clase: "retrospectivo", nota: "experimental; FEDS = pendiente de validación" },
  { id: "EV-35", titulo: "Cronología satelital por objeto", ruta: "ML-03-SNAPSHOT-GEO-DEF02/cronologia_satelital_por_objeto.csv", origen: OUTBOX, sha256: "b3ab60da5db50a6129af0bf830a6521e9c4f05c8fdc795f729dc59cc76aa4856", clase: "retrospectivo", nota: "observación; nunca como predicción" },
  { id: "EV-36", titulo: "ExpoSmart facts.js (F-FIELD, F-OBJ-GENERAL)", ruta: "C:\\SAPI-EXPOSMART-2026\\data\\facts.js", origen: "ExpoSmart", sha256: "370af85137d041a14c36f7271935607f3b3181d0060b5e56a022483f76a456b7", clase: "real", nota: "declaración del autor" },
  { id: "EV-40", titulo: "Informe Hito 2 v2.0 (PDF)", ruta: "Informe_Hito_2_SAPI_Daniel_Cortez_v2.0.pdf (§5.1 p. 23–24; §9.7–9.8 p. 41)", origen: "archivo local del autor", sha256: "496ce9800c2e57731c73b935c6f5ba1ca08627ee95bdf0fb3665bdf9d5878307", clase: "real", nota: "documental" },
  { id: "EV-41", titulo: "Objetivos (Hito 3)", ruta: "docs/objetivos.md", origen: "repo académico @ e46b959", sha256: "aa1336c00ca38afbfaa77b87ce64a8b88f35ea6ec1746b7fd9c0c3cee191da5c", clase: "real" },
  { id: "EV-42", titulo: "Informe Hito 3 (borrador)", ruta: "docs/informe-hito3/INFORME_HITO3.md", origen: "repo académico @ 4fe698a", sha256: "b2cc0d22356b75c237549f1fbcd7b2d10a078b34032eb752539bdd8e3b4f0183", clase: "real", nota: "borrador" },
  { id: "EV-43", titulo: "Entrevista 4.ª Compañía Viña del Mar (25-11-2026)", ruta: "docs/sprint3/stakeholders/entrevista-4a-compania-bomberos-vina-20261125.md", origen: "repo académico @ 2fee322", sha256: "8cc3801748cc0287aad1b812da8a67e3c1ef27d05b79a66e8aaf8a0d5091d9f0", clase: "real", nota: "relato del autor" },
  { id: "EV-44", titulo: "Guion de la sesión La Cruz (no realizada)", ruta: "docs/actas/preparacion-sesion-la-cruz/guion.md", origen: "repo académico @ 327926f3", sha256: "05af4886d59f53f5c860f726c5b8a9933e5bc9c4a25e3d8b09e6dfa4201d4672", clase: "pendiente_validacion" },
  { id: "EV-45", titulo: "Planilla SUS (vacía)", ruta: "docs/sprint3/usabilidad/planilla-registro-sus.csv", origen: "repo académico @ 0e8ae8c8", sha256: "b9305bb1b2a6d5d0fbca8979d601989b0bc1d2c0de53b4b16bd0ea69abd89e5c", clase: "pendiente_validacion" },
  { id: "EV-46", titulo: "Gobernanza: KPI y aprobaciones", ruta: "docs/sprint3/gobernanza/criterio1-kpi-y-aprobaciones.md", origen: "repo académico @ 0e8ae8c8", sha256: "0dd53338cdcd9bc0a01aac9c7520fa9c27da5325bd2fda57e68a8868a0f6b1bf", clase: "real" },
  { id: "EV-47", titulo: "Jira SAPI-178, 179, 180 (lectura 2026-12-04)", ruta: "Jira (registro en línea)", origen: "Jira", sha256: null, clase: "real", nota: "backlog; sin hash" },
];

export const EVIDENCIA_POR_ID: ReadonlyMap<string, EvidenciaCatalogo> = new Map(EVIDENCIAS.map((e) => [e.id, e]));
