"""Merge gate único de S.A.P.I. (Quality Gate W0.9, Revisión 3 §3.1).

GitHub Actions es el gate PREFERIDO, no una dependencia dura. El fallback es
equivalente porque CI y fallback invocan este mismo runner: mismas
definiciones de job, mismos criterios PASS/FAIL y mismo formato de evidencia
(`gate_summary.json` + un log por job). En CI se exporta únicamente un resumen
validado por trabajo con estados y contadores, sin mensajes del proceso.

Jobs (se ejecutan siempre en este orden; `freeze` primero, con el árbol limpio):

  freeze                    freeze_check.py F1-F9. En modo gate cualquier SKIP
                            es FAIL; nunca --allow-dirty/--skip-remote/
                            --skip-fingerprint.
  python                    black/flake8 sobre las rutas v2 (bloqueante) +
                            pytest completo con cobertura >= 80 %. La deuda
                            legacy de lint se registra sin bloquear (H11).
  backend-unit              mvnw -B verify -DskipITs (JDK 21).
  sql-migration-validation  SQL MIGRATION VALIDATION: psql sobre PostGIS
                            desechable (sapi58_migration_integration.ps1).
                            NO es una prueba de Flyway.
  flyway-integration        REAL FLYWAY INTEGRATION VALIDATION: Flyway CLI
                            12.4.0 contra PostGIS limpio (w0_host_checks.ps1).
  container-smoke           imágenes ML y backend: /predict reproducible
                            (fingerprint 33c2...) y /health (w0_host_checks.ps1).

Los jobs con Docker delegan en scripts/w0_host_checks.ps1, el mismo script que
Daniel corre en Windows/Omen. Sin Docker o sin PowerShell el job queda
NOT_VERIFIABLE_IN_THIS_ENVIRONMENT, nunca PASS.

La evidencia se escribe FUERA del árbol de trabajo ($RUNNER_TEMP/sapi-gate/<sha>
o ../sapi-gate/<sha>) para que F8 (worktree limpio) no se ensucie; luego se copia
en un commit de evidencia que hereda el gate (`--inherit`).

Uso:
    python scripts/merge_gate.py --job freeze --job python --job backend-unit
    python scripts/merge_gate.py --job all --fresh-clone
    python scripts/merge_gate.py --inherit <sha> [--after-code-freeze]
    python scripts/merge_gate.py --evidence-valid <sha> --job flyway-integration

Códigos de salida: 0 = todo PASS, 1 = algún FAIL, 2 = sin FAIL pero algún job
NOT_VERIFIABLE_IN_THIS_ENVIRONMENT.
"""

from __future__ import annotations

import argparse
import hashlib
import stat
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

PASS = "PASS"
FAIL = "FAIL"
NOT_VERIFIABLE = "NOT_VERIFIABLE_IN_THIS_ENVIRONMENT"

JOBS = {
    "freeze": {
        "docker": False,
        "kind": "freeze_check F1-F9 (SKIP = FAIL en modo gate)",
    },
    "python": {
        "docker": False,
        "kind": "lint v2 + pytest completo (cobertura >= 80 %)",
    },
    "backend-unit": {
        "docker": False,
        "kind": "mvnw -B verify -DskipITs (JDK 21)",
    },
    "sql-migration-validation": {
        "docker": True,
        "kind": "SQL MIGRATION VALIDATION (psql, no Flyway)",
        "checks": ("sql-migration-validation",),
    },
    "flyway-integration": {
        "docker": True,
        "kind": "REAL FLYWAY INTEGRATION VALIDATION (Flyway CLI 12.4.0)",
        "checks": ("flyway-integration",),
    },
    "container-smoke": {
        "docker": True,
        "kind": "imágenes ML (/predict reproducible) y backend (/health)",
        "checks": ("container-smoke-ml", "container-smoke-backend"),
    },
}

