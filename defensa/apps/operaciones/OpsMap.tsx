"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { BBox, RiskCell } from "@shared/geo/geo-core";
import { GridMap } from "@dashboard/GridMap";
import type { CellFeature, LayerId } from "./model";

/**
 * Mapa operacional: MapLibre GL con cartografía OSM LOCAL (public/cartografia,
 * versionada con sha256). Sin teselas remotas ni glifos remotos: funciona
 * offline. Si el navegador no tiene WebGL, cae al mapa SVG propio (GridMap).
 */
export interface OpsMapProps {
  cells: readonly RiskCell[];
  features: { type: "FeatureCollection"; features: CellFeature[] };
  frame: BBox;
  visible: ReadonlySet<LayerId>;
  selected: string | null;
  onSelect: (id: string) => void;
}

type MapState = "cargando" | "listo" | "sin-webgl" | "error";

const C = {
  bg: "#0D1218",
  land: "#121A23",
  urban: "#1E2935",
  water: "#123A4D",
  road: "#3A4A5C",
  roadMajor: "#5B6E83",
  coast: "#7FD1E0",
  cell: "#7FD1E0",
  ambar: "#F2B544",
  fuego: "#FF7A29",
};

const CARTO_URL = "/cartografia/valparaiso-osm.json";

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

