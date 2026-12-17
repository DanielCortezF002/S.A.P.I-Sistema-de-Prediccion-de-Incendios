"""Ejecuta la Fase B sin consultar etiquetas ni modificar las fuentes."""
import argparse
import hashlib
import json
import os
from dataclasses import replace
from datetime import timedelta
from importlib.metadata import version
from pathlib import Path
import subprocess
import sys
import tempfile
from types import ModuleType
from unittest.mock import patch

import numpy as np
import pandas as pd
import sklearn

REV = "9b4f8142bb29069eec3a3ff6f0eff98b6f62a962"
MODEL = "ac017bef1f42a30ac74ba3e3787368c4418798b2d562adcfba01c923cff2173f"
FIRMS = "nasa_firms_2021-08-30_2026-08-30.csv"
DEMO = "artifacts/hito1/reproducibility"
DEM = "dc8c7cdd6bd688d5b562dfaa705f513a8d27320007398d3dcb842c6d648ce034"
REFERENCE = Path("C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-08/"
                 "MODELO-D-LSTM/evidencia/predict-reproducible-2026-09-01.json")
REFERENCE_SHA = "f55de2c47d55cc5ad34ed0dd504cdcf66592efed0ff4f365feac8331022d3a2f"
SCORE_FIELDS = ("cell_id", "score", "rank", "display_rank", "tie_group_size")
SOURCES = {
    f"data/processed/{FIRMS}": "a9a85db4431b3e54f936b724e4de5a7fbb0cc19f5721f5e1a344a192bf9bb271",
    f"{DEMO}/dem/grid_topography.csv": DEM,
    "data/raw/dmc_historico_330007_2023-12.json": "3d0d388f5ad0f03ce6cda1a0c7abbff9ad05303fbf0a2adf971784f2aad6ea44",
    "data/raw/dmc_historico_330007_2024-01.json": "972d1be8f099b6e34d29cf2d1686f39596854887eba12b7189c8223f5e00a7eb",
    "data/raw/dmc_historico_330007_2024-02.json": "a328e763df3bf81a719372c9a866391bc6d9b927efa5324e4f116e012a60c9eb",
}
LAGS = (0, 6, 12, 24, 48)
PREFIXES = ["meteo_actual" if lag == 0 else f"meteo_lag_{lag}h" for lag in LAGS]
TOPO = ["elevacion", "pendiente", "orientacion"]
FEATURES = ["historial_firms_count", "dias_desde_ultimo_evento"] + [
    f"{prefix}_{field}" for prefix in PREFIXES for field in ("temp", "hr", "viento", "regla_30_30_30")
] + TOPO


def require(valid, error):
    if not valid:
        raise ValueError(error)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_suffix(".tmp")
    pending.write_bytes(encoded(value) + b"\n")
    pending.replace(path)


def web_reference(path):
    data = path.read_bytes()
    require(digest(data) == REFERENCE_SHA, "Hash del ranking de referencia OP08")
    reference = json.loads(data)
    require(reference["schema_version"] == "sapi-ranking-v0"
            and reference["forecast_time"] == "2026-09-01T00:00:00Z"
            and reference["model_version"] == "prototype_model_d_v1", "Identidad del ranking OP08")
    return {
        "t_utc": reference["forecast_time"], "sha256": REFERENCE_SHA,
        "inputs_fingerprint": reference["inputs_fingerprint"],
        "rows": [{key: row[key] for key in SCORE_FIELDS} for row in reference["cells"]],
    }


def stage(repo, canonical, root):
    archive = root / "sapi.tar"
    subprocess.run([
        "git", "-C", str(repo), "archive", "--format=tar", f"--output={archive}", REV,
        "src", "models/prototype_model_d.pkl", "models/prototype_model_d_metadata.json",
    ], check=True)
    subprocess.run(["tar", "-xf", str(archive), "-C", str(root)], check=True)
    for path, expected in SOURCES.items():
        data = (canonical / path).read_bytes()
        require(digest(data) == expected, f"Identidad de fuente incorrecta: {path}")
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    model = "models/prototype_model_d.pkl"
    require(digest((canonical / model).read_bytes()) == MODEL == digest((root / model).read_bytes()), "Identidad del modelo")
    require(digest((canonical / DEMO / "firms" / FIRMS).read_bytes()) == SOURCES[f"data/processed/{FIRMS}"], "Baseline FIRMS y snapshot difieren")