# Rutas v2 con lint bloqueante (H11). Cada PR de Sprint 2 agrega aquí sus
# archivos nuevos; el resto del repo es deuda legacy no bloqueante.
V2_LINT_PATHS = (
    "services/ml_api",
    "scripts/freeze_check.py",
    "scripts/merge_gate.py",
    "tests/test_openapi_contracts.py",
    "tests/test_ml_api.py",
    "tests/test_merge_gate.py",
    "tests/test_gate_publication.py",
    "tests/test_w0_host_checks.py",
    "tests/test_w0_host_checks_evidence.py",
    "scripts/compose_v2_preflight.py",
    "tests/test_compose_v2.py",
    "app/utils/backend_client.py",
    "app/utils/reference_topography.py",
    "app/components/ranking_backend_view.py",
    "tests/test_backend_client.py",
    "tests/test_ranking_backend_view.py",
    "tests/test_sapi61_http_stub.py",
)
LEGACY_LINT_SCOPE = ("src", "app", "tests")
FLAKE8_ARGS = ("--max-line-length=100", "--extend-ignore=E203,W503")

HOST_CHECKS_SCRIPT = "scripts/w0_host_checks.ps1"

# Tags que el job `freeze` admite (lista finita, nunca un patrón). Prefijo
# recomendado por la Revisión 3 (H14); si Daniel elige otro, se cambia aquí
# antes de mergear PR-W0. Un tag nunca se mueve: un fix crea rcN+1.
TAG_PREFIX = "hito2-sprint2"
ALLOWED_TAGS = tuple(f"{TAG_PREFIX}-rc{n}" for n in range(1, 6)) + (
    f"{TAG_PREFIX}-final",
)

# Herencia de gate: un commit que solo toca estas rutas conserva el resultado
# del SHA validado (commits de evidencia; docs después de CODE FREEZE).
INHERIT_ALWAYS = ("artifacts/hito2/",)
INHERIT_AFTER_CODE_FREEZE = ("docs/hito2/",)

# Validez de la evidencia Docker tomada en otro SHA: si el diff toca alguna de
# estas rutas, la evidencia de ese job caduca y se vuelve a correr.
DOCKER_EVIDENCE_PATHS = {
    "sql-migration-validation": ("db/", "scripts/sapi58_migration_integration.ps1"),
    "flyway-integration": ("db/", HOST_CHECKS_SCRIPT),
    "container-smoke": (
        "Dockerfile.ml-api",
        ".dockerignore",
        "services/",
        "src/",
        "app/",
        "contracts/",
        "models/",
        "config/",
        "requirements.txt",
        "requirements-dev.txt",
        "artifacts/hito1/",
        HOST_CHECKS_SCRIPT,
    ),
}


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def git(*args: str, cwd: Path = REPO_ROOT) -> str:
    result = subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True, check=True
    )
    return result.stdout.strip()


def head_sha(cwd: Path = REPO_ROOT) -> str:
    return git("rev-parse", "HEAD", cwd=cwd)


def default_out_dir(sha: str) -> Path:
    """Carpeta de evidencia fuera del árbol de trabajo."""
    runner_temp = os.environ.get("RUNNER_TEMP")
    base = Path(runner_temp) if runner_temp else REPO_ROOT.parent
    return base / "sapi-gate" / sha[:12]


def is_inside_repo(path: Path) -> bool:
    try:
        path.resolve().relative_to(REPO_ROOT.resolve())
    except ValueError:
        return False
    return True


def ordered_jobs(requested: list[str]) -> list[str]:
    if "all" in requested:
        return list(JOBS)
    unknown = sorted(set(requested) - set(JOBS))
    if unknown:
        raise SystemExit("job desconocido")
    return [job for job in JOBS if job in requested]


def freeze_command(json_path: Path, allowed_tags: tuple[str, ...]) -> list[str]:
    command = [
        sys.executable,
        "-B",
        "scripts/freeze_check.py",
        "--json",
        str(json_path),
    ]
    for tag in allowed_tags:
        command += ["--allow-tag", tag]
    return command


