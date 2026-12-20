"""Reduce las dos imagenes satelitales verificadas del Frente E para el paquete offline.

Procedimiento (P3-7): verificar SHA-256 del original contra el contrato, convertir a RGB, reducir con Lanczos
hasta que el lado mayor mida 1400 px y guardar en JPEG calidad 82 optimizado. Escribe impacto-imagenes.json con
los hashes de entrada y salida y la version de Pillow (otra version puede producir otros bytes).

    python tools/monitor/impacto-imagenes.py
"""
import hashlib
import json
import os
import pathlib

import PIL
from PIL import Image

RAIZ = pathlib.Path(__file__).resolve().parents[2]
ORIGEN = pathlib.Path(os.environ.get("SAPI_V301E_DIR", "C:/SAPI-COORDINACION/OPERACIONES/DEFENSA-FINAL/OPERACION-07/V301/E"))
LADO, CALIDAD = 1400, 82
SALIDAS = {"IMG01": "public/impacto/img01-modis-20240203.jpg", "IMG02": "public/impacto/img02-sentinel2-swir-20240207.jpg"}


def sha(p):
    return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()


def main():
    Image.MAX_IMAGE_PIXELS = None
    contrato = json.loads((ORIGEN / "datos/contrato_panel_impacto_v301e.json").read_text(encoding="utf-8"))
    registro = []
    for img in contrato["imagenes"]:
        original = ORIGEN / img["archivo"]
        if sha(original) != img["sha256"]:
            raise SystemExit(f"{img['id']}: el original no coincide con el contrato")
        salida = RAIZ / SALIDAS[img["id"]]
        salida.parent.mkdir(parents=True, exist_ok=True)
        im = Image.open(original).convert("RGB")
        im.thumbnail((LADO, LADO), Image.LANCZOS)
        im.save(salida, "JPEG", quality=CALIDAD, optimize=True)
        registro.append({"id": img["id"], "original": img["archivo"], "original_sha256": img["sha256"], "salida": SALIDAS[img["id"]], "sha256": sha(salida), "ancho": im.width, "alto": im.height, "bytes": salida.stat().st_size})
    out = {"procedimiento": f"RGB, Lanczos, lado mayor {LADO} px, JPEG calidad {CALIDAD} optimize", "pillow": PIL.__version__, "imagenes": registro}
    (RAIZ / "tools/monitor/impacto-imagenes.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    for r in registro:
        print(r["id"], r["ancho"], r["alto"], r["sha256"])


if __name__ == "__main__":
    main()