function style(): StyleSpecification {
  const empty = { type: "FeatureCollection", features: [] } as const;
  return {
    version: 8,
    sources: {
      osm: { type: "geojson", data: empty as unknown as GeoJSON.FeatureCollection },
      cells: { type: "geojson", data: empty as unknown as GeoJSON.FeatureCollection },
    },
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": C.bg } },
      { id: "base-urbano", type: "fill", source: "osm", filter: ["==", ["get", "kind"], "urban"], paint: { "fill-color": C.urban, "fill-opacity": 0.9 } },
      { id: "base-agua", type: "fill", source: "osm", filter: ["all", ["==", ["get", "kind"], "water"], ["==", ["geometry-type"], "Polygon"]], paint: { "fill-color": C.water } },
      {
        id: "base-vias",
        type: "line",
        source: "osm",
        filter: ["==", ["get", "kind"], "road"],
        paint: {
          "line-color": ["match", ["get", "highway"], ["motorway", "trunk", "primary"], C.roadMajor, C.road],
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, ["match", ["get", "highway"], ["motorway", "trunk"], 1.4, 0.4], 14, ["match", ["get", "highway"], ["motorway", "trunk"], 4, 1.4]],
        },
      },
      { id: "base-costa", type: "line", source: "osm", filter: ["==", ["get", "kind"], "coastline"], paint: { "line-color": C.coast, "line-width": 1.6, "line-opacity": 0.85 } },
      {
        id: "ranking-relleno",
        type: "fill",
        source: "cells",
        filter: [">", ["get", "band"], 0],
        paint: {
          "fill-color": C.ambar,
          "fill-opacity": ["match", ["get", "band"], 1, 0.42, 2, 0.3, 3, 0.2, 4, 0.12, 5, 0.06, 0.0],
        },
      },
      { id: "grilla-relleno", type: "fill", source: "cells", paint: { "fill-color": C.cell, "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.14, 0.02] } },
      { id: "grilla-borde", type: "line", source: "cells", paint: { "line-color": C.cell, "line-width": 0.8, "line-opacity": 0.55 } },
      {
        id: "megaevento-borde",
        type: "line",
        source: "cells",
        filter: ["==", ["get", "afectada"], true],
        paint: { "line-color": C.fuego, "line-width": 2.6 },
      },
      {
        id: "seleccion",
        type: "line",
        source: "cells",
        paint: { "line-color": "#FFFFFF", "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 3, 0] },
      },
    ],
  };
}

const LAYER_GROUPS: Partial<Record<LayerId, string[]>> = {
  base: ["base-urbano", "base-agua", "base-vias", "base-costa"],
  grilla: ["grilla-relleno", "grilla-borde"],
  ranking: ["ranking-relleno"],
  megaevento: ["megaevento-borde"],
};

export function OpsMap({ cells, features, frame, visible, selected, onSelect }: OpsMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const selRef = useRef<number | null>(null);
  const onSelectRef = useRef(onSelect);
  const [state, setState] = useState<MapState>("cargando");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Crear el mapa una vez.
  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    let map: MlMap | null = null;
    (async () => {
      if (!hasWebGL()) {
        // Diferido fuera del cuerpo síncrono del efecto para evitar cascadas de render.
        await Promise.resolve();
        if (!disposed) setState("sin-webgl");
        return;
      }
      const ml = (await import("maplibre-gl")).default;
      if (disposed || !host.current) return;
      map = new ml.Map({
        container: host.current,
        style: style(),
        bounds: [
          [frame[0], frame[1]],
          [frame[2], frame[3]],
        ],
        fitBoundsOptions: { padding: 24 },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        maxBounds: [
          [frame[0] - 0.25, frame[1] - 0.2],
          [frame[2] + 0.25, frame[3] + 0.2],
        ],
      });
      mapRef.current = map;
      map.touchZoomRotate.disableRotation();
      map.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
      map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-left");
      map.addControl(new ml.AttributionControl({ compact: true, customAttribution: "© colaboradores de OpenStreetMap (ODbL)" }), "bottom-right");
      map.on("error", (e) => {
        console.warn("[OpsMap]", e.error?.message ?? e);
      });
      let hover: number | null = null;
      map.on("load", async () => {
        if (!map || disposed) return;
        (map.getSource("cells") as GeoJSONSource).setData(features as unknown as GeoJSON.FeatureCollection);
        try {
          const res = await fetch(CARTO_URL);
          const osm = (await res.json()) as GeoJSON.FeatureCollection;
          if (disposed) return;
          (map.getSource("osm") as GeoJSONSource).setData(osm);
          for (const f of osm.features) {
            const p = f.properties as { kind?: string; place?: string; name?: string };
            if (p.kind !== "place" || !p.name || !(p.place === "city" || p.place === "town")) continue;
            const el = document.createElement("div");
            el.className = "ops-place";
            el.textContent = p.name;
            new ml.Marker({ element: el }).setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]).addTo(map);
          }
        } catch (err) {
          console.warn("[OpsMap] cartografía base no disponible", err);
        }
        setState("listo");
        setReady(true);
      });
      map.on("mousemove", "grilla-relleno", (e) => {
        const id = e.features?.[0]?.id;
        if (typeof id !== "number" || !map) return;
        if (hover !== null) map.setFeatureState({ source: "cells", id: hover }, { hover: false });
        hover = id;
        map.setFeatureState({ source: "cells", id }, { hover: true });
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "grilla-relleno", () => {
        if (hover !== null && map) map.setFeatureState({ source: "cells", id: hover }, { hover: false });
        hover = null;
        if (map) map.getCanvas().style.cursor = "";
      });
      map.on("click", "grilla-relleno", (e) => {
        const id = (e.features?.[0]?.properties as { cell_id?: string } | undefined)?.cell_id;
        if (id) onSelectRef.current(id);
      });
    })().catch((err) => {
      console.warn("[OpsMap] no se pudo iniciar el mapa", err);
      if (!disposed) setState("error");
    });
    return () => {
      disposed = true;
      map?.remove();
      mapRef.current = null;
    };
    // El mapa se crea una sola vez; datos y capas se sincronizan abajo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Datos de celdas (ranking según modelo).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("cells") as GeoJSONSource).setData(features as unknown as GeoJSON.FeatureCollection);
  }, [features, ready]);

  // Visibilidad de capas.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const [id, layers] of Object.entries(LAYER_GROUPS)) {
      for (const l of layers ?? []) map.setLayoutProperty(l, "visibility", visible.has(id as LayerId) ? "visible" : "none");
    }
    const places = host.current?.querySelectorAll<HTMLElement>(".ops-place") ?? [];
    places.forEach((p) => (p.style.display = visible.has("base") ? "" : "none"));
  }, [visible, ready]);

  // Selección.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (selRef.current !== null) map.setFeatureState({ source: "cells", id: selRef.current }, { selected: false });
    const f = features.features.find((x) => x.properties.cell_id === selected);
    selRef.current = f ? f.id : null;
    if (f) map.setFeatureState({ source: "cells", id: f.id }, { selected: true });
  }, [selected, features, ready]);

  if (state === "sin-webgl" || state === "error") {
    return (
      <div className="ops-map ops-map--fallback" data-testid="ops-map" data-map-state={state}>
        <p className="ops-map__notice">Vista esquemática: este navegador no dispone de WebGL para la cartografía base.</p>
        <GridMap cells={cells} selected={selected} onSelect={onSelect} highlight={new Set(features.features.filter((f) => f.properties.afectada && visible.has("megaevento")).map((f) => f.properties.cell_id))} />
      </div>
    );
  }

  const resetView = () => {
    mapRef.current?.fitBounds([
      [frame[0], frame[1]],
      [frame[2], frame[3]],
    ], { padding: 24 });
  };

  return (
    <div className="ops-map" data-testid="ops-map" data-map-state={state} data-visible-layers={[...visible].sort().join(",")}>
      <div ref={host} className="ops-map__canvas" role="region" aria-label="Mapa operacional de Valparaíso con la grilla SAPI Risk" />
      {state === "cargando" ? <p className="ops-map__loading">Cargando cartografía…</p> : null}
      <div className="ops-map__controls" role="group" aria-label="Controles del mapa">
        <button type="button" onClick={() => mapRef.current?.zoomIn()} disabled={!ready} data-testid="ops-zoom-in" aria-label="Acercar">
          +
        </button>
        <button type="button" onClick={() => mapRef.current?.zoomOut()} disabled={!ready} data-testid="ops-zoom-out" aria-label="Alejar">
          −
        </button>
        <button type="button" onClick={resetView} disabled={!ready} data-testid="ops-zoom-reset">
          Encuadrar
        </button>
      </div>
    </div>
  );
}
