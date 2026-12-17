param([int]$Port = 4206, [switch]$Build)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

if ($Build -or -not (Test-Path -LiteralPath (Join-Path $repoRoot "out\MANIFEST.json"))) {
  npm.cmd run build:offline
  if ($LASTEXITCODE -ne 0) { throw "La compilación offline terminó con código $LASTEXITCODE" }
}

node tools/serve-offline.ts out $Port
