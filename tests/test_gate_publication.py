"""Offline regression tests. No Docker daemon, external service or model."""

from contextlib import redirect_stderr, redirect_stdout
import hashlib
from io import StringIO
from types import SimpleNamespace
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import pytest
import yaml

from scripts import freeze_check as freeze
from scripts import merge_gate as gate

MARK = "SYNTHETIC_ONLY_PRIVATE_491"
ROOT = Path(__file__).resolve().parents[1]


def synthetic_summary(result, verdict):
    return {
        "schema": "sapi-merge-gate-v1",
        "sha": "a" * 40,
        "started_utc": gate.utc_now(),
        "finished_utc": gate.utc_now(),
        "jobs": [result],
        "verdict": verdict,
    }


def prepare(tmp_path, monkeypatch):
    output = tmp_path / "channel"
    output.touch()
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))
    for name in ("GITHUB_ENV", "GITHUB_STEP_SUMMARY", "GITHUB_STATE", "GITHUB_PATH"):
        monkeypatch.setenv(name, MARK)
    return output


@pytest.mark.parametrize("job", gate.JOBS)
@pytest.mark.parametrize("code", [0, 1])
def test_only_closed_summary_even_after_failure(
    job, code, tmp_path, monkeypatch, capsys
):
    output = prepare(tmp_path, monkeypatch)

    def synthetic(run, folder, *args):
        assert "GITHUB_OUTPUT" not in os.environ
        for name in ("trace.txt", "nested.xml", "predictions.json", ".env"):
            (folder / name).write_text(MARK)
        run.details = {"observed": {"value": MARK}}
        for _ in range(3 if job == "python" else 1):
            script = (
                "import sys; print(sys.argv[1]); print(sys.argv[1],file=sys.stderr)"
            )
            assert (
                run.run(
                    [
                        sys.executable,
                        "-I",
                        "-B",
                        "-c",
                        script + f";sys.exit({code})",
                        MARK,
                    ]
                )
                == code
            )
        assert MARK not in run.log_path.read_text()
        return gate.FAIL if code else gate.PASS

    for function in ("job_python", "job_backend_unit", "job_freeze", "job_docker"):
        monkeypatch.setattr(gate, function, synthetic)
    monkeypatch.setattr(gate, "head_sha", lambda cwd: "a" * 40)
    assert gate.main(["--job", job, "--ci-summary"]) == code
    key, directory = output.read_text().strip().split("=")
    assert key == "summary_dir" and directory.startswith("sapi-public-")
    path = tmp_path / directory / "summary.json"
    assert [p for p in tmp_path.rglob("*") if p.is_file() and p != output] == [path]
    count = 3 if job == "python" else 1
    status = "FAIL" if code else "PASS"
    assert json.loads(path.read_bytes()) == {
        "schema": 1,
        "job": job,
        "status": status,
        "expected_steps": count,
        "passed_steps": 0 if code else count,
        "failed_steps": count if code else 0,
        "steps": [status] * count,
    }
    streams = capsys.readouterr()
    assert MARK not in streams.out + streams.err + path.read_text() + output.read_text()


@pytest.mark.parametrize(
    "change",
    [
        {"steps": []},
        {"steps": ["FAIL"]},
        {"steps": [MARK]},
        {"status": MARK},
        {"job": "python"},
        {"trace": MARK},
        {"steps": [True]},
        {"status": gate.NOT_VERIFIABLE},
    ],
)
def test_invalid_state_never_announces_file(change, tmp_path, monkeypatch):
    output = prepare(tmp_path, monkeypatch)
    result = {"job": "freeze", "status": "PASS", "steps": ["PASS"], **change}
    monkeypatch.setattr(gate, "run_jobs", lambda *a: synthetic_summary(result, "PASS"))
    with pytest.raises(ValueError):
        gate.ci_gate("freeze")
    assert not output.read_bytes()
    assert not list(tmp_path.rglob("summary.json"))


def test_write_failure_blocks_transfer(tmp_path, monkeypatch):
    output = prepare(tmp_path, monkeypatch)
    result = {"job": "freeze", "status": "FAIL", "steps": ["FAIL"]}
    monkeypatch.setattr(gate, "run_jobs", lambda *a: synthetic_summary(result, "FAIL"))
    original = Path.open

    def deny(path, *args, **kwargs):
        if path.name == "summary.json":
            raise OSError(MARK)
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", deny)
    with pytest.raises(OSError):
        gate.ci_gate("freeze")
    assert not output.read_bytes()