# Controles obligatorios que scripts/freeze_check.py debe emitir en modo gate.
# Si falta cualquiera de ellos, o si existen duplicados, el gate falla.
MANDATORY_FREEZE_CHECKS = (
    "F1 HEAD",
    "F1 tags locales",
    "F1 tags remotos",
    "F1 origin/main",
    "F2 fingerprint Modelo D",
    "F3 readiness (baseline)",
    "F3 readiness (HEAD)",
    "F3 readiness (worktree)",
    "F4 congelados (commits)",
    "F4 congelados (worktree)",
    "F4 congelados (archivos nuevos)",
    "F4b contratos aditivos",
    "F4c servicio ML",
    "F5 verify_reproducibility",
    "F5 contrato CRLF (.gitattributes)",
    "F6 db/migration",
    "F6/F9 db/migration/V001__enable_postgis.sql",
    "F6/F9 db/migration/V002__create_sapi_v2_schema.sql",
    "F6/F9 db/migration/V003__seed_celdas_geom.sql",
    "F6/F9 models/prototype_model_d.pkl",
    "F6/F9 models/prototype_model_d_metadata.json",
    "F6/F9 artifacts/hito1/reproducibility/manifest.json",
    "F7 contratos v0",
    "F8 worktree limpio",
    "F8 ignorados inesperados",
    "F8 stash/worktrees",
    "F9 models/",
)


def freeze_gate_status(report: dict) -> tuple[str, list[str]]:
    """Modo gate: valida integridad completa, controles obligatorios y estado.

    Criterios:
    1. El reporte debe ser un diccionario con lista 'checks' no vacía.
    2. Todos los controles de MANDATORY_FREEZE_CHECKS deben estar presentes.
    3. No se permiten controles duplicados ni contradictorios.
    4. Cualquier control con INFO es FAIL, incluido F7 contratos v0: los
       contratos deben coincidir con CONTRACT_PINS (GOV-F4F7-R1).
    5. Cualquier control con FAIL, SKIP, WARN o estado desconocido es FAIL.
    """
    if not isinstance(report, dict) or not report.get("checks"):
        return FAIL, ["reporte sin checks o malformado"]

    checks = report["checks"]
    seen_checks = set()
    problems = []

    for row in checks:
        if not isinstance(row, dict):
            problems.append("fila de check malformada")
            continue
        name = row.get("check")
        status = row.get("status")

        if not name:
            problems.append("check sin nombre")
            continue

        if name in seen_checks:
            problems.append(f"control duplicado o contradictorio: {name}")
            continue
        seen_checks.add(name)

        if status == PASS:
            continue
        elif status == "INFO":
            problems.append(f"{name}=INFO no autorizado")
        else:
            problems.append(f"{name}={status}")

    missing = sorted(set(MANDATORY_FREEZE_CHECKS) - seen_checks)
    if missing:
        problems.append(f"controles obligatorios ausentes: {', '.join(missing)}")

    return (FAIL if problems else PASS), problems


def inherit_violations(changed: list[str], after_code_freeze: bool) -> list[str]:
    allowed = INHERIT_ALWAYS + (INHERIT_AFTER_CODE_FREEZE if after_code_freeze else ())
    return [path for path in changed if not path.startswith(allowed)]


def stale_evidence_paths(job: str, changed: list[str]) -> list[str]:
    prefixes = DOCKER_EVIDENCE_PATHS[job]
    return [path for path in changed if path.startswith(prefixes)]


class JobRun:
    """Ejecuta los comandos de un job y deja su log en la carpeta de evidencia."""

    def __init__(
        self, name: str, out_dir: Path, cwd: Path, revision: str | None = None
    ) -> None:
        self.name = name
        self.cwd = cwd
        self.revision = revision if revision is not None else head_sha(cwd)
        self.log_path = out_dir / f"{name}.txt"  # *.log está en .gitignore
        self.commands: list[str] = []
        self.details: dict = {}
        self.log_path.write_text(
            f"# {name} - {JOBS[name]['kind']}\n# utc={utc_now()}\n", encoding="utf-8"
        )

    def run(self, command: list[str], cwd: Path | None = None, env=None) -> int:
        workdir = cwd or self.cwd
        with self.log_path.open("a", encoding="utf-8") as log:
            try:
                code = subprocess.run(
                    command,
                    cwd=workdir,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    env=env,
                ).returncode
            except OSError:
                code = 127
            state = PASS if code == 0 else FAIL
            log.write(f"step={len(self.commands) + 1} status={state}\n")
        self.commands.append(state)
        return code

    def result(self, status: str) -> dict:
        return {
            "job": self.name,
            "status": status,
            "steps": list(self.commands),
        }


