/**
 * Contenido del deck de defensa (DEF-01-NARRATIVA §3 + ADENDA-1). Datos tipados, sin JSX:
 * agregar o quitar diapositivas no toca el motor. Reglas duras:
 * - toda afirmación cita IDs del catálogo (`evidencias.ts`); lo que no existe va en `pendientes`;
 * - sin métricas de rendimiento en diapositivas (solo en el Lab con aviso PRELIMINAR);
 * - Modelo D = prototipo exploratorio; ranking relativo, no probabilidad calibrada;
 * - LSTM: no entrenada; piloto ML-03: no es un modelo de propagación entrenado;
 * - terreno: levantamiento de necesidades / acercamiento / demostración (no validación institucional).
 */
import { EVIDENCIAS } from "./evidencias.ts";
import type { Afirmacion, Clase, Deck, Diapositiva, Seccion } from "../motor/tipos.ts";

/** Nombre del sistema: un solo campo (ADENDA-1 §2, decisión provisional del propietario). */
export const NOMBRE_SISTEMA = "S.A.P.I. — Sistema de Alerta y Priorización de Incendios";

export const ROTULO_MODELO_D = "Prototipo exploratorio; ranking relativo, no probabilidad calibrada.";
export const ROTULO_SPREAD = "EXPERIMENTAL · RETROSPECTIVO · no es salida del Modelo D";
export const ROTULO_NO_ENTRENADO = "No es un modelo de propagación entrenado";
export const ROTULO_FIRMS = "FIRMS detecta anomalías térmicas; no confirma incendios.";
export const ROTULO_IGNICION = "La hora de ignición no se conoce; GOES da una cota superior (≤ 15:10 UTC).";
export const ROTULO_TERRENO =
  "Levantamiento de necesidades y demostraciones; no constituye validación institucional. La sesión de usabilidad (SUS) está pendiente.";
export const ROTULO_PRELIMINAR = "PRELIMINAR — NO presentar como resultado científico";

const af = (texto: string, ev: string[], clase: Clase, beat = 0, rotulo?: string): Afirmacion => ({
  texto,
  ev,
  clase,
  beat,
  ...(rotulo ? { rotulo } : {}),
});

const OBJETIVOS = [
  { id: "OE1", texto: "Desacoplar la inferencia de la presentación mediante servicios con contrato." },
  { id: "OE2", texto: "Persistir cada ejecución de forma idempotente y trazable en PostGIS." },
  { id: "OE3", texto: "Representar el score y sus empates con semántica explícitamente relativa." },
  { id: "OE4", texto: "Disponer de un entorno reproducible y una prueba E2E." },
  { id: "OE5", texto: "Evaluar si el enfoque con ML supera a baselines simples. (v2.0)" },
];

/** «Estado documentado» de la Tabla 8 del Informe Hito 2 v2.0 (EV-40, p. 23–24), literal. */
const ESTADO_OBJETIVOS: Record<string, string> = {
  OE1: "Cumplido (SAPI-54/55/56/57)",
  OE2: "Cumplido; replay sin duplicados",
  OE3: "Controles implementados; comprensión por usuarios no evaluada",
  OE4: "Respaldado por corrida local histórica; no equivale a clon limpio de entrenamiento",
  OE5: "Cumplido como evaluación exploratoria; criterio de éxito no alcanzado",
};

