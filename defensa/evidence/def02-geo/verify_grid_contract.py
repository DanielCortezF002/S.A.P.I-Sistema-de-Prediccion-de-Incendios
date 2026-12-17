"""DEF-02 · Reproducción independiente de la auditoría de grilla (ML-03) y
generación del contrato geoespacial de las 50 celdas de SAPI Risk.

Autor: sapi-defensa-dashboard · 2026-12-04 · SOLO LECTURA del repo académico.

Independiente de `audit_grid_geometry.py` (ML-03): no lo importa ni copia;
reconstruye la geometría desde las constantes de `src/geo/grid.py` leídas con
`ast` (sin ejecutar el módulo) y la compara contra las funciones del módulo.
Usa solo la biblioteca estándar (csv, json, ast, hashlib, math).

Uso:
    python -I -B verify_grid_contract.py "C:/Proyecto SAPI/SAPI" <dir_salida>
Escribe en <dir_salida>: verify_grid_contract.txt, sapi_risk_cells_v1.json,
sapi_risk_cells_v1.geojson. No escribe nada en el repo (-B evita .pyc).
"""

from __future__ import annotations

import ast
import csv
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
REPO = Path(sys.argv[1] if len(sys.argv) > 1 else "C:/Proyecto SAPI/SAPI")
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else ".")
OUT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(REPO))

from src.geo import grid as g  # noqa: E402  (módulo bajo prueba)

GRID_PY = REPO / "src/geo/grid.py"
FIRMS = REPO / "artifacts/hito1/reproducibility/firms/nasa_firms_2021-08-30_2026-08-30.csv"
FIRMS_SHA = "a9a85db4431b3e54f936b724e4de5a7fbb0cc19f5721f5e1a344a192bf9bb271"
ASSET = REPO / "app/data/incendio_2024-02-03.csv"
STATIONS_PY = REPO / "src/procesamiento/station_catalog.py"
CONFIG_PY = REPO / "src/config.py"

lines: list[str] = []


def out(s: str = "") -> None:
    print(s)
    lines.append(s)


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def literal_constants(path: Path, names: set[str]) -> dict:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    found = {}
    for node in tree.body:
        target = None
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            target = node.targets[0]
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.value is not None:
            target = node.target
        if target is not None:
            n = target.id
            if n in names:
                try:
                    found[n] = ast.literal_eval(node.value)
                except ValueError:
                    pass
    return found


# ---------------------------------------------------------------- geometría propia
C = literal_constants(GRID_PY, {"BASE_LON", "BASE_LAT", "COLS", "ROWS", "STEP_LON", "STEP_LAT"})
BLON, BLAT, COLS, ROWS, SLON, SLAT = (C[k] for k in ("BASE_LON", "BASE_LAT", "COLS", "ROWS", "STEP_LON", "STEP_LAT"))


def my_cells() -> list[dict]:
    """Celda VP-i: fila = (i-1)//COLS (sur→norte), col = (i-1)%COLS (oeste→este)."""
    cells = []
    for i in range(1, COLS * ROWS + 1):
        row, col = divmod(i - 1, COLS)
        w = BLON + col * SLON
        s = BLAT + row * SLAT
        cells.append({"cell_id": f"VP-{i:03d}", "index": i, "row": row, "col": col,
                      "west": w, "south": s, "east": w + SLON, "north": s + SLAT})
    return cells


def m_per_deg_lon(lat: float) -> float:
    return 111_320.0 * math.cos(math.radians(lat))