def require_evidence(condition: bool) -> None:
    if not condition:
        raise ValueError("invalid gate evidence")


def unique_fields(pairs):
    result = dict(pairs)
    require_evidence(len(result) == len(pairs))
    return result


def evidence_bytes(path: Path) -> bytes:
    info = path.lstat()
    require_evidence(
        stat.S_ISREG(info.st_mode)
        and info.st_nlink == 1
        and 0 < info.st_size <= 1_048_576
    )
    with path.open("rb") as stream:
        require_evidence(os.path.samestat(info, os.fstat(stream.fileno())))
        data = stream.read(info.st_size + 1)
    require_evidence(len(data) == info.st_size and os.path.samestat(info, path.lstat()))
    return data


def evidence_json(data: bytes, fields: str) -> dict:
    result = json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique_fields)
    require_evidence(type(result) is dict and set(result) == set(fields.split()))
    return result


def verify_exit(code: int, failed: bool) -> str:
    # Only 1 means a documented negative check. Other nonzero exits
    # include harness errors, interruptions and invalid invocation.
    require_evidence(type(code) is int and code == int(failed))
    return FAIL if failed else PASS


def job_freeze(run: JobRun, out_dir: Path, allowed_tags: tuple[str, ...]) -> str:
    with tempfile.TemporaryDirectory(dir=out_dir) as workspace:
        json_path = Path(workspace) / "freeze_check.json"
        before = Path(workspace).lstat()
        code = run.run(freeze_command(json_path, allowed_tags))
        require_evidence(os.path.samestat(before, Path(workspace).lstat()))
        require_evidence(head_sha(run.cwd) == run.revision)
        report = evidence_json(evidence_bytes(json_path), "sha checks")
        require_evidence(
            report["sha"] == run.revision
            and bool(re.fullmatch("[0-9a-f]{40}", run.revision))
        )
        rows = report["checks"]
        require_evidence(
            type(rows) is list and len(rows) == len(MANDATORY_FREEZE_CHECKS)
        )
        for row in rows:
            require_evidence(
                type(row) is dict
                and set(row) == {"check", "status"}
                and row["check"] in MANDATORY_FREEZE_CHECKS
                and row["status"] in (PASS, FAIL)
            )
        require_evidence({row["check"] for row in rows} == set(MANDATORY_FREEZE_CHECKS))
        status, _ = freeze_gate_status({"checks": rows})
        return verify_exit(code, status == FAIL)


HOST_KINDS = {
    "container-smoke-ml": "W0.2 ML image smoke",
    "container-smoke-backend": "W0.3 backend image smoke",
    "flyway-integration": "W0.4 REAL FLYWAY INTEGRATION VALIDATION",
    "sql-migration-validation": "SQL MIGRATION VALIDATION (psql, not Flyway)",
}
HOST_ASSERTIONS = {
    "container-smoke-ml": (
        "image_build container_start health predict_status n_cells forecast_time "
        "ranking_fingerprint score_semantics scientific_model_validation container_uid"
    ),
    "container-smoke-backend": (
        "image_build network postgis_start postgis_ready container_start health "
        "container_uid negative_no_db_fails_closed"
    ),
    "flyway-integration": (
        "network postgis_start postgis_ready migrate_1_exit migrate_1_executed "
        "validate_exit info_exit migrate_2_exit migrate_2_executed flyway_schema_history "
        "tables cells invalid_geometries"
    ),
    "sql-migration-validation": "sapi58_migration_integration",
}


def required_assertions(name: str, failures: list) -> set:
    # Mirror the explicit early returns of w0_host_checks.ps1. A failure
    # cannot excuse an unrelated missing assertion.
    if failures == ["docker"]:
        return {"docker"}
    keys = HOST_ASSERTIONS[name].split()
    stops = {"image_build", "postgis_start", "postgis_ready"}
    if name == "container-smoke-backend":
        stops.add("network")
        if "container_start" in failures:
            keys.remove("health")
            keys.remove("container_uid")
    if name == "container-smoke-ml":
        stops.add("container_start")
        if "predict" in failures:
            keys = keys[:3] + ["predict"]
    for i, key in enumerate(keys):
        if key in stops and key in failures:
            return set(keys[: i + 1])
    return set(keys)