const secciones: Seccion[] = [
  {
    clave: "1",
    titulo: "Portada",
    zoom: "Z0",
    mensaje: "Título, autor, carrera, universidad, fecha.",
    peso: 2,
    prioridad: "E",
    evidencias: ["EV-40"],
    diapositivas: [
      {
        id: "portada",
        titulo: NOMBRE_SISTEMA,
        variante: "plena",
        escenario: { zoom: "Z0", capa: "contorno" },
        notas:
          "Saludo. Nombre provisional decidido por el propietario (ADENDA-1 §2): el inscrito no está verificado; si la comisión pregunta, los informes v2.0 e Hito 3 dicen «…de Riesgo de Incendios». Docentes sin cargo (no se atribuye «profesor guía»). Pulsar F para pantalla completa.",
        pendientes: ["Fecha de la defensa"],
      },
    ],
  },
  {
    clave: "2",
    titulo: "Problemática",
    zoom: "Z0",
    mensaje: "Cuando se ve el humo ya es tarde para decidir dónde mirar; la región necesita priorizar la vigilancia con información.",
    peso: 7,
    prioridad: "E",
    evidencias: ["EV-01"],
    diapositivas: [
      {
        id: "problema",
        titulo: "Cuando se ve el humo, ya es tarde para decidir dónde mirar",
        variante: "ficha",
        escenario: { zoom: "Z0", capa: "contorno" },
        afirmaciones: [
          af("Interfaz urbano-forestal de Valparaíso: relieve abrupto, matorral, pino y eucalipto, y viviendas sobre zonas de riesgo histórico.", ["EV-01"], "real"),
          af("Hay detecciones satelitales y estaciones meteorológicas, pero no una priorización espacial continua, reproducible y auditable.", ["EV-01"], "real", 1),
        ],
        notas: "EV-01 §2 (INFORME_HITO2_FINAL.md:55-73). Sin cifras de afectados ni de superficie: no tienen fuente en el repo.",
      },
      {
        id: "pregunta",
        titulo: "La pregunta operativa: ¿dónde mirar primero?",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        afirmaciones: [
          af("SAPI no predice con certeza un incendio: ordena relativamente 50 celdas para una ventana de 6 horas.", ["EV-01"], "real"),
          af("Grilla de análisis: 50 celdas de ≈ 3,8 × 3,9 km (≈ 14,9 km²).", ["EV-18", "EV-28"], "real", 1),
        ],
        notas: "Transición Z0→Z1: del encuadre regional al corredor donde está la grilla. La grilla se dibuja desde el snapshot sapi-risk-cells (grid.py @ 9e70867).",
      },
    ],
  },
  {
    clave: "3",
    titulo: "Objetivos",
    zoom: "Z1",
    mensaje: "Objetivo general y OE1–OE5; su estado se enciende en la sección 16.",
    peso: 6,
    prioridad: "E",
    evidencias: ["EV-40", "EV-41"],
    diapositivas: [
      {
        id: "objetivo-general",
        titulo: "Objetivo general",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        afirmaciones: [
          af(
            "«Diseñar e implementar un vertical slice reproducible de S.A.P.I. que produzca, persista y presente un ranking relativo de 50 celdas para un horizonte de 6 horas, con trazabilidad de insumos y versiones, verificable mediante pruebas funcionales, de integración y extremo a extremo.»",
            ["EV-40", "EV-41"],
            "real",
          ),
        ],
        notas: "Redacción oficial idéntica en v2.0 §5.1, docs/objetivos.md (e46b959) y ExpoSmart. Las líneas ML-02/ML-03 NO se agregan al objetivo: son investigación complementaria (secciones 8 y 9).",
      },
      {
        id: "objetivos-especificos",
        titulo: "Objetivos específicos",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        bajada: "Tabla 8 del Informe Hito 2 v2.0 · el estado se muestra en la sección 16",
        objetivos: OBJETIVOS.map((o) => ({ ...o })),
        afirmaciones: [af("Objetivos específicos según la Tabla 8 del Informe Hito 2 v2.0.", ["EV-40"], "real")],
        notas: "Los marcadores quedan apagados aquí: se encienden en 16 con el «estado documentado» de la Tabla 8. OE5 (v2.0) reformulado tras la revisión docente.",
      },
    ],
  },
  {
    clave: "4",
    titulo: "Fundamento científico",
    zoom: "Z1",
    mensaje: "Dos familias de modelos: boosting tabular y redes recurrentes; con desbalance severo las recurrentes tienden a colapsar.",
    peso: 7,
    prioridad: "C",
    evidencias: ["EV-01", "EV-30"],
    enlace: "evidencias",
    diapositivas: [
      {
        id: "familias",
        titulo: "Dos familias de modelos",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        afirmaciones: [
          af("Boosting de árboles sobre variables tabulares (familia del Modelo D).", ["EV-01"], "real"),
          af("Redes recurrentes (LSTM/GRU) sobre secuencias temporales.", ["EV-01"], "real", 1),
          af("Con desbalance severo, las recurrentes tienden a colapsar: puente a la sección 8.", ["EV-01"], "real", 2),
        ],
        notas: "EV-01 §4 (:99-143). Si se comprime: «Probamos si una red recurrente era viable; la sección 8 dice por qué no lo es hoy».",
      },
      {
        id: "inv01",
        titulo: "Tres estudios primarios verificados (INV-01)",
        variante: "tabla",
        escenario: { zoom: "Z1", capa: "contorno" },
        tabla: {
          columnas: ["Estudio", "Región", "Horizonte", "Validación"],
          filas: [
            ["Liu et al. 2024", "Suroeste de China", "Series de 7 días; sin antelación fija", "80/20 en 2015–2017; 2018 para predicción"],
            ["Becker, Natel y Nowack 2026", "Mediterráneo", "1 día", "15 particiones temporales, 2006–2022"],
            ["Liang, Zhang y Wang 2019", "Alberta, Canadá", "Escala final, al inicio del incendio", "70/30 con Kennard–Stone"],
          ],
          ev: ["EV-30"],
          clase: "real",
          rotulo: "Literatura: sus resultados son de cada estudio, no de SAPI",
        },
        notas: "Las cifras de los estudios solo se citan atribuidas (anexo A4). Ninguna se pone junto a SAPI.",
      },
    ],
  },
  {
    clave: "5",
    titulo: "Fuentes de datos",
    zoom: "Z1",
    mensaje: "DMC (una estación), NASA FIRMS VIIRS S-NPP 375 m y Copernicus DEM; FIRMS detecta anomalías térmicas, no confirma incendios.",
    peso: 7,
    prioridad: "E",
    evidencias: ["EV-01", "EV-08", "EV-26"],
    enlace: "evidencias",
    diapositivas: [
      {
        id: "fuentes",
        titulo: "Tres fuentes, con sus límites",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        afirmaciones: [
          af("DMC: una sola estación (330007), un dato regional; nunca «por celda».", ["EV-01", "EV-26"], "real"),
          af("NASA FIRMS VIIRS S-NPP, 375 m nominal.", ["EV-01", "EV-08"], "real", 1),
          af("Copernicus DEM: elevación, pendiente y orientación.", ["EV-01", "EV-08"], "real", 2),
        ],
        rotulos: [{ texto: ROTULO_FIRMS, tipo: "aviso" }],
        notas: "EV-26: el dashboard anterior mostraba la meteorología de una estación como si fuera por celda; aquí se corrige. La ubicación de la estación no se dibuja (coordenadas fuera del catálogo).",
      },
      {
        id: "grilla",
        titulo: "La grilla: 50 rectángulos, no hexágonos",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("10 × 5 rectángulos lon/lat (EPSG:4326); VP-001 al suroeste.", ["EV-18", "EV-28"], "real"),
          af("Marcador en el centroide de cada celda, nunca en cell_center().", ["EV-27", "EV-28"], "real", 1),
          af("El informe del Hito 2 dice «H3 hexagonal»; la geometría real es la de grid.py.", ["EV-01", "EV-18"], "real", 2),
        ],
        notas: "Discrepancia D1. Mapa dibujado desde el snapshot (C1: 50/50 marcadores dentro de su celda). cell_center devuelve la esquina SO (EV-27).",
      },
    ],
  },
  {
    clave: "6",
    titulo: "Arquitectura",
    zoom: "ZS",
    mensaje: "De monolito Streamlit (Hito 1) a 4 servicios desacoplados con persistencia trazable.",
    peso: 8,
    prioridad: "C",
    evidencias: ["EV-01", "EV-11"],
    enlace: "arquitectura",
    diapositivas: [
      {
        id: "plano",
        titulo: "Cuatro servicios desacoplados",
        variante: "plano",
        escenario: { zoom: "ZS" },
        plano: {
          nodos: [
            { id: "u", etiqueta: "Usuario", col: 0, fila: 1 },
            { id: "st", etiqueta: "Streamlit v2", detalle: "presentación", col: 1, fila: 1 },
            { id: "be", etiqueta: "Spring Boot 3", detalle: "orquestador", col: 2, fila: 1, beat: 1 },
            { id: "ml", etiqueta: "FastAPI + Modelo D", detalle: "inferencia", col: 3, fila: 0, beat: 1 },
            { id: "db", etiqueta: "PostgreSQL 15 + PostGIS 3.4", detalle: "persistencia", col: 3, fila: 2, beat: 1 },
          ],
          aristas: [
            { de: "u", a: "st" },
            { de: "st", a: "be", etiqueta: "GET /api/v1/ranking", beat: 1 },
            { de: "be", a: "ml", etiqueta: "POST /predict", beat: 1 },
            { de: "be", a: "db", etiqueta: "JDBC", beat: 1 },
          ],
          ev: ["EV-01"],
          clase: "real",
        },
        afirmaciones: [
          af("Hito 1: monolito Streamlit. Hito 2: 4 servicios en Docker, red privada.", ["EV-01"], "real"),
          af("score_semantics = relative_rank y scientific_model_validation = false por contrato y CHECK SQL.", ["EV-01"], "real", 2),
        ],
        notas: "EV-01 §7 (:163-195). Contratos OpenAPI fijados por hash (check F7). ADR-001/002/003/004/009/010; ADR-011 propuesto, sin firma.",
      },
    ],
  },
  {
    clave: "7",
    titulo: "Modelo D",
    zoom: "Z2",
    mensaje: "HistGradientBoosting, 25 variables, horizonte 6 h, congelado desde Hito 1; ranking relativo, no probabilidad calibrada.",
    peso: 9,
    prioridad: "E",
    evidencias: ["EV-05", "EV-08", "EV-01", "EV-02"],
    enlace: "risk",
    diapositivas: [
      {
        id: "modelo-d",
        titulo: "Modelo D: un ordenamiento relativo",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("HistGradientBoostingClassifier, horizonte T+6 h, congelado como baseline.", ["EV-05", "EV-02"], "real"),
          af("Entrenamiento 2021-08-30 → 2026-08-29: 362 883 filas, 107 positivas.", ["EV-05"], "real", 1),
        ],
        rotulos: [{ texto: ROTULO_MODELO_D, tipo: "prototipo" }],
        enlace: "risk",
        notas: "Leer el rótulo literal (aviso de EV-05). Metadatos desde el snapshot modelo-d-metadata. No se ejecuta ni reentrena el modelo en esta plataforma.",
      },
      {
        id: "celda",
        titulo: "Una celda, 25 variables",
        variante: "ficha",
        escenario: { zoom: "Z3", capa: "risk", foco: "VP-038" },
        bajada: "VP-038 elegida solo para mostrar la estructura",
        afirmaciones: [af("25 variables en 4 grupos (columnas del artefacto):", ["EV-05"], "real")],
        rotulos: [{ texto: ROTULO_MODELO_D, tipo: "prototipo" }],
        pendientes: [
          "Posición de VP-038 en el ranking (no hay snapshot de ranking)",
          "«Ningún árbol usa la regla 30-30-30» (re-verificar en el repo)",
        ],
        enlace: "risk",
        notas: "Los grupos se calculan desde feature_columns del snapshot: 2 historial, 4 actuales, 16 rezagos, 3 topográficas. La regla 30-30-30 está en la entrada (meteo_*_regla_30_30_30).",
      },
    ],
  },
  {
    clave: "8",
    titulo: "Investigación RNN/LSTM",
    zoom: "Z2",
    mensaje: "Estudio de viabilidad reproducido: LSTM no viable hoy; no entrenada.",
    peso: 7,
    prioridad: "E",
    evidencias: ["EV-02", "EV-03", "EV-04", "EV-31"],
    enlace: "lab",
    diapositivas: [
      {
        id: "viabilidad",
        titulo: "¿Hay datos para una LSTM?",
        variante: "tabla",
        escenario: { zoom: "Z2", capa: "risk" },
        tabla: {
          columnas: ["Indicador", "Valor reproducido"],
          filas: [
            ["Filas positivas", "107"],
            ["Desbalance positivo : negativo", "1 : 3390"],
            ["Folds walk-forward sin positivos en test", "26 de 49"],
            ["Positivos concentrados en un solo día", "21,5 %"],
          ],
          beatsFilas: [0, 0, 1, 1],
          ev: ["EV-03", "EV-04"],
          clase: "real",
          rotulo: "Análisis de viabilidad sin entrenamiento",
        },
        notas: "EV-03: reproducción independiente (no re-auditó la construcción del dataset). El README dice «XGBoost» (D2): el modelo es HistGradientBoosting.",
      },
      {
        id: "lstm-conclusion",
        titulo: "Un resultado negativo válido",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("Con estos datos, una LSTM no es viable hoy; por eso no se entrenó.", ["EV-02", "EV-03"], "real"),
          af("ML-02 (RNN/LSTM) sigue en NO GO al 2026-12-04: sin config, split_manifest ni tests.", ["EV-31"], "pendiente_validacion", 1),
        ],
        rotulos: [{ texto: "LSTM: no entrenada", tipo: "aviso" }],
        enlace: "lab",
        notas: "Descartar una hipótesis con instrumentación es un resultado. Fecha del veredicto: 2026-12-04 (estado vivo).",
      },
    ],
  },
  {
    clave: "9",
    titulo: "Investigación física de propagación",
    zoom: "Z2",
    mensaje: "De «no viable con los datos originales» a «viable como estudio de caso con datos nuevos».",
    peso: 6,
    prioridad: "C",
    evidencias: ["EV-32", "EV-33", "EV-34"],
    enlace: "spread",
    diapositivas: [
      {
        id: "fisica",
        titulo: "Propagación: qué exige la física",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "spread" },
        afirmaciones: [
          af("Enfoques revisados: Rothermel, autómatas celulares, ConvLSTM.", ["EV-32"], "real"),
          af("Con los datos originales (una estación, solo S-NPP, sin combustibles ni perímetros, celdas de ~3,8 km) no es viable.", ["EV-32"], "real", 1),
        ],
        rotulos: [{ texto: ROTULO_SPREAD, tipo: "experimental" }],
        notas: "EV-32 §8.3. La malla Spread (375 m) es otra grilla: nunca comparte capa ni leyenda con Risk (DEF-02 §4).",
      },
      {
        id: "piloto",
        titulo: "Piloto fase A (feb-2024)",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "spread" },
        afirmaciones: [
          af("171 archivos (1105 MB, sha256 171/171); malla de 17 202 celdas (141 × 122, 375 m nominal), 16 pasos VIIRS.", ["EV-33"], "retrospectivo", 0, "EXPERIMENTAL"),
          af("Viable como estudio de caso retrospectivo: avance solo como proxy por detecciones; la ignición exacta requiere CONAF.", ["EV-33"], "retrospectivo", 1, "EXPERIMENTAL"),
        ],
        rotulos: [
          { texto: ROTULO_SPREAD, tipo: "experimental" },
          { texto: ROTULO_NO_ENTRENADO, tipo: "aviso" },
        ],
        pendientes: ["Objetos FEDS (criterio sin congelar por ML-05) y generalizar (≥ 5 eventos independientes)"],
        enlace: "spread",
        notas: "Cifras de procedencia del piloto (adquisición y malla), no resultados de un modelo. Febrero de 2024 es solo evaluación; columnas posteriores al evento no son entradas.",
      },
    ],
  },
  {
    clave: "10",
    titulo: "Evaluación histórica",
    zoom: "Z2",
    mensaje: "Dónde está la señal: el megaevento concentra 23 de 107 positivos; los folds tienen soporte desigual; las métricas exploratorias no son evidencia predictiva.",
    peso: 9,
    prioridad: "E",
    evidencias: ["EV-06", "EV-07", "EV-09", "EV-35"],
    enlace: "lab",
    diapositivas: [
      {
        id: "senal",
        titulo: "Dónde está la señal",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("Un día concentra 23 de 107 positivos (21,5 %): 14 celdas y 26 episodios.", ["EV-06"], "retrospectivo"),
          af("Los event_id son una construcción del agrupamiento, no incendios confirmados.", ["EV-07"], "retrospectivo", 1),
        ],
        notas: "EV-06/EV-07. No se muestran conteos por celda de feb-2024 que vengan de cell_firms.py (defecto cell_center, D7).",
      },
      {
        id: "folds",
        titulo: "Soporte por fold: muy desigual",
        variante: "tabla",
        escenario: { zoom: "Z2", capa: "risk" },
        tabla: {
          columnas: ["Fold (año de test)", "2022", "2023", "2024", "2025", "2026"],
          filas: [["Positivos en test", "24", "19", "46", "7", "10"]],
          ev: ["EV-09"],
          clase: "retrospectivo",
          rotulo: ROTULO_PRELIMINAR,
        },
        afirmaciones: [af("Ningún fold cumple el criterio de éxito acordado; las métricas se ven solo en el Laboratorio.", ["EV-09"], "retrospectivo", 0, "PRELIMINAR")],
        enlace: "lab",
        notas: "Las métricas NO van en la diapositiva. Si preguntan: abrir el Laboratorio (D) y leer el aviso PRELIMINAR literal.",
      },
      {
        id: "cronologia",
        titulo: "2 de febrero de 2024: qué vio cada satélite",
        variante: "tabla",
        escenario: { zoom: "Z2", capa: "risk" },
        tabla: {
          columnas: ["Hora UTC", "Sensor", "Observación"],
          filas: [
            ["15:10", "GOES-16 (~2–3 km, cada 10 min)", "Primer píxel en Las Tablas"],
            ["17:47", "NOAA-20 VIIRS (375 m)", "Primera detección VIIRS"],
            ["18:38", "S-NPP VIIRS (375 m)", "Primera detección S-NPP: la única fuente que usa SAPI hoy"],
          ],
          beatsFilas: [0, 1, 2],
          ev: ["EV-35", "EV-33"],
          clase: "retrospectivo",
          rotulo: "Observación, no predicción",
        },
        rotulos: [{ texto: ROTULO_IGNICION, tipo: "aviso" }],
        notas: "D8: el reporte del megaevento fecha la primera detección el 03-02 05:56 (filtro por día calendario); la trazabilidad y ML-03 muestran 18:38 UTC del 02-02.",
      },
    ],
  },
  {
    clave: "11",
    titulo: "Demostración",
    zoom: "Z2",
    mensaje: "El sistema en funcionamiento: mapa, ranking, detalle de celda; replay del evento.",
    peso: 12,
    prioridad: "E",
    evidencias: ["EV-28", "EV-34"],
    enlace: "risk",
    diapositivas: [
      {
        id: "d1-risk",
        titulo: "D1 · SAPI Risk: mapa y detalle de celda",
        variante: "demo",
        escenario: { zoom: "Z3", capa: "risk", foco: "VP-038" },
        afirmaciones: [af("Dashboard de la plataforma con las 50 celdas del snapshot.", ["EV-28", "EV-18"], "real")],
        accion: { beat: 1, demo: "risk" },
        enlace: "risk",
        notas: "Avanzar (→ o clicker) abre la demo; →, ← o Esc vuelven exactamente aquí. Respaldo: capturas del dashboard real.",
      },
      {
        id: "d2-spread",
        titulo: "D2 · SAPI Spread: replay de febrero de 2024",
        variante: "demo",
        escenario: { zoom: "Z2", capa: "spread" },
        afirmaciones: [af("Malla experimental separada de Risk; sin correspondencia entre grillas.", ["EV-34"], "retrospectivo", 0, "EXPERIMENTAL")],
        rotulos: [{ texto: ROTULO_SPREAD, tipo: "experimental" }],
        accion: { beat: 1, demo: "spread" },
        enlace: "spread",
        notas: "Ruta /spread aún no existe en la base: se abre el respaldo declarado («pendiente»).",
      },
      {
        id: "d3-ilustrativo",
        titulo: "D3 · Laboratorio ilustrativo",
        variante: "demo",
        escenario: { zoom: "Z2", capa: "contorno" },
        afirmaciones: [af("Autómata celular de ExpoSmart con preset 30-30-30: escenario sintético.", ["EV-36"], "simulado", 0, "SIMULADO")],
        rotulos: [{ texto: "SIMULADO — escenario sintético", tipo: "simulado" }],
        accion: { beat: 1, demo: "lab-ilustrativo" },
        enlace: "lab-ilustrativo",
        notas: "Opcional (O): primera en caer si hay atraso. El motor de ExpoSmart no se copió en la Fase 1: respaldo «pendiente».",
      },
    ],
  },
  {
    clave: "12",
    titulo: "Pruebas y calidad",
    zoom: "Z4",
    mensaje: "Pruebas por capas, cobertura y E2E físico, con lo que pasó y lo que quedó parcial o bloqueado.",
    peso: 6,
    prioridad: "C",
    evidencias: ["EV-11", "EV-12", "EV-01"],
    enlace: "evidencias",
    diapositivas: [
      {
        id: "pruebas",
        titulo: "Cifras con fecha y fuente, sin sumar",
        variante: "tabla",
        escenario: { zoom: "Z4" },
        tabla: {
          columnas: ["Qué", "Cifra", "Fuente"],
          filas: [
            ["Pruebas Python pasadas · cobertura", "221 · 84,07 % (umbral 80 %)", "coverage_run.txt (fecha a confirmar)"],
            ["Pruebas Java", "163", "Certificación E2E 24-10-2026"],
            ["Merge gate", "5 de 6 subpuertas", "Informe Hito 2 §9"],
          ],
          ev: ["EV-12", "EV-11", "EV-01"],
          clase: "real",
          rotulo: "Fechas distintas: no se suman",
        },
        notas: "D3: nunca presentar un total. Guion Hito 2 decía 102 Python / 137 Java: otra fecha.",
      },
      {
        id: "e2e",
        titulo: "E2E físico y un caso de integridad",
        variante: "ficha",
        escenario: { zoom: "Z4" },
        afirmaciones: [
          af("E2E Edge → Streamlit → Spring → FastAPI → PostGIS: CA1, CA3 y CA4 validados; CA2 parcial.", ["EV-11"], "real"),
          af("CA5 y la corrida operacional: bloqueados. La certificación no declara GO.", ["EV-11"], "real", 1),
          af("Valores copiados de un mock en reports/metrics.json: detectados y retirados (c22c9a1). No se muestran.", ["EX-01"], "real", 2),
        ],
        notas: "EX-01 está EXCLUIDO: solo el relato de la corrección, jamás sus valores.",
      },
    ],
  },
  {
    clave: "13",
    titulo: "Gestión del proyecto",
    zoom: "ZS",
    mensaje: "Sprints, 14 historias / 58 SP, lo cerrado y lo abierto con su causa; riesgos.",
    peso: 4,
    prioridad: "C",
    evidencias: ["EV-40", "EV-14", "EV-15", "EV-46"],
    enlace: "evidencias",
    diapositivas: [
      {
        id: "gestion",
        titulo: "Compromiso, cierre y riesgos",
        variante: "ficha",
        escenario: { zoom: "ZS" },
        afirmaciones: [
          af("Sprint 2: 58 SP en 14 historias. Cerrados en Jira: 55 SP; 34 de los 47 SP Must respaldados.", ["EV-40"], "real"),
          af("La aceptación la registró el autor contra la DoD; no hubo aceptación de un usuario externo.", ["EV-40", "EV-46"], "real", 1),
          af("19 riesgos; siguen abiertos 4 de decisión humana, 1 en change-control (ADV-05) y 2 estructurales.", ["EV-14", "EV-01"], "real", 2),
        ],
        notas: "D11: se usa v2.0 §9.7 (más reciente). El informe final del Hito 2 dice 37 SP de 9 historias; el guion, 12 finalizadas.",
      },
    ],
  },
  {
    clave: "14",
    titulo: "Validación con usuarios",
    zoom: "Z1",
    mensaje: "Levantamiento de necesidades y demostraciones; no hay validación formal ni adopción.",
    peso: 3,
    prioridad: "C",
    evidencias: ["EV-40", "EV-43", "EV-44", "EV-45", "EV-47", "EV-13", "EV-36"],
    diapositivas: [
      {
        id: "terreno",
        titulo: "Terreno: alcance y límites",
        variante: "tabla",
        escenario: { zoom: "Z1", capa: "contorno" },
        tabla: {
          columnas: ["Fecha", "Actividad", "Clasificación"],
          filas: [
            ["17-11-2026", "Presentación al comandante, Bomberos de La Cruz", "Demostración + levantamiento de necesidades"],
            ["19-11-2026", "Visita al cuartel de Bomberos de Viña del Mar", "Acercamiento territorial"],
            ["25-11-2026", "Entrevista telefónica, 4.ª Compañía de Viña del Mar", "Levantamiento de necesidades"],
            ["—", "Quillota (declaración del autor)", "Acercamiento territorial"],
          ],
          ev: ["EV-40", "EV-43", "EV-36"],
          clase: "real",
          rotulo: "Relato del autor; sin acta firmada",
        },
        rotulos: [{ texto: ROTULO_TERRENO, tipo: "aviso" }],
        pendientes: ["Sesión de usabilidad con La Cruz (SUS pendiente, planilla vacía)"],
        notas: "Necesidades → Jira SAPI-178/179/180 como trabajo futuro (EV-47). VIPER ONE: S.A.P.I. como complemento; no prometer integración. No decir que La Cruz validó o aprobó.",
      },
      {
        id: "terreno-fotos",
        titulo: "Cuarteles visitados",
        variante: "ficha",
        escenario: { zoom: "Z1", capa: "contorno" },
        imagenes: [
          { recurso: "la-cruz", alt: "Trabajo de campo con Bomberos de La Cruz (Región de Valparaíso)", pie: "La Cruz", ev: ["EV-36"] },
          { recurso: "vina", alt: "Trabajo de campo con Bomberos de Viña del Mar (Región de Valparaíso)", pie: "Viña del Mar", ev: ["EV-36"] },
          { recurso: "quillota", alt: "Trabajo de campo con Bomberos de Quillota (Región de Valparaíso)", pie: "Quillota", ev: ["EV-36"] },
        ],
        afirmaciones: [af("Prueba móvil del 01-09-2026: autoevaluación del desarrollador, no usuario externo.", ["EV-13"], "real")],
        rotulos: [{ texto: ROTULO_TERRENO, tipo: "aviso" }],
        notas: "Fotos de ExpoSmart (assets/field @ 8185559, identificación confirmada por el autor). Las fotos 18266/18272/18287 no se localizaron.",
      },
    ],
  },
  {
    clave: "15",
    titulo: "Limitaciones",
    zoom: "Z2",
    mensaje: "Lo que no se puede afirmar y por qué.",
    peso: 4,
    prioridad: "E",
    evidencias: ["EV-01", "EV-08", "EV-27", "EV-31"],
    diapositivas: [
      {
        id: "limites-modelo",
        titulo: "Lo que no se puede afirmar (1/2)",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("El modelo no tiene validación científica (scientific_model_validation = false).", ["EV-01", "EV-08"], "real"),
          af("El megaevento domina la señal: 21,5 % de los positivos en un día.", ["EV-06"], "retrospectivo", 1),
          af("Meteorología de una sola estación para toda la grilla.", ["EV-26"], "real", 2),
        ],
        notas: "Limitaciones de método.",
      },
      {
        id: "limites-operacion",
        titulo: "Lo que no se puede afirmar (2/2)",
        variante: "ficha",
        escenario: { zoom: "Z2", capa: "risk" },
        afirmaciones: [
          af("El refresco operacional no se ha ejecutado; ADV-05 sigue abierto; freeze sin PASS global.", ["EV-19", "EV-14", "EV-01"], "real"),
          af("cell_center() devuelve la esquina SO: afecta conteos del dashboard, no al Modelo D.", ["EV-27"], "real", 1),
          af("Comparación ML-01 vs ML-02: NO GO al 2026-12-04.", ["EV-31"], "pendiente_validacion", 2),
        ],
        notas: "Limitaciones de operación y de las líneas ML.",
      },
    ],
  },
  {
    clave: "16",
    titulo: "Conclusiones",
    zoom: "Z0",
    mensaje: "Cumplimiento por objetivo según evidencia, y trabajo futuro.",
    peso: 3,
    prioridad: "E",
    evidencias: ["EV-40", "EV-01", "EV-47"],
    diapositivas: [
      {
        id: "cumplimiento",
        titulo: "Cumplimiento por objetivo",
        variante: "ficha",
        escenario: { zoom: "Z0", capa: "contorno" },
        bajada: "Estado documentado · Tabla 8, Informe Hito 2 v2.0",
        objetivos: OBJETIVOS.map((o, i) => ({ ...o, estado: ESTADO_OBJETIVOS[o.id] as string, beat: i })),
        afirmaciones: [af("Estados según la Tabla 8 del Informe Hito 2 v2.0.", ["EV-40"], "real")],
        notas: "Se encienden uno por beat. Los estados son los documentados en v2.0; no se reinterpretan.",
      },
      {
        id: "futuro",
        titulo: "Trabajo futuro",
        variante: "ficha",
        escenario: { zoom: "Z0", capa: "contorno" },
        afirmaciones: [
          af("Ejecutar el primer refresco controlado DMC/FIRMS (runbook escrito, no ejecutado); resolver ADV-05.", ["EV-01", "EV-19"], "real"),
          af("Necesidades del terreno como backlog: grifos, centros de acopio, modo tercer monitor (SAPI-178/179/180).", ["EV-47"], "real", 1),
          af("Líneas ML y Spread: siguen sujetas a ML-05; no se anticipan resultados.", ["EV-31", "EV-33"], "pendiente_validacion", 2),
        ],
        notas: "Cerrar volviendo al encuadre regional (Z0). Agradecer y abrir preguntas (A = anexos).",
      },
    ],
  },
];