def test_workflow_exact_selection():
    workflow = yaml.safe_load(
        (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf8")
    )
    assert set(workflow["jobs"]) == set(gate.JOBS)
    for job, spec in workflow["jobs"].items():
        steps = spec["steps"]
        gate_step = next(step for step in steps if step.get("id") == "gate")
        assert gate_step["run"].endswith(
            f"scripts/merge_gate.py --job {job} --ci-summary"
        )
        (upload,) = [s for s in steps if "upload-artifact" in s.get("uses", "")]
        assert upload["if"] == "always() && steps.gate.outputs.summary_dir != ''"
        assert upload["with"]["if-no-files-found"] == "error"
        assert upload["with"]["path"] == (
            "$"
            + "{{ runner.temp }}/$"
            + "{{ steps.gate.outputs.summary_dir }}/summary.json"
        )


@pytest.mark.parametrize("code", [0, 27])
def test_native_echo_never_persists(code, tmp_path):
    shell = shutil.which("pwsh") or shutil.which("powershell")
    if not shell:
        pytest.skip("PowerShell required for native harness")
    script = ROOT / "scripts/w0_host_checks.ps1"
    command = r"""
    $ErrorActionPreference = "Stop"
    $utf8 = New-Object Text.UTF8Encoding $false
    $EvidenceErrors = New-Object System.Collections.Generic.List[string]
    $tokens=$null; $errors=$null
    $ast=[Management.Automation.Language.Parser]::ParseFile($env:CHECK_SCRIPT,
        [ref]$tokens,[ref]$errors)
    if ($errors.Count) { exit 8 }
    foreach ($d in $ast.FindAll({param($x)
        $x -is [Management.Automation.Language.FunctionDefinitionAst]},$false)) {
        if ($d.Name -in @("Save-Evidence","Add-Log","Invoke-Native")) {
            . ([scriptblock]::Create($d.Extent.Text))
        }
    }
    $env:POSTGRES_PASSWORD="prior"
    $arguments = @("-I","-B","echo.py",$env:FAKE)
    $secret = @{POSTGRES_PASSWORD=$env:FAKE}
    $result=Invoke-Native "native.txt" $env:TEST_PY $arguments $env:FAKE -Secrets $secret
    if ($env:POSTGRES_PASSWORD -ne "prior" -or !$result.out.Contains($env:FAKE)) {exit 9}
    exit $result.code
    """
    (tmp_path / "echo.py").write_text(
        "import os,sys; assert os.environ['POSTGRES_PASSWORD']==sys.argv[1]; "
        "print(sys.argv[1]);print(sys.argv[1],file=sys.stderr);"
        f"sys.exit({code})"
    )
    result = subprocess.run(
        [shell, "-NoProfile", "-NonInteractive", "-Command", command],
        cwd=tmp_path,
        capture_output=True,
        timeout=20,
        env=dict(
            os.environ, CHECK_SCRIPT=str(script), FAKE=MARK, TEST_PY=sys.executable
        ),
    )
    assert result.returncode == code
    assert MARK.encode() not in result.stdout + result.stderr
    assert (tmp_path / "native.txt").read_text().strip() == f"exit={code}"


@pytest.mark.parametrize("mode", ["strict", "skip", "missing", "extra"])
def test_freeze_private_input_never_reused(mode, tmp_path, monkeypatch):
    run = gate.JobRun("freeze", tmp_path, ROOT)

    def fake(command):
        rows = [
            {"check": key, "status": "PASS"} for key in gate.MANDATORY_FREEZE_CHECKS
        ]
        if mode == "skip":
            rows[0]["status"] = "SKIP"
        if mode == "extra":
            rows[0]["observed"] = MARK
        if mode != "missing":
            Path(command[command.index("--json") + 1]).write_text(
                json.dumps({"sha": run.revision, "checks": rows})
            )
        return 0

    monkeypatch.setattr(run, "run", fake)
    if mode == "strict":
        assert gate.job_freeze(run, tmp_path, ()) == "PASS"
    else:
        with pytest.raises((ValueError, OSError)):
            gate.job_freeze(run, tmp_path, ())
    assert not list(tmp_path.rglob("*.json"))


@pytest.mark.parametrize(
    "job", [job for job, spec in gate.JOBS.items() if spec["docker"]]
)
def test_unavailable_is_not_success(job, tmp_path, monkeypatch):
    output = prepare(tmp_path, monkeypatch)
    monkeypatch.setattr(gate, "head_sha", lambda cwd: "b" * 40)
    monkeypatch.setattr(gate, "docker_available", lambda: False)
    monkeypatch.setattr(gate, "powershell_command", lambda: None)
    assert gate.main(["--job", job, "--ci-summary"]) == 2
    directory = output.read_text().strip().split("=")[1]
    report = json.loads((tmp_path / directory / "summary.json").read_bytes())
    assert report["status"] == gate.NOT_VERIFIABLE
    assert report["steps"] == []


CHECKED_JOBS = (
    "freeze",
    "sql-migration-validation",
    "flyway-integration",
    "container-smoke",
)
REVISION = "b" * 40


def fake_host(folder, job, case, failed):
    folder.mkdir()
    checks = []
    stamp = gate.utc_now()
    for index, name in enumerate(gate.JOBS[job]["checks"]):
        assertions = gate.HOST_ASSERTIONS[name].split()
        bad = failed and index == 0
        failures = [assertions[-1]] if bad else []
        check = dict(
            check=name,
            kind=gate.HOST_KINDS[name],
            status="FAIL" if bad else "PASS",
            failures=failures,
        )
        checks.append(check)
        detail = dict(
            **check,
            started_utc=stamp,
            finished_utc=stamp,
            log=name + ".txt",
            expected={k: True for k in assertions},
            observed={k: k not in failures for k in assertions},
        )
        if case == "partial_detail":
            detail["observed"].pop(assertions[-1])
        if case == "false_boolean":
            detail["expected"][assertions[0]] = 1
        if case == "incoherent":
            detail["observed"][assertions[0]] = False
        (folder / (name + ".json")).write_text(json.dumps(detail))
        (folder / (name + ".txt")).write_text(
            f"# {name} - {check['kind']}\n# sha={REVISION} utc={stamp}\nexit=0\n"
        )
        if name == "sql-migration-validation":
            (folder / (name + ".detail.txt")).write_text((check["status"] + "\n") * 2)
    report = dict(
        schema="sapi-w0-host-checks-v1",
        sha=REVISION,
        started_utc=stamp,
        finished_utc=stamp,
        powershell="7.4.0",
        checks=checks,
        overall="FAIL" if failed else "PASS",
        harness_evidence=dict(
            status="PASS", write_errors=[], outdir_cloud_synced=False
        ),
    )
    if case == "harness_failure":
        report["harness_evidence"]["status"] = "FAIL"
    elif case == "wrong_clock":
        report["started_utc"] = "9999-01-01T00:00:00Z"
    elif case == "foreign":
        report["sha"] = "c" * 40
    elif case == "unknown":
        report["sha"] = "unknown"
    elif case == "short":
        report["sha"] = REVISION[:12]
    elif case == "no_sha":
        del report["sha"]
    elif case == "harness":
        report["harness_evidence"]["write_errors"] = [MARK]
    elif case == "overall":
        report["overall"] = "FAIL" if not failed else "PASS"
    elif case == "kind":
        checks[0]["kind"] = MARK
    elif case == "empty_failures":
        checks[0]["failures"] = []
    return report


def fake_report(job, command, case):
    failed = case in {
        "fail",
        "failed_extra",
        "failed_missing",
        "empty_failures",
        "failed_foreign",
        "failed_zero",
        "failed_truncated",
    }
    code = 1 if failed or case == "wrong_exit" else 0
    if case == "failed_zero":
        code = 0
    if case == "generator_error":
        code = 3
    if job == "freeze":
        target = Path(command[command.index("--json") + 1])
        report = {
            "sha": REVISION,
            "checks": [
                {"check": k, "status": "PASS"} for k in gate.MANDATORY_FREEZE_CHECKS
            ],
        }
        if failed:
            report["checks"][0]["status"] = "FAIL"
    else:
        target = Path(command[command.index("-OutDir") + 1]) / "summary.json"
        report = fake_host(target.parent, job, case, failed)
    rows = report["checks"]
    if case in ("extra", "failed_extra"):
        rows[0]["observed"] = MARK
    elif case == "failed_foreign":
        report["sha"] = "d" * 40
    elif case == "incomplete":
        rows.pop()
    elif case == "duplicate":
        rows.append(rows[0])
    elif case == "wrong_type":
        rows[0]["status"] = True
    elif case == "skip":
        rows[0]["status"] = "SKIP"
    elif case == "unknown_status":
        rows[0]["status"] = MARK
    elif case == "wrong_name":
        rows[0]["check"] = MARK
    elif case == "invalid_checks":
        report["checks"] = {}
    elif case == "missing" or case == "failed_missing":
        return code
    data = json.dumps(report)
    if case in ("invalid_json", "failed_truncated"):
        data = "{"
    if case == "duplicate_field":
        data = '{"checks":[],' + data[1:]
    target.write_text(data)
    if case == "hardlink":
        os.link(target, target.parent.parent / "linked")
    if case == "unexpected":
        (target.parent / "unexpected.xml").write_text(MARK)
    if job != "freeze" and case != "no_manifest":
        lines = [
            hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.name
            for p in target.parent.iterdir()
        ]
        if case == "bad_hash":
            lines[0] = "0" * 64 + lines[0][64:]
        if case == "duplicate_manifest":
            lines.append(lines[0])
        (target.parent / "manifest.sha256").write_text("\n".join(lines) + "\n")
    return code


def check_ci(job, case, tmp_path, monkeypatch, capsys):
    output = prepare(tmp_path, monkeypatch)
    evaluated = tmp_path / "evaluated"
    evaluated.mkdir()
    calls = []

    def revision(cwd):
        calls.append(cwd)
        return REVISION if cwd == evaluated else "d" * 40

    monkeypatch.setattr(gate, "REPO_ROOT", evaluated)
    monkeypatch.setattr(gate, "head_sha", revision)
    monkeypatch.setattr(gate, "powershell_command", lambda: ["synthetic"])
    monkeypatch.setattr(gate, "docker_available", lambda: True)
    completed = []

    def fake(run, command):
        code = fake_report(job, command, case)
        run.commands.append("FAIL" if code else "PASS")
        completed.append(code)
        return code

    monkeypatch.setattr(gate.JobRun, "run", fake)
    result = gate.main(["--job", job, "--ci-summary"])
    captured = capsys.readouterr()
    assert calls == [evaluated] * (2 if job == "freeze" else 1)
    assert len(completed) == 1
    assert MARK not in captured.out + captured.err + output.read_text()
    if case in ("ok", "fail"):
        assert result == completed[0] == int(case == "fail")
        assert captured.err == ""
        key, dirname = output.read_text().strip().split("=")
        assert key == "summary_dir"
        payload = json.loads((tmp_path / dirname / "summary.json").read_bytes())
        assert payload["job"] == job and payload["status"] == (
            "PASS" if case == "ok" else "FAIL"
        )
        assert payload["steps"] == [payload["status"]]
    else:
        assert result == 1 and captured.err == "GATE FAIL: incomplete evidence\n"
        assert not output.read_bytes()
        assert not list(tmp_path.glob("sapi-public-*"))


@pytest.mark.parametrize("job", CHECKED_JOBS)
@pytest.mark.parametrize(
    "case",
    [
        "ok",
        "fail",
        "missing",
        "failed_missing",
        "hardlink",
        "invalid_json",
        "duplicate_field",
        "extra",
        "failed_extra",
        "incomplete",
        "duplicate",
        "wrong_type",
        "skip",
        "unknown_status",
        "wrong_name",
        "invalid_checks",
        "wrong_exit",
        "generator_error",
        "failed_zero",
        "failed_truncated",
    ],
)
def test_evidence_through_ci(job, case, tmp_path, monkeypatch, capsys):
    check_ci(job, case, tmp_path, monkeypatch, capsys)


@pytest.mark.parametrize("job", CHECKED_JOBS[1:])
@pytest.mark.parametrize(
    "case",
    [
        "no_sha",
        "harness_failure",
        "wrong_clock",
        "short",
        "unknown",
        "foreign",
        "failed_foreign",
        "harness",
        "overall",
        "kind",
        "partial_detail",
        "false_boolean",
        "incoherent",
        "empty_failures",
        "no_manifest",
        "unexpected",
        "bad_hash",
        "duplicate_manifest",
    ],
)
def test_host_evidence_through_ci(job, case, tmp_path, monkeypatch, capsys):
    check_ci(job, case, tmp_path, monkeypatch, capsys)


@pytest.mark.parametrize("job", CHECKED_JOBS[1:])
@pytest.mark.parametrize("failure", [False, True])
def test_real_host_writer_with_synthetic_checks(
    job, failure, tmp_path, monkeypatch, capsys
):
    """Use the actual PS result, summary and manifest writers, never a daemon."""
    shell = gate.powershell_command()
    if not shell:
        pytest.skip("PowerShell required for host serialization")
    output = prepare(tmp_path, monkeypatch)
    workspace = tmp_path / "evaluated"
    workspace.mkdir()
    harness = (ROOT / gate.HOST_CHECKS_SCRIPT).read_text(encoding="utf8")
    functions = {
        "container-smoke-ml": "Check-MlContainer",
        "container-smoke-backend": "Check-BackendContainer",
        "flyway-integration": "Check-FlywayIntegration",
        "sql-migration-validation": "Check-SqlMigrationValidation",
    }
    doubles = [
        "function git { '" + REVISION + "' }",
        "function docker { throw 'unexpected daemon call' }",
    ]
    for name, fn in functions.items():
        keys = gate.HOST_ASSERTIONS[name].split()
        doubles.append("function " + fn + "($r, $log, $short) {")
        doubles.append(
            '  $op = Invoke-Native $log $env:TEST_INTERPRETER @("-I","-B","result.py")'
        )
        for key in keys:
            outcome = "($op.code -eq 0)" if key == keys[-1] else "$true"
            doubles.append(f'  Expect $r "{key}" "synthetic" $op.out {outcome}')
        if name == "sql-migration-validation":
            doubles.append(
                '  $state = if ($op.code -eq 0) { "PASS" } else { "FAIL" }\n'
                "  @($state,$state) | Out-File -Encoding utf8 -FilePath "
                '(Join-Path $OutDir "sql-migration-validation.detail.txt")'
            )
        doubles.append("}")
    marker = "$sha = (& git -C $repo rev-parse HEAD 2>$null)"
    assert harness.count(marker) == 1
    path = workspace / "synthetic.ps1"
    path.write_text(
        harness.replace(marker, "\n".join(doubles) + "\n" + marker),
        encoding="utf-8-sig",
    )
    (workspace / "result.py").write_text(
        f"print('{MARK}'); raise SystemExit({int(failure)})"
    )
    monkeypatch.setenv("TEST_INTERPRETER", sys.executable)
    monkeypatch.setattr(gate, "REPO_ROOT", workspace)
    monkeypatch.setattr(gate, "HOST_CHECKS_SCRIPT", str(path))
    monkeypatch.setattr(
        gate, "head_sha", lambda cwd: REVISION if cwd == workspace else "e" * 40
    )
    monkeypatch.setattr(gate, "docker_available", lambda: True)
    assert gate.main(["--job", job, "--ci-summary"]) == int(failure)
    streams = capsys.readouterr()
    assert not streams.err and MARK not in streams.out
    key, directory = output.read_text().strip().split("=")
    assert key == "summary_dir"
    public = json.loads((tmp_path / directory / "summary.json").read_bytes())
    assert public["status"] == ("FAIL" if failure else "PASS")
    assert public["failed_steps"] == int(failure)
    assert MARK not in json.dumps(public)


@pytest.mark.parametrize("code", [0, 1])
@pytest.mark.parametrize(
    "case",
    [
        "same",
        "missing",
        "short",
        "unknown",
        "foreign",
        "changed",
        "after",
        "invalid_type",
    ],
)
def test_freeze_producer_revision_through_publication(
    case, code, tmp_path, monkeypatch, capsys
):
    """Run real F1 and both JSON boundaries against disconnected Git and check doubles."""
    output = prepare(tmp_path, monkeypatch)
    checkout = tmp_path / "checkout"
    checkout.mkdir()
    foreign = "c" * 40
    initial = foreign if case == "foreign" else REVISION
    producer_heads = iter([initial, foreign if case == "changed" else initial])
    consumer_heads = iter([REVISION, foreign if case == "after" else REVISION])
    monkeypatch.setattr(gate, "REPO_ROOT", checkout)
    monkeypatch.setattr(freeze, "REPO_ROOT", checkout)
    monkeypatch.setattr(freeze, "BASELINE", REVISION)
    monkeypatch.setattr(freeze, "PINNED_TAGS", {"fixture": "a" * 40})

    def consumer_head(cwd):
        assert cwd == checkout
        return next(consumer_heads)

    def producer_git(*args):
        if args == ("rev-parse", "HEAD"):
            return next(producer_heads)
        return {
            ("tag", "-l"): "fixture",
            ("ls-remote", "--tags", "--refs", "origin"): "a" * 40
            + "\trefs/tags/fixture",
            ("ls-remote", "origin", "refs/heads/main"): REVISION,
        }[args]

    def ancestor(command, cwd, capture_output):
        assert command == ["git", "merge-base", "--is-ancestor", REVISION, foreign]
        assert cwd == checkout and capture_output
        return SimpleNamespace(returncode=0)

    def synthetic_checks(report, skip):
        assert not skip
        for key in gate.MANDATORY_FREEZE_CHECKS[4:]:
            failed = code == 1 and key == "F2 fingerprint Modelo D"
            report.add(key, "FAIL" if failed else "PASS", MARK, MARK)

    monkeypatch.setattr(gate, "head_sha", consumer_head)
    monkeypatch.setattr(freeze, "git", producer_git)
    monkeypatch.setattr(freeze, "subprocess", SimpleNamespace(run=ancestor))
    for check in (
        "accidental",
        "file_pins",
        "contracts",
        "ml_service",
        "readiness",
        "frozen_paths",
        "artifacts",
    ):
        monkeypatch.setattr(freeze, "check_" + check, lambda *args: None)
    monkeypatch.setattr(freeze, "check_fingerprint", synthetic_checks)
    producer_results = []

    def produce(run, command):
        path = Path(command[command.index("--json") + 1])
        monkeypatch.setattr(sys, "argv", command[2:])
        console = StringIO()
        with redirect_stdout(console), redirect_stderr(console):
            actual = freeze.main()
        assert initial not in console.getvalue() and MARK not in console.getvalue()
        if case == "changed":
            assert actual == 1 and not path.exists()
            assert console.getvalue() == "FREEZE CHECK FAILED\n"
        else:
            assert actual == code
            evidence = json.loads(path.read_bytes())
            assert evidence["sha"] == initial and len(evidence["checks"]) == 27
            if case == "missing":
                del evidence["sha"]
            elif case == "short":
                evidence["sha"] = initial[:12]
            elif case == "unknown":
                evidence["sha"] = "unknown"
            elif case == "invalid_type":
                evidence["sha"] = [initial]
            path.write_text(json.dumps(evidence))
        producer_results.append(actual)
        # A broken producer may even return zero without a report.
        run.commands.append(gate.FAIL if code else gate.PASS)
        return code

    monkeypatch.setattr(gate.JobRun, "run", produce)
    result = gate.main(["--job", "freeze", "--ci-summary"])
    captured = capsys.readouterr()
    assert producer_results == [1 if case == "changed" else code]
    assert next(producer_heads, None) is None and next(consumer_heads, None) is None
    if case == "same":
        assert result == code and not captured.err
        key, folder = output.read_text().strip().split("=")
        assert key == "summary_dir"
        data = (tmp_path / folder / "summary.json").read_text()
        assert REVISION not in data and "sha" not in json.loads(data)
        assert json.loads(data)["status"] == ("FAIL" if code else "PASS")
    else:
        assert result == 1 and captured.err == "GATE FAIL: incomplete evidence\n"
        assert output.read_bytes() == b""
        assert not list(tmp_path.glob("sapi-public-*"))
