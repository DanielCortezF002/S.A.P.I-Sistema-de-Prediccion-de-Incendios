# Sirve el paquete offline (out/) en http://127.0.0.1:<puerto>/ sin dependencias.
# Preferencia: Node (tools/serve-offline.ts). Si no hay Node, usa Python (http.server).
# Uso: powershell -ExecutionPolicy Bypass -File tools/serve-offline.ps1 [-Dir out] [-Port 4173]
param(
  [string]$Dir = "out",
  [int]$Port = 4173
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$full = if ([System.IO.Path]::IsPathRooted($Dir)) { $Dir } else { Join-Path $root $Dir }
if (-not (Test-Path (Join-Path $full "index.html"))) {
  Write-Error "No existe $full\index.html. Ejecuta primero: npm run build:offline"
}
$sums = Join-Path $full "SHA256SUMS"
if (Test-Path $sums) {
  Write-Host "Verificando SHA256SUMS..."
  $bad = 0
  foreach ($line in Get-Content $sums) {
    if ($line -match '^([0-9a-f]{64})  (.+)$') {
      $f = Join-Path $full $Matches[2]
      $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $f).Hash.ToLower()
      if ($h -ne $Matches[1]) { Write-Warning "sha256 distinto: $($Matches[2])"; $bad++ }
    }
  }
  if ($bad -gt 0) { Write-Error "$bad archivos no coinciden con SHA256SUMS" }
  Write-Host "SHA256SUMS OK"
}
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  & node (Join-Path $root "tools/serve-offline.ts") $full $Port
} else {
  $py = Get-Command python -ErrorAction SilentlyContinue
  if (-not $py) { Write-Error "Se necesita Node 24+ o Python 3 para servir el paquete." }
  Write-Host "SAPI Defensa offline: http://127.0.0.1:$Port/"
  & python -m http.server $Port --bind 127.0.0.1 --directory $full
}