def haversine_km(a1, o1, a2, o2) -> float:
    r = 6371.0088
    p1, p2 = math.radians(a1), math.radians(a2)
    dp, dl = p2 - p1, math.radians(o2 - o1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def main() -> int:
    head = subprocess.run(["git", "-C", str(REPO), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    out(f"repo HEAD            = {head}")
    out(f"src/geo/grid.py sha256 = {sha256(GRID_PY)}")
    fsha = sha256(FIRMS)
    out(f"FIRMS snapshot sha256  = {fsha} ({'OK' if fsha == FIRMS_SHA else 'DISTINTO'})")
    out(f"constantes leídas con ast: {C}")

    mine = my_cells()
    mod = {c["cell_id"]: c for c in g.all_cells()}

    # G1: all_cells() coincide con la geometría reconstruida (tolerancia de redondeo a 5 decimales)
    tol = 6e-6
    g1 = all(abs(m["west"] - mod[m["cell_id"]]["min_lon"]) < tol and abs(m["south"] - mod[m["cell_id"]]["min_lat"]) < tol
             and abs(m["east"] - mod[m["cell_id"]]["max_lon"]) < tol and abs(m["north"] - mod[m["cell_id"]]["max_lat"]) < tol
             for m in mine)
    out(f"\nG1 all_cells() == geometría reconstruida desde constantes (±{tol:g}°): {g1}")

    # G2: cell_center() frente al centroide del polígono
    corner = sum(g.cell_center(m["index"]) == (mod[m["cell_id"]]["min_lat"], mod[m["cell_id"]]["min_lon"]) for m in mine)
    dlat = {round(g.cell_center(m["index"])[0] - (m["south"] + m["north"]) / 2, 6) for m in mine}
    dlon = {round(g.cell_center(m["index"])[1] - (m["west"] + m["east"]) / 2, 6) for m in mine}
    out(f"G2 cell_center() == esquina SO del polígono en {corner}/50; desfase respecto al centroide lat={dlat} lon={dlon}")
    clat0 = BLAT + ROWS * SLAT / 2
    out(f"   desfase en metros ≈ {SLON / 2 * m_per_deg_lon(clat0):.0f} m E-O, {SLAT / 2 * 111_132:.0f} m N-S")

    # G3: assign_cell(centroide) y assign_cell(cell_center)
    ok_centroid = sum(g.assign_cell((m["south"] + m["north"]) / 2, (m["west"] + m["east"]) / 2) == m["cell_id"] for m in mine)
    ok_center = sum(g.assign_cell(*g.cell_center(m["index"])) == m["cell_id"] for m in mine)
    out(f"G3 assign_cell(centroide)==VP-i: {ok_centroid}/50 · assign_cell(cell_center)==VP-i: {ok_center}/50")

    # G4: bordes compartidos exactos tras el redondeo de all_cells()
    gaps = []
    for c in mod.values():
        i = int(c["cell_id"][3:])
        row, col = divmod(i - 1, COLS)
        if col < COLS - 1:
            e = mod[f"VP-{i + 1:03d}"]
            gaps.append(round(e["min_lon"] - c["max_lon"], 7))
        if row < ROWS - 1:
            n = mod[f"VP-{i + COLS:03d}"]
            gaps.append(round(n["min_lat"] - c["max_lat"], 7))
    out(f"G4 bordes compartidos: {len(gaps)}; distintos de 0 tras redondeo: {sum(x != 0 for x in gaps)} "
        f"(valores: {sorted(set(gaps))})")

    # G5: extensión de contains()/grid_bounds() frente a la unión de polígonos (por área real en grados²)
    lon_min, lon_max, lat_min, lat_max = g.grid_bounds()
    u = (min(c["min_lon"] for c in mod.values()), max(c["max_lon"] for c in mod.values()),
         min(c["min_lat"] for c in mod.values()), max(c["max_lat"] for c in mod.values()))
    frac = ((lon_max - lon_min) * (lat_max - lat_min)) / ((u[1] - u[0]) * (u[3] - u[2]))
    out(f"G5 grid_bounds()={tuple(round(x, 5) for x in (lon_min, lon_max, lat_min, lat_max))}")
    out(f"   unión polígonos ={tuple(round(x, 5) for x in u)} · fracción cubierta por contains(): {frac:.1%}")
    sx, sy = SLON * m_per_deg_lon(clat0), SLAT * 111_132
    out(f"   celda ≈ {sx:.0f} m × {sy:.0f} m = {sx * sy / 1e6:.2f} km² (no '{sx / 1000:.0f} km²' como rotula app.py:387)")

    # G6-G7: detecciones reales del evento 2024-02-02..05
    with FIRMS.open(newline="", encoding="utf-8") as fh:
        rows = [r for r in csv.DictReader(fh) if "2024-02-02" <= r["acq_date"] <= "2024-02-05"]
    pts = [(float(r["latitude"]), float(r["longitude"]), r["acq_date"]) for r in rows]

    def poly_hits(lat, lon):
        return [c["cell_id"] for c in mod.values()
                if c["min_lon"] <= lon <= c["max_lon"] and c["min_lat"] <= lat <= c["max_lat"]]

    def box_dashboard(lat, lon):  # regla de app/data/cell_firms.py, reescrita aquí
        for i in range(1, COLS * ROWS + 1):
            clat, clon = g.cell_center(i)
            if abs(lat - clat) <= SLAT / 2 and abs(lon - clon) <= SLON / 2:
                return f"VP-{i:03d}"
        return None

    def box_centroid(lat, lon):  # misma regla con el centroide real
        for m in mine:
            if abs(lat - (m["south"] + m["north"]) / 2) <= SLAT / 2 and abs(lon - (m["west"] + m["east"]) / 2) <= SLON / 2:
                return m["cell_id"]
        return None

    multi = sum(len(poly_hits(a, o)) > 1 for a, o, _ in pts)
    a_cell = [g.assign_cell(a, o) for a, o, _ in pts]
    d_cell = [box_dashboard(a, o) for a, o, _ in pts]
    k_cell = [box_centroid(a, o) for a, o, _ in pts]
    inside = sum(x is not None for x in a_cell)
    both = [(x, y) for x, y in zip(a_cell, d_cell) if x and y]
    out(f"\nG6 evento 2024-02-02..05: {len(pts)} detecciones en el snapshot; {multi} caen exactamente en un borde compartido")
    out(f"G7 dentro según assign_cell: {inside} · según contains(): {sum(g.contains(a, o) for a, o, _ in pts)} · "
        f"según caja de cell_firms.py: {sum(x is not None for x in d_cell)}")
    out(f"   assign_cell ≠ cell_firms.py en {sum(x != y for x, y in both)} de {len(both)} detecciones asignadas por ambas")
    agree_k = sum(x == y for x, y in zip(a_cell, k_cell))
    out(f"   assign_cell == caja centrada en el centroide real en {agree_k}/{len(pts)} (la corrección propuesta)")

    day = [(x, y) for (x, y, (_, _, d)) in zip(a_cell, d_cell, pts) if d == "2024-02-03"]
    cnt_a, cnt_d = {}, {}
    for x, y in day:
        if x:
            cnt_a[x] = cnt_a.get(x, 0) + 1
        if y:
            cnt_d[y] = cnt_d.get(y, 0) + 1
    diff = sorted(k for k in set(cnt_a) | set(cnt_d) if cnt_a.get(k, 0) != cnt_d.get(k, 0))
    out(f"   2024-02-03: {len(diff)} celdas con conteo distinto (pipeline vs dashboard):")
    for k in diff:
        out(f"     {k}: pipeline={cnt_a.get(k, 0):3d} dashboard={cnt_d.get(k, 0):3d}")

    # G8: cobertura del asset del dashboard (cifra de tests/test_grid.py)
    with ASSET.open(newline="", encoding="utf-8") as fh:
        ap = [(float(r["latitude"]), float(r["longitude"])) for r in csv.DictReader(fh)]
    out(f"\nG8 asset incendio_2024-02-03.csv ({len(ap)}): cobertura contains()={sum(g.contains(*p) for p in ap) / len(ap):.1%}, "
        f"polígonos={sum(g.assign_cell(*p) is not None for p in ap) / len(ap):.1%}")

    # G9: estación más cercana con cell_center vs centroide (afecta auditoria_integridad_datos.py:95)
    for (a, o, d), x, k in zip(pts, a_cell, k_cell):
        if x != k:
            out(f"   discrepancia centroide: {d} ({a}, {o}) assign_cell={x} caja_centroide={k} "
                f"polígonos que lo contienen={poly_hits(a, o)}")
    try:
        # Catálogo leído con ast (importar el módulo arrastra src.config → dotenv).
        from types import SimpleNamespace
        coords = literal_constants(STATIONS_PY, {"_CATASTRO_COORDS"})["_CATASTRO_COORDS"]
        wanted = literal_constants(CONFIG_PY, {"DMC_ESTACIONES_VALPARAISO"}).get("DMC_ESTACIONES_VALPARAISO", list(coords))
        cat = {k: SimpleNamespace(latitud=v[1], longitud=v[2]) for k, v in coords.items() if k in wanted}
        changed, deltas = [], []
        for m in mine:
            def nearest(lat, lon):
                return min(((haversine_km(lat, lon, s.latitud, s.longitud), k) for k, s in cat.items()),
                           key=lambda t: (round(t[0], 9), t[1]))
            dc, kc = nearest(*g.cell_center(m["index"]))
            dk, kk = nearest((m["south"] + m["north"]) / 2, (m["west"] + m["east"]) / 2)
            deltas.append(abs(dk - dc))
            if kc != kk:
                changed.append(f"{m['cell_id']}:{kc}->{kk}")
        out(f"\nG9 estaciones en el catálogo: {len(cat)}; celdas cuya estación más cercana cambia al usar el centroide: "
            f"{len(changed)} {changed}")
        out(f"   |Δ distancia| a la estación más cercana: máx {max(deltas):.2f} km, media {sum(deltas) / len(deltas):.2f} km")
        n330007 = sum(1 for m in mine
                      if min(cat.items(), key=lambda kv: (round(haversine_km((m['south'] + m['north']) / 2, (m['west'] + m['east']) / 2,
                                                                                  kv[1].latitud, kv[1].longitud), 9), kv[0]))[0] == "330007")
        out(f"   con centroide, celdas cuya estación más cercana es 330007: {n330007}/50 "
            f"(las {50 - n330007} restantes quedarían 'geográficamente incorrectas' si toda la meteo es de 330007)")
    except Exception as exc:  # noqa: BLE001
        out(f"\nG9 no evaluado: {type(exc).__name__}: {exc}")

    # ---------------------------------------------------------------- contrato
    contract = {
        "contract": "sapi-risk-cells", "version": "1.0.0-draft",
        "status": "BORRADOR DEF-02 — pendiente de acordar con Release (DEF-03) y ML-03",
        "source": {"repo_head": head, "file": "src/geo/grid.py", "sha256": sha256(GRID_PY), "constants": C},
        "crs": "EPSG:4326 (lon/lat en grados). Las celdas son rectángulos en grados, no cuadrados en EPSG:32719.",
        "indexing": "VP-{i:03d}; i = row*COLS + col + 1; row 0 = sur, col 0 = oeste",
        "assignment_rule": "Un punto pertenece a la celda cuyo rectángulo lo contiene con bordes inclusivos; "
                           "si cae en un borde compartido gana el menor índice (equivale a src.geo.grid.assign_cell).",
        "marker_rule": "Marcadores y etiquetas en el centroide del rectángulo; nunca en src.geo.grid.cell_center().",
        "cells": [],
    }
    feats = []
    for m in mine:
        c = mod[m["cell_id"]]
        cen = [round((c["min_lon"] + c["max_lon"]) / 2, 6), round((c["min_lat"] + c["max_lat"]) / 2, 6)]
        contract["cells"].append({"cell_id": m["cell_id"], "row": m["row"], "col": m["col"],
                                  "bbox": [c["min_lon"], c["min_lat"], c["max_lon"], c["max_lat"]],
                                  "centroid": cen})
        ring = [[c["min_lon"], c["min_lat"]], [c["max_lon"], c["min_lat"]], [c["max_lon"], c["max_lat"]],
                [c["min_lon"], c["max_lat"]], [c["min_lon"], c["min_lat"]]]
        feats.append({"type": "Feature", "id": m["cell_id"],
                      "properties": {"cell_id": m["cell_id"], "row": m["row"], "col": m["col"],
                                     "centroid_lon": cen[0], "centroid_lat": cen[1], "grid": "sapi-risk"},
                      "geometry": {"type": "Polygon", "coordinates": [ring]}})
    (OUT / "sapi_risk_cells_v1.json").write_text(json.dumps(contract, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "sapi_risk_cells_v1.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}), encoding="utf-8")
    out(f"\nContrato escrito: sapi_risk_cells_v1.json ({sha256(OUT / 'sapi_risk_cells_v1.json')[:16]}…), "
        f"sapi_risk_cells_v1.geojson ({sha256(OUT / 'sapi_risk_cells_v1.geojson')[:16]}…)")
    (OUT / "verify_grid_contract.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