def host_files(folder: Path, names: tuple) -> dict:
    require_evidence(
        stat.S_ISDIR(folder.lstat().st_mode)
        and not getattr(folder, "is_junction", lambda: False)()
    )
    names_expected = {"summary.json"} | {
        n + ext for n in names for ext in (".json", ".txt")
    }
    sql = "sql-migration-validation.detail.txt"
    if "sql-migration-validation" in names and (folder / sql).exists():
        names_expected.add(sql)
    require_evidence(
        {p.name for p in folder.iterdir()} == names_expected | {"manifest.sha256"}
    )
    files = {name: evidence_bytes(folder / name) for name in names_expected}
    manifest = (
        evidence_bytes(folder / "manifest.sha256").decode("utf-8-sig").splitlines()
    )
    expected = {
        hashlib.sha256(data).hexdigest() + "  " + name for name, data in files.items()
    }
    require_evidence(len(manifest) == len(expected) and set(manifest) == expected)
    return files


def timestamp(value: str) -> datetime:
    require_evidence(type(value) is str and len(value) == 20)
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")


def validate_host(folder: Path, names: tuple, revision: str, code: int) -> str:
    files = host_files(folder, names)
    report = evidence_json(
        files["summary.json"],
        "schema sha started_utc finished_utc powershell checks overall harness_evidence",
    )
    require_evidence(
        report["schema"] == "sapi-w0-host-checks-v1"
        and report["sha"] == revision
        and bool(re.fullmatch("[0-9a-f]{40}", revision))
    )
    require_evidence(
        bool(re.fullmatch(r"[0-9]+(?:\.[0-9]+){1,3}", report["powershell"]))
    )
    harness = report["harness_evidence"]
    require_evidence(
        type(harness) is dict
        and set(harness) == {"status", "write_errors", "outdir_cloud_synced"}
        and harness["status"] == PASS
        and harness["write_errors"] == []
        and type(harness["outdir_cloud_synced"]) is bool
    )
    checks = report["checks"]
    require_evidence(type(checks) is list and len(checks) == len(names))
    start, end = timestamp(report["started_utc"]), timestamp(report["finished_utc"])
    failed = False
    for name, check in zip(names, checks):
        require_evidence(
            type(check) is dict
            and set(check) == {"check", "kind", "status", "failures"}
        )
        require_evidence(check["check"] == name and check["kind"] == HOST_KINDS[name])
        failures = check["failures"]
        require_evidence(
            type(failures) is list and all(type(x) is str for x in failures)
        )
        require_evidence(check["status"] == (FAIL if failures else PASS))
        detail = evidence_json(
            files[name + ".json"],
            "check kind status started_utc finished_utc expected observed failures log",
        )
        require_evidence(
            all(detail[k] == v for k, v in check.items())
            and detail["log"] == name + ".txt"
        )
        require_evidence(
            start
            <= timestamp(detail["started_utc"])
            <= timestamp(detail["finished_utc"])
            <= end
        )
        start = timestamp(detail["finished_utc"])
        expected, observed = detail["expected"], detail["observed"]
        require_evidence(
            type(expected) is dict
            and type(observed) is dict
            and set(expected) == set(observed) == required_assertions(name, failures)
            and all(v is True for v in expected.values())
            and all(type(v) is bool for v in observed.values())
        )
        require_evidence(
            len(failures) == len(set(failures))
            and set(failures) == {k for k, v in observed.items() if not v}
        )
        log = files[name + ".txt"].decode("utf-8-sig").splitlines()
        require_evidence(
            len(log) >= 3
            and log[0] == f"# {name} - {HOST_KINDS[name]}"
            and log[1].startswith(f"# sha={revision} utc=")
            and all(re.fullmatch(r"exit=-?[0-9]+", line) for line in log[2:])
        )
        require_evidence(
            timestamp(detail["started_utc"])
            <= timestamp(log[1].split("utc=", 1)[1])
            <= start
        )
        if name == "sql-migration-validation":
            extra = files.get(name + ".detail.txt")
            if failures == ["docker"]:
                require_evidence(extra is None)
            else:
                require_evidence(extra is not None)
                lines = extra.decode(
                    "utf-16" if extra.startswith(b"\xff\xfe") else "utf-8-sig"
                ).splitlines()
                require_evidence(
                    len(lines) >= 2
                    and all(x in (PASS, FAIL) for x in lines)
                    and lines[-1] == check["status"]
                    and (FAIL in lines[:-1]) == bool(failures)
                )
        failed |= bool(failures)
    status = verify_exit(code, failed)
    require_evidence(report["overall"] == status)
    return status