// ——— Anexos (fuera del tiempo) ———
const FILAS_CATALOGO = 9;
const catalogo: Diapositiva[] = [];
for (let i = 0; i < EVIDENCIAS.length; i += FILAS_CATALOGO) {
  const parte = EVIDENCIAS.slice(i, i + FILAS_CATALOGO);
  const total = Math.ceil(EVIDENCIAS.length / FILAS_CATALOGO);
  catalogo.push({
    id: `catalogo-${i / FILAS_CATALOGO + 1}`,
    titulo: `Catálogo de evidencias (${i / FILAS_CATALOGO + 1}/${total})`,
    variante: "tabla",
    escenario: { zoom: "Z4" },
    tabla: {
      columnas: ["ID", "Evidencia", "Clase", "SHA-256"],
      filas: parte.map((e) => [e.id, e.titulo, e.excluida ? "EXCLUIDO" : e.clase, e.sha256 ? `${e.sha256.slice(0, 12)}…` : "sin hash"]),
      ev: parte.map((e) => e.id),
      clase: "real",
      rotulo: "DEF-01-CATALOGO-EVIDENCIAS + adenda 1 §6",
    },
    notas: "Rutas completas y advertencias en DEF-01-CATALOGO-EVIDENCIAS.md.",
  });
}

const anexos: Seccion = {
  clave: "A",
  titulo: "Anexos",
  zoom: "Z4",
  mensaje: "Respaldo para preguntas: variables, arquitectura, model card, literatura, riesgos y catálogo.",
  peso: 0,
  prioridad: "O",
  anexo: true,
  evidencias: ["EV-05", "EV-08", "EV-14", "EV-16", "EV-17", "EV-30"],
  diapositivas: [
    {
      id: "a1-variables",
      titulo: "A1 · Las 25 variables del Modelo D",
      variante: "ficha",
      escenario: { zoom: "Z4" },
      afirmaciones: [af("Columnas exactas del artefacto congelado (feature_columns).", ["EV-05"], "real")],
      rotulos: [{ texto: ROTULO_MODELO_D, tipo: "prototipo" }],
      notas: "Lista generada desde el snapshot modelo-d-metadata.",
    },
    {
      id: "a2-adr",
      titulo: "A2 · Decisiones de arquitectura (ADR)",
      variante: "tabla",
      escenario: { zoom: "ZS" },
      tabla: {
        columnas: ["ADR", "Decisión", "Estado"],
        filas: [
          ["001 / 002", "Desacoplamiento en microservicios", "Informe Hito 2 §7"],
          ["003", "Persistencia PostGIS", "Informe Hito 2 §7"],
          ["004", "Orquestación Docker Compose", "Informe Hito 2 §7"],
          ["006", "Modelo D congelado como baseline", "Propuesto"],
          ["009 / 010", "Modo reproducible; cliente HTTP y timeouts", "Informe Hito 2 §7"],
          ["011", "Proveedor cloud", "Propuesto, sin firma"],
        ],
        ev: ["EV-01", "EV-02"],
        clase: "real",
      },
      notas: "EV-01 §7 y EV-02.",
    },
    {
      id: "a3-model-card",
      titulo: "A3 · Model card: uso permitido y pendientes",
      variante: "ficha",
      escenario: { zoom: "Z4" },
      afirmaciones: [
        af("Propósito, datos, target, 25 variables, protocolo walk-forward y limitaciones documentadas.", ["EV-08"], "real"),
        af("Validación científica: pendiente. No usar para decisiones operacionales.", ["EV-08", "EV-05"], "real"),
      ],
      rotulos: [{ texto: ROTULO_MODELO_D, tipo: "prototipo" }],
      notas: "§8 de la model card (métricas por fold) solo en el Lab con aviso PRELIMINAR.",
    },
    {
      id: "a4-inv01",
      titulo: "A4 · Fichas INV-01",
      variante: "tabla",
      escenario: { zoom: "Z4" },
      tabla: {
        columnas: ["Estudio", "Entradas", "Comparación"],
        filas: [
          ["Liu et al. 2024 (Forests 15(11))", "Meteorología, VOD, NDVI, relieve, distancias", "LSTM con atención vs. MLP y LSTM simple"],
          ["Becker, Natel y Nowack 2026 (ML: Earth 2)", "30 días de Mesogeos a 1 km", "RF, XGBoost, MLP, GRU, CNN, Transformer, GTN, TFT"],
          ["Liang, Zhang y Wang 2019 (IEEE Access 7)", "Meteorología en la ignición", "LSTM vs. BPNN y RNN"],
        ],
        ev: ["EV-30"],
        clase: "real",
        rotulo: "Resultados atribuidos a cada estudio (ver INV-01)",
      },
      notas: "Si piden cifras: leerlas de INV-01 citando tabla y estudio; nunca junto a SAPI.",
    },
    {
      id: "a5-riesgos",
      titulo: "A5 · Riesgos y preguntas preparadas",
      variante: "ficha",
      escenario: { zoom: "Z4" },
      afirmaciones: [
        af("Matriz de 19 riesgos del Sprint 2 con su estado.", ["EV-14"], "real"),
        af("Preguntas técnicas y de comisión preparadas (revisar vigencia: son del Hito 2).", ["EV-16", "EV-17"], "real"),
      ],
      notas: "Abrir los documentos en Evidencias si hace falta.",
    },
    ...catalogo,
  ],
};