def score(service, t, source_metadata):
    from src.procesamiento.episodes import _ignition_timestamps
    from src.procesamiento.temporal_features import build_regional_meteo_features

    # Captura oficial en modo legacy. Solo se redirige el DEM a la rama oficial
    # de lectura del CSV congelado. El snapshot DMC oficial excluye 2024.
    pin_topo = service._pin_topography
    with patch.object(service, "_pin_topography", lambda _: pin_topo(True)):
        captured = service.capture_scoring_inputs(t)
    require(captured.model_sha256 == MODEL, "Hash modelo durante captura")
    require(captured.model_metadata == source_metadata, "Ficha embebida no coincide con la de Git")
    require(captured.model_metadata["feature_columns"] == FEATURES, "Orden de variables de la ficha")
    require(list(captured.model_object.feature_names_in_) == FEATURES, "Orden de variables del estimador")
    require(captured.model_metadata["model_version"] == "prototype_model_d_v1"
            and captured.model_metadata["horizon_hours"] == 6
            and type(captured.model_object).__name__ == "HistGradientBoostingClassifier"
            and list(captured.model_object.classes_) == [0, 1], "Contrato del estimador y clase positiva")
    require(len(captured.dmc_files) == 3 and all(f.origin == "legacy" for f in captured.dmc_files), "Fuentes DMC")
    require(captured.firms_origin == "baseline", "Origen FIRMS")

    acq = _ignition_timestamps(captured.fires.acq_date, captured.fires.acq_time)
    meteo_past = captured.meteo_series.loc[captured.meteo_series.momento <= t]
    meteo = build_regional_meteo_features([t], meteo_past, lag_hours=LAGS).iloc[0]
    require(meteo.equals(captured.meteo_row), "DMC cambia al eliminar observaciones posteriores a T")
    inputs = replace(captured, fires=captured.fires.loc[acq < t],
                     meteo_series=meteo_past, meteo_row=meteo)
    # El prefijo causal se usa en el scoring. El constructor oficial con la
    # línea base completa debe devolver las mismas filas, incluidos timestamps.
    frame = service.build_feature_matrix(t, meteo, inputs)
    require(frame.equals(service.build_feature_matrix(t, captured.meteo_row, captured)), "Filas cambian al truncar FIRMS")
    require(len(frame) == frame.index.nunique() == 50, "Malla académica incompleta")
    dem_missing = frame[TOPO].isna()
    require(dem_missing.sum().tolist() == [20, 20, 20] and int(dem_missing.all(axis=1).sum()) == 20, "Cobertura DEM")
    require(not frame[FEATURES[2:-3]].isna().any().any(), "Datos meteorológicos faltantes")
    lag_audit = {}
    for lag, prefix in zip(LAGS, PREFIXES):
        target = t - timedelta(hours=lag)
        observed = meteo[f"{prefix}_momento"]
        require(target - timedelta(minutes=30) <= observed <= target, f"Causalidad DMC {lag}h")
        lag_audit[str(lag)] = {"observed_utc": observed.isoformat(), "target_utc": target.isoformat(),
                              "delta_minutes_vs_t": float(meteo[f"{prefix}_delta_minutos"])}
    hist = frame["historial_ultimo_evento_momento"]
    absent = hist.isna()
    require((hist.dropna() < t).all() and absent.equals(frame.historial_firms_count.eq(0))
            and absent.equals(frame.dias_desde_ultimo_evento.isna()), "Historial FIRMS/faltantes")
    require(np.array_equal(frame.loc[~absent, "dias_desde_ultimo_evento"].to_numpy(),
                           ((t - hist.dropna()).dt.total_seconds() / 86400).to_numpy()), "Edad FIRMS")
    result = service.score_current_grid(inputs=inputs)
    require(result.inputs_fingerprint == captured.fingerprint, "Fingerprint del servicio")
    require([cell.rank for cell in result.cells] == list(range(1, 51))
            and set(cell.cell_id for cell in result.cells) == set(frame.index), "Ranking incompleto")
    rows = []
    for cell in result.cells:
        require(np.isfinite(cell.score) and 0 <= cell.score <= 1, "Score inválido")
        f = frame.loc[cell.cell_id]
        rows.append({
            "cell_id": cell.cell_id, "geometry": cell.geometry,
            "score": cell.score, "rank": cell.rank, "display_rank": cell.display_rank,
            "tie_group_size": cell.tie_group_size,
            "variables": [None if pd.isna(f[k]) else float(f[k]) for k in FEATURES],
            "firms_last_arrival_utc": None if pd.isna(hist.loc[cell.cell_id]) else hist.loc[cell.cell_id].isoformat(),
            "dem_covered": not bool(dem_missing.loc[cell.cell_id].any()),
        })
    groups = {}
    for row in rows:
        groups.setdefault(row["score"], []).append(row)
    for members in groups.values():
        require(all(r["display_rank"] == members[0]["rank"] and r["tie_group_size"] == len(members) for r in members), "Empates")
    require(list(groups) == sorted(groups, reverse=True), "Orden de puntuación")
    payload = {
        "t_utc": t.isoformat(), "end_utc": (t + timedelta(hours=6)).isoformat(), "horizon_hours": 6,
        "inputs_fingerprint": captured.fingerprint, "scoring_inputs": captured.manifest(),
        "firms_strict_prefix_rows": len(inputs.fires), "firms_strict_prefix_max_utc": acq[acq < t].max().isoformat(),
        "meteo_timestamps_utc_by_lag": lag_audit, "dem_covered": 30, "dem_missing": 20,
        "firms_last_arrival_missing": int(absent.sum()), "score_levels": len(groups), "rows": rows,
    }
    return {**payload, "cut_sha256": digest(encoded(payload))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path("C:/Proyecto SAPI/SAPI"))
    parser.add_argument("--canonical", type=Path, default=Path("D:/SAPI-operational-canonical"))
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--web", type=Path, help="Archivo derivado que consume el monitor")
    parser.add_argument("--reference", type=Path, default=REFERENCE, help="Salida OP08 sellada para el caso de fallo")
    parser.add_argument("--primer-corte", action="store_true")
    args = parser.parse_args()
    diagnostic = args.out / "diagnostico.json"
    report = {"revision": REV, "model_sha256": MODEL, "sources": SOURCES, "sklearn": sklearn.__version__,
              "python": sys.version.split()[0], "numpy": np.__version__, "pandas": pd.__version__,
              "scipy": version("scipy"), "joblib": version("joblib")}
    try:
        require((report["sklearn"], report["numpy"], report["scipy"], report["joblib"]) ==
                ("1.9.0", "2.5.2", "1.18.1", "1.5.3"), "Versiones de inferencia de la ficha congelada")
        for variable in ("DATA_RAW_DIR", "DATA_PROCESSED_DIR", "SAPI_REPRODUCIBILITY_MODE"):
            os.environ.pop(variable, None)
        os.environ["PYTHON_DOTENV_DISABLED"] = "1"
        with tempfile.TemporaryDirectory(prefix="sapi-op19-") as directory:
            root = Path(directory)
            stage(args.repo, args.canonical, root)
            sys.path.insert(0, str(root))
            # La rama DEM de esta ejecución es exclusivamente el CSV oficial.
            # El import eager del muestreador GeoTIFF requiere DLL que no
            # intervienen aquí. Cualquier intento de usar la rama raster falla.
            dem_module = ModuleType("src.procesamiento.dem_features")

            def reject_raster(*_args, **_kwargs):
                raise RuntimeError("OP19 solo admite el CSV DEM congelado")

            dem_module.load_grid_topography = reject_raster
            with patch.dict(sys.modules, {dem_module.__name__: dem_module}):
                from src.inference import prototype_service as service

            source_metadata = json.loads(service.MODEL_PATH.with_name("prototype_model_d_metadata.json").read_bytes())
            # Dos capturas y dos scores independientes por corte. El primero
            # se valida y se persiste antes de entrar al resto de la serie.
            start = pd.Timestamp("2024-02-01T00:00Z")
            require(start < pd.Timestamp("2024-02-02T15:10:21Z"), "Primer corte posterior a la primera detección")
            cuts = []
            for t in pd.date_range(start, periods=1 if args.primer_corte else 24, freq="6h"):
                cut = score(service, t, source_metadata)
                require(cut == score(service, t, source_metadata), f"No determinista: {t}")
                cuts.append(cut)
                write(args.out / "cortes" / f"{t:%Y-%m-%d_%H}Z.json", cut)
                print(t.isoformat(), cut["score_levels"], cut["inputs_fingerprint"], cut["cut_sha256"], flush=True)
            model_path = args.canonical / "models/prototype_model_d.pkl"
            require(digest(model_path.read_bytes()) == MODEL == digest(service.MODEL_PATH.read_bytes()), "Hash final del modelo")
            for path, sha in SOURCES.items():
                require(digest((args.canonical / path).read_bytes()) == sha, f"Cambio de fuente durante corrida: {path}")
        report.update({"status": "passed", "cuts": len(cuts), "rows": sum(len(c["rows"]) for c in cuts),
                       "feature_columns": FEATURES, "deterministic_runs_per_cut": 2,
                       "cut_index": [{k: c[k] for k in ("t_utc", "score_levels", "inputs_fingerprint", "cut_sha256")} for c in cuts]})
        if args.web and not args.primer_corte:
            write(args.web, {"status": "passed", "cuts": [
                {**{k: c[k] for k in ("t_utc", "end_utc", "score_levels", "cut_sha256")},
                 "rows": [{k: row[k] for k in SCORE_FIELDS} for row in c["rows"]]} for c in cuts
            ]})
    except Exception as ex:
        report.update({"status": "failed", "error": f"{type(ex).__name__}: {ex}"})
        if args.web and not args.primer_corte:
            fallback = {"status": "failed", "cuts": []}
            try:
                fallback["reference"] = web_reference(args.reference)
            except (ValueError, OSError, KeyError) as ref_ex:
                report["reference_error"] = f"{type(ref_ex).__name__}: {ref_ex}"
            write(args.web, fallback)
        raise
    finally:
        write(diagnostic, report)


if __name__ == "__main__":
    main()