def job_python(run: JobRun, out_dir: Path) -> str:
    py = sys.executable
    lint_black = run.run([py, "-m", "black", "--check", *V2_LINT_PATHS])
    lint_flake8 = run.run([py, "-m", "flake8", *FLAKE8_ARGS, *V2_LINT_PATHS])
    tests = run.run([py, "-B", "-m", "pytest", "-q"])
    # Deuda legacy: informativa, no bloqueante (H11).
    legacy = subprocess.run(
        [py, "-m", "flake8", *FLAKE8_ARGS, *LEGACY_LINT_SCOPE],
        cwd=run.cwd,
        capture_output=True,
        text=True,
    )
    run.details = {
        "v2_lint_paths": list(V2_LINT_PATHS),
        "black_v2_exit": lint_black,
        "flake8_v2_exit": lint_flake8,
        "pytest_exit": tests,
        "legacy_flake8_violations_informative": len(legacy.stdout.splitlines()),
    }
    return PASS if lint_black == lint_flake8 == tests == 0 else FAIL


def job_backend_unit(run: JobRun, out_dir: Path) -> str:
    backend = run.cwd / "services" / "backend"
    if os.name == "nt":
        command = [str(backend / "mvnw.cmd"), "-B", "verify", "-DskipITs"]
    else:
        command = ["sh", "mvnw", "-B", "verify", "-DskipITs"]
    code = run.run(command, cwd=backend)
    return PASS if code == 0 else FAIL


def powershell_command() -> list[str] | None:
    if shutil.which("pwsh"):
        return ["pwsh", "-NoProfile", "-File"]
    if os.name == "nt" and shutil.which("powershell"):
        return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
    return None


def docker_available() -> bool:
    if not shutil.which("docker"):
        return False
    probe = subprocess.run(
        ["docker", "version", "--format", "{{.Server.Version}}"],
        capture_output=True,
        text=True,
    )
    return probe.returncode == 0 and bool(probe.stdout.strip())


def job_docker(run: JobRun, out_dir: Path) -> str:
    shell = powershell_command()
    missing = [
        name
        for name, ok in (
            ("PowerShell", shell is not None),
            ("Docker", docker_available()),
        )
        if not ok
    ]
    if missing:
        run.details = {"missing": missing}
        with run.log_path.open("a", encoding="utf-8") as log:
            log.write(f"\n{NOT_VERIFIABLE}: falta {', '.join(missing)}\n")
        return NOT_VERIFIABLE
    checks_dir = out_dir / run.name
    require_evidence(not os.path.lexists(checks_dir))
    checks = ",".join(JOBS[run.name]["checks"])
    code = run.run(
        [*shell, HOST_CHECKS_SCRIPT, "-Check", checks, "-OutDir", str(checks_dir)]
    )
    return validate_host(checks_dir, JOBS[run.name]["checks"], run.revision, code)


def branch_name(cwd: Path) -> str:
    """Rama del SHA validado (en un clon por SHA o en CI el HEAD puede estar suelto)."""
    branch = git("rev-parse", "--abbrev-ref", "HEAD", cwd=cwd)
    if branch != "HEAD":
        return branch
    return (
        os.environ.get("SAPI_GATE_BRANCH")
        or os.environ.get("GITHUB_REF_NAME")
        or "HEAD"
    )