export const deck: Deck = {
  portada: {
    nombreSistema: NOMBRE_SISTEMA,
    subtitulo: "Defensa de Título 2026",
    autor: "Daniel Gonzalo Cortez Fierro",
    docentes: ["César Cheuque", "Matías Vargas"],
    carrera: "Ingeniería en Computación e Informática · Facultad de Ingeniería · Sede Viña del Mar",
    universidad: "Universidad Andrés Bello",
    fecha: null,
    ev: ["EV-40"],
  },
  secciones,
  anexos,
  demos: [
    {
      id: "risk",
      titulo: "SAPI Risk · dashboard (D1)",
      ruta: "/dashboard/#celda/VP-038",
      estado: "disponible",
      clase: "real",
      respaldo: "Capturas del dashboard real (por grabar en el equipo de la defensa).",
    },
    {
      id: "spread",
      titulo: "SAPI Spread · replay feb-2024 (D2)",
      ruta: null,
      estado: "pendiente",
      clase: "retrospectivo",
      rotulo: ROTULO_SPREAD,
      respaldo: "Ruta /spread pendiente de DEF-02; datos reales de Spread pendientes de ML-05. Capturas del snapshot ML-03 por preparar.",
    },
    {
      id: "lab",
      titulo: "Laboratorio · experimentos históricos",
      ruta: "/laboratorio/",
      estado: "disponible",
      clase: "retrospectivo",
      rotulo: ROTULO_PRELIMINAR,
      respaldo: "Captura por experimento con su referencia en Evidencias.",
    },
    {
      id: "arquitectura",
      titulo: "Arquitectura",
      ruta: null,
      estado: "pendiente",
      clase: "real",
      respaldo: "Ruta /arquitectura aún no existe en la base: se muestra el plano estático de la sección 6.",
    },
    {
      id: "evidencias",
      titulo: "Evidencias · inventario con sha256",
      ruta: "/evidencias/",
      estado: "disponible",
      clase: "real",
      respaldo: "Catálogo estático en el anexo A (Z4).",
    },
    {
      id: "lab-ilustrativo",
      titulo: "Laboratorio ilustrativo (D3)",
      ruta: null,
      estado: "pendiente",
      clase: "simulado",
      rotulo: "SIMULADO — escenario sintético",
      respaldo: "Motor de ExpoSmart no copiado en la Fase 1: demo pendiente (se mostrará solo con rótulo SIMULADO).",
    },
  ],
};

/** Todo el texto visible del deck (para el escaneo de frases prohibidas). */
export function textosVisibles(d: Deck = deck): string[] {
  const out: string[] = [d.portada.nombreSistema, d.portada.subtitulo];
  for (const s of [...d.secciones, d.anexos]) {
    out.push(s.titulo, s.mensaje);
    for (const dia of s.diapositivas) {
      out.push(dia.titulo, dia.bajada ?? "");
      for (const a of dia.afirmaciones ?? []) out.push(a.texto, a.rotulo ?? "");
      if (dia.tabla) out.push(...dia.tabla.columnas, ...dia.tabla.filas.flat(), dia.tabla.rotulo ?? "");
      for (const n of dia.plano?.nodos ?? []) out.push(n.etiqueta, n.detalle ?? "");
      for (const r of dia.rotulos ?? []) out.push(r.texto);
      for (const p of dia.pendientes ?? []) out.push(p);
      for (const o of dia.objetivos ?? []) out.push(o.texto, o.estado ?? "");
      for (const i of dia.imagenes ?? []) out.push(i.alt, i.pie);
    }
  }
  for (const dm of d.demos) out.push(dm.titulo, dm.rotulo ?? "", dm.respaldo);
  return out.filter(Boolean);
}
