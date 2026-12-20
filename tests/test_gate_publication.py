"""Offline regression tests. No Docker daemon, external service or model."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import pytest
import yaml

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
                json.dumps({"checks": rows})
            )
        return 0

    monkeypatch.setattr(run, "run", fake)
    expected = "PASS" if mode == "strict" else "FAIL"
    assert gate.job_freeze(run, tmp_path, ()) == expected
    assert not list(tmp_path.rglob("*.json"))


def test_unavailable_is_not_success(tmp_path, monkeypatch):
    output = prepare(tmp_path, monkeypatch)
    monkeypatch.setattr(gate, "head_sha", lambda cwd: "b" * 40)
    monkeypatch.setattr(gate, "docker_available", lambda: False)
    monkeypatch.setattr(gate, "powershell_command", lambda: None)
    assert gate.ci_gate("container-smoke") == 2
    directory = output.read_text().strip().split("=")[1]
    report = json.loads((tmp_path / directory / "summary.json").read_bytes())
    assert report["status"] == gate.NOT_VERIFIABLE
    assert report["steps"] == []