def run_jobs(jobs: list[str], out_dir: Path, cwd: Path, allowed_tags) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    sha = head_sha(cwd)
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise ValueError("invalid revision")
    summary = {
        "schema": "sapi-merge-gate-v1",
        "sha": sha,
        "started_utc": utc_now(),
        "jobs": [],
    }
    for name in jobs:
        print(f"[{utc_now()}] {name} ...", flush=True)
        run = JobRun(name, out_dir, cwd, sha)
        if name == "freeze":
            status = job_freeze(run, out_dir, allowed_tags)
        elif name == "python":
            status = job_python(run, out_dir)
        elif name == "backend-unit":
            status = job_backend_unit(run, out_dir)
        else:
            status = job_docker(run, out_dir)
        result = run.result(status)
        public_summary(name, result)
        summary["jobs"].append(result)
        if name == "python" and "legacy_flake8_violations_informative" in run.details:
            summary["legacy_lint_count"] = run.details[
                "legacy_flake8_violations_informative"
            ]
        print(f"[{utc_now()}] {name}: {status}", flush=True)
    statuses = [job["status"] for job in summary["jobs"]]
    if FAIL in statuses:
        verdict = FAIL
    elif NOT_VERIFIABLE in statuses:
        verdict = NOT_VERIFIABLE
    else:
        verdict = PASS
    summary["finished_utc"] = utc_now()
    summary["verdict"] = verdict
    (out_dir / "gate_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def fresh_clone(sha: str, parent: Path) -> Path:
    """Clona el SHA en una carpeta nueva fuera del árbol, con el mismo origin."""
    target = Path(tempfile.mkdtemp(prefix="src-", dir=parent))
    subprocess.run(
        ["git", "clone", "--quiet", "--no-checkout", str(REPO_ROOT), str(target)],
        check=True,
        capture_output=True,
    )
    subprocess.run(
        ["git", "-c", "advice.detachedHead=false", "checkout", "--quiet", sha],
        cwd=target,
        check=True,
        capture_output=True,
    )
    origin = git("remote", "get-url", "origin")
    git("remote", "set-url", "origin", origin, cwd=target)
    return target


def exit_code(verdict: str) -> int:
    return {PASS: 0, FAIL: 1, NOT_VERIFIABLE: 2}[verdict]


def public_summary(job: str, result: dict) -> dict:
    """Build only from typed state, never from the contents of a directory."""
    if (
        job not in JOBS
        or type(result) is not dict
        or set(result) != {"job", "status", "steps"}
    ):
        raise ValueError("invalid evidence")
    status, steps = result["status"], result["steps"]
    if result["job"] != job or status not in (PASS, FAIL, NOT_VERIFIABLE):
        raise ValueError("invalid job or status")
    if type(steps) is not list or any(step not in (PASS, FAIL) for step in steps):
        raise ValueError("invalid steps")
    expected = 3 if job == "python" else 1
    if status == NOT_VERIFIABLE:
        if not JOBS[job]["docker"] or steps:
            raise ValueError("invalid unavailable state")
    elif len(steps) != expected or ((status == FAIL) != (FAIL in steps)):
        raise ValueError("inconsistent result")
    return {
        "schema": 1,
        "job": job,
        "status": status,
        "passed_steps": steps.count(PASS),
        "failed_steps": steps.count(FAIL),
        "expected_steps": expected,
        "steps": list(steps),
    }


def ci_gate(job: str) -> int:
    # Never pass workflow output channels to child processes.
    output = Path(os.environ.pop("GITHUB_OUTPUT"))
    for key in ("GITHUB_ENV", "GITHUB_PATH", "GITHUB_STEP_SUMMARY", "GITHUB_STATE"):
        os.environ.pop(key, None)
    runner = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    if is_inside_repo(runner) or not output.is_file() or output.is_symlink():
        raise ValueError("invalid runner")
    with tempfile.TemporaryDirectory(dir=runner) as private:
        summary = run_jobs([job], Path(private), REPO_ROOT, ALLOWED_TAGS)
        fields = {"schema", "sha", "started_utc", "jobs", "finished_utc", "verdict"}
        if job == "python" and "legacy_lint_count" in summary:
            fields.add("legacy_lint_count")
        if set(summary) != fields or summary["schema"] != "sapi-merge-gate-v1":
            raise ValueError("invalid gate structure")
        (result,) = summary["jobs"]
        safe = public_summary(job, result)
        if summary["verdict"] != safe["status"]:
            raise ValueError("inconsistent verdict")
    # Publish the locator only after validation and cleanup, including on FAIL.
    directory = Path(tempfile.mkdtemp(prefix="sapi-public-", dir=runner))
    path = directory / "summary.json"
    payload = (json.dumps(safe, sort_keys=True) + "\n").encode("ascii")
    with path.open("xb") as stream:
        stream.write(payload)
    if path.is_symlink() or path.stat().st_nlink != 1 or path.read_bytes() != payload:
        raise ValueError("invalid summary")
    with output.open("a", encoding="utf-8") as channel:
        channel.write(f"summary_dir={directory.name}\n")
    return exit_code(safe["status"])


def main(argv: list[str] | None = None) -> int:
    class GateParser(argparse.ArgumentParser):
        def error(self, message):
            self.exit(2, "Invalid gate arguments\n")

    parser = GateParser(description=__doc__.splitlines()[0])
    parser.add_argument("--ci-summary", action="store_true")
    parser.add_argument("--job", action="append", default=[], help="job o 'all'")
    parser.add_argument(
        "--out", type=Path, help="carpeta de evidencia (fuera del repo)"
    )
    parser.add_argument(
        "--fresh-clone",
        action="store_true",
        help="corre los jobs en un clon limpio del SHA (fallback local)",
    )
    parser.add_argument("--allow-tag", action="append", default=[])
    parser.add_argument("--inherit", metavar="SHA", help="verifica herencia de gate")
    parser.add_argument("--after-code-freeze", action="store_true")
    parser.add_argument("--evidence-valid", metavar="SHA")
    parser.add_argument("--list", action="store_true", help="lista los jobs")
    args = parser.parse_args(argv)

    if args.ci_summary:
        if (
            len(args.job) != 1
            or args.job[0] not in JOBS
            or any(
                (
                    args.out,
                    args.allow_tag,
                    args.fresh_clone,
                    args.inherit,
                    args.evidence_valid,
                    args.list,
                )
            )
        ):
            raise ValueError("invalid gate selection")
        try:
            return ci_gate(args.job[0])
        except Exception:
            print("GATE FAIL: incomplete evidence", file=sys.stderr)
            return 1

    if args.list:
        for name, job in JOBS.items():
            print(f"{name:<26} docker={job['docker']!s:<5} {job['kind']}")
        return 0

    if args.inherit:
        changed = git("diff", "--name-only", f"{args.inherit}..HEAD").splitlines()
        violations = inherit_violations(changed, args.after_code_freeze)
        status = PASS if not violations else FAIL
        print(f"INHERIT {status}")
        for path in violations:
            print("  cambio fuera de la herencia")
        return exit_code(status)

    if args.evidence_valid:
        docker_jobs = [job for job in ordered_jobs(args.job) if JOBS[job]["docker"]]
        changed = git(
            "diff", "--name-only", f"{args.evidence_valid}..HEAD"
        ).splitlines()
        stale = {job: stale_evidence_paths(job, changed) for job in docker_jobs}
        for job, paths in stale.items():
            print(f"{job}: {'CADUCA' if paths else 'VIGENTE'}")
        return 1 if any(stale.values()) else 0

    jobs = ordered_jobs(args.job or ["freeze", "python", "backend-unit"])
    sha = head_sha()
    out_dir = (args.out or default_out_dir(sha)).resolve()
    if is_inside_repo(out_dir):
        raise SystemExit("la evidencia del gate debe quedar fuera del árbol de trabajo")
    allowed_tags = ALLOWED_TAGS + tuple(args.allow_tag)

    if args.fresh_clone:
        out_dir.mkdir(parents=True, exist_ok=True)
        clone = fresh_clone(sha, out_dir)
        command = [sys.executable, "-B", str(clone / "scripts" / "merge_gate.py")]
        for job in jobs:
            command += ["--job", job]
        for tag in args.allow_tag:
            command += ["--allow-tag", tag]
        command += ["--out", str(out_dir)]
        env = dict(os.environ, SAPI_GATE_BRANCH=branch_name(REPO_ROOT))
        return subprocess.run(command, cwd=clone, env=env).returncode

    summary = run_jobs(jobs, out_dir, REPO_ROOT, allowed_tags)
    print(f"GATE {summary['verdict']} sha={summary['sha'][:12]}")
    return exit_code(summary["verdict"])


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        print("GATE FAIL: incomplete evidence", file=sys.stderr)
        sys.exit(1)
