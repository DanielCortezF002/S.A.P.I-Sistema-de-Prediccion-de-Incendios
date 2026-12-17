/**
 * Estado de la presentación y reductor puro (comando → estado + efectos). El componente React
 * solo traduce eventos a comandos y ejecuta los efectos (pantalla completa, ventana de expositor,
 * almacenamiento). Así la lógica de navegación, menús, anexos y demos se prueba sin navegador.
 */
import { cronoAlternar, cronoNuevo, cronoReiniciar, cronoSeccion, type EstadoCrono } from "./cronometro.ts";
import {
  acotar,
  anterior,
  diapositivaDe,
  esAnexo,
  fin,
  iguales,
  indiceAnexos,
  indicePlano,
  inicio,
  irASeccion,
  seccionDe,
  siguiente,
} from "./motor.ts";
import { crearRetorno, destinoDemo, urlDemo, type Retorno } from "./retorno.ts";
import type { Comando, Modo } from "./teclado.ts";
import type { Deck, DemoId, Posicion } from "./tipos.ts";

export interface DemoAbierta {
  id: DemoId;
  /** URL efectiva con `?volver=` (null = ruta pendiente: se muestra el respaldo declarado). */
  url: string | null;
  retorno: Retorno;
}

export interface EstadoApp {
  pos: Posicion;
  menu: "indice" | "demos" | "ayuda" | null;
  pantalla: "negro" | "blanco" | null;
  hud: boolean;
  /** Panel de expositor en la misma ventana (respaldo si no hay segunda ventana). */
  panelExpositor: boolean;
  demo: DemoAbierta | null;
  /** Dónde estaba antes de entrar a anexos (Esc / A vuelven ahí). */
  origenAnexo: Posicion | null;
  crono: EstadoCrono;
  durMin: number | null;
  selIndice: number;
  selDemo: number;
  /** true tras un retorno: la próxima pintura no anima el cambio de zoom. */
  sinTransicion: boolean;
  /** Se incrementa con `R` (reinicia animaciones / recarga la demo). */
  reinicio: number;
}

export type Accion =
  | Comando
  | { tipo: "ir"; pos: Posicion; sinTransicion?: boolean }
  | { tipo: "duracion"; min: number | null }
  | { tipo: "panel-expositor" };

export type Efecto = "pantalla-completa" | "abrir-expositor" | "guardar-retorno" | "borrar-retorno";

export const COLUMNAS_INDICE = 4;

export function estadoInicial(deck: Deck, pos: Posicion = inicio(), durMin: number | null = null): EstadoApp {
  const p = acotar(deck, pos);
  return {
    pos: p,
    menu: null,
    pantalla: null,
    hud: false,
    panelExpositor: false,
    demo: null,
    origenAnexo: null,
    crono: cronoNuevo(seccionDe(deck, p).clave),
    durMin,
    selIndice: 0,
    selDemo: 0,
    sinTransicion: true,
    reinicio: 0,
  };
}

export function modoDe(e: EstadoApp): Modo {
  if (e.pantalla) return "pantalla";
  if (e.menu === "ayuda") return "ayuda";
  if (e.menu === "indice") return "indice";
  if (e.menu === "demos") return "demos";
  if (e.demo) return "demo-abierta";
  return "normal";
}

function mover(deck: Deck, e: EstadoApp, pos: Posicion, ahora: number, extra: Partial<EstadoApp> = {}): EstadoApp {
  const p = acotar(deck, pos);
  const clave = seccionDe(deck, p).clave;
  return { ...e, ...extra, pos: p, crono: cronoSeccion(e.crono, clave, ahora), sinTransicion: extra.sinTransicion ?? false };
}

function abrirDemo(deck: Deck, e: EstadoApp, id: DemoId, ancla?: string): { estado: EstadoApp; efectos: Efecto[] } {
  const demo = deck.demos.find((d) => d.id === id);
  if (!demo) return { estado: e, efectos: [] };
  const retorno = crearRetorno(deck, e.pos);
  const destino = destinoDemo(demo, ancla);
  return {
    estado: { ...e, menu: null, demo: { id, url: destino ? urlDemo(destino, retorno) : null, retorno } },
    efectos: ["guardar-retorno"],
  };
}

export function reducir(deck: Deck, e: EstadoApp, a: Accion, ahora: number): { estado: EstadoApp; efectos: Efecto[] } {
  const listo = (estado: EstadoApp, efectos: Efecto[] = []) => ({ estado, efectos });
  const lista = indicePlano(deck);

  switch (a.tipo) {
    case "siguiente": {
      if (e.demo || e.menu || e.pantalla) return listo(e);
      const p = siguiente(deck, e.pos);
      if (iguales(p, e.pos)) return listo(e);
      const n = mover(deck, e, p, ahora);
      const dia = diapositivaDe(deck, p);
      // Beat "play": la demo se dispara con el clicker al llegar al beat de acción.
      if (dia.accion && dia.accion.beat === p.b) return abrirDemo(deck, n, dia.accion.demo);
      return listo(n);
    }
    case "anterior":
      if (e.demo || e.menu || e.pantalla) return listo(e);
      return listo(mover(deck, e, anterior(deck, e.pos), ahora));
    case "inicio":
      return listo(mover(deck, e, inicio(), ahora, { origenAnexo: null }));
    case "fin":
      return listo(mover(deck, e, fin(deck), ahora, { origenAnexo: null }));
    case "seccion": {
      const p = irASeccion(deck, a.clave);
      return p ? listo(mover(deck, e, p, ahora, { origenAnexo: null })) : listo(e);
    }
    case "ir":
      return listo(mover(deck, e, a.pos, ahora, { menu: null, sinTransicion: a.sinTransicion ?? false, origenAnexo: esAnexo(deck, a.pos) ? e.origenAnexo ?? e.pos : null }));
    case "anexos": {
      if (esAnexo(deck, e.pos)) {
        return listo(mover(deck, e, e.origenAnexo ?? inicio(), ahora, { origenAnexo: null }));
      }
      return listo(mover(deck, e, { s: indiceAnexos(deck), d: 0, b: 0 }, ahora, { origenAnexo: e.pos }));
    }
    case "escape":
      if (e.panelExpositor) return listo({ ...e, panelExpositor: false });
      if (e.hud) return listo({ ...e, hud: false });
      if (esAnexo(deck, e.pos)) return listo(mover(deck, e, e.origenAnexo ?? inicio(), ahora, { origenAnexo: null }));
      return listo(e);
    case "indice": {
      const i = lista.findIndex((x) => x.pos.s === e.pos.s && x.pos.d === e.pos.d);
      return listo({ ...e, menu: "indice", selIndice: Math.max(0, i) });
    }
    case "demos":
      return listo({ ...e, menu: "demos", selDemo: 0 });
    case "ayuda":
      return listo({ ...e, menu: "ayuda" });
    case "cerrar":
      if (e.pantalla) return listo({ ...e, pantalla: null });
      return listo({ ...e, menu: null });
    case "mover": {
      if (e.menu === "indice") {
        const n = e.selIndice + a.dx + a.dy * COLUMNAS_INDICE;
        return listo({ ...e, selIndice: Math.min(Math.max(0, n), lista.length - 1) });
      }
      if (e.menu === "demos") {
        const n = (e.selDemo + a.dy + deck.demos.length) % deck.demos.length;
        return listo({ ...e, selDemo: n });
      }
      return listo(e);
    }
    case "elegir": {
      if (e.menu === "indice") {
        const ent = lista[e.selIndice];
        if (!ent) return listo(e);
        return reducir(deck, e, { tipo: "ir", pos: ent.pos }, ahora);
      }
      if (e.menu === "demos") {
        const d = deck.demos[e.selDemo];
        return d ? abrirDemo(deck, e, d.id) : listo(e);
      }
      return listo(e);
    }
    case "elegir-demo": {
      const d = deck.demos[a.i];
      return d ? abrirDemo(deck, e, d.id) : listo(e);
    }
    case "abrir-demo":
      return abrirDemo(deck, e, a.demo, a.ancla);
    case "volver-demo": {
      if (!e.demo) return listo(e);
      const r = e.demo.retorno;
      return { estado: mover(deck, { ...e, demo: null }, r.pos, ahora, { sinTransicion: true }), efectos: ["borrar-retorno"] };
    }
    case "crono":
      return listo({ ...e, crono: cronoAlternar(e.crono, ahora) });
    case "crono-reiniciar":
      return listo({ ...e, crono: cronoReiniciar(e.crono) });
    case "duracion":
      return listo({ ...e, durMin: a.min !== null && a.min > 0 && a.min <= 240 ? a.min : null });
    case "negro":
      return listo({ ...e, pantalla: e.pantalla === "negro" ? null : "negro" });
    case "blanco":
      return listo({ ...e, pantalla: e.pantalla === "blanco" ? null : "blanco" });
    case "hud":
      return listo({ ...e, hud: !e.hud });
    case "reiniciar":
      return listo({ ...e, pos: e.demo ? e.pos : { ...e.pos, b: 0 }, reinicio: e.reinicio + 1, sinTransicion: true });
    case "pantalla-completa":
      return listo(e, ["pantalla-completa"]);
    case "expositor":
      return listo(e, ["abrir-expositor"]);
    case "panel-expositor":
      return listo({ ...e, panelExpositor: !e.panelExpositor });
    case "ignorar":
      return listo(e);
  }
}
