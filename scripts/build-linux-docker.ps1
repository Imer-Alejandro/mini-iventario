$ErrorActionPreference = "Stop"

# Compila el paquete Linux x64 desde Windows usando Docker SOLO como herramienta
# de build. La app resultante no usa Docker: ejecuta Electron + SQLite local
# dentro del entorno Linux de la Chromebook.
$projectRoot = Split-Path -Parent $PSScriptRoot
$nodeModulesVolume = "mini-inventario-linux-node-modules"

Write-Host "Compilando KortaBusiness para Linux x64 (Debian/ChromeOS)..."
Write-Host "Proyecto: $projectRoot"
Write-Host "Volumen de node_modules: $nodeModulesVolume"

# Se usa un volumen con nombre para que node_modules sea Linux-native y no
# arrastre los binarios de Windows instalados en la máquina de desarrollo.
docker run --rm `
  -v "${projectRoot}:/project" `
  -v "${nodeModulesVolume}:/project/node_modules" `
  -w /project `
  electronuserland/builder:20 `
  sh -c "npm ci && npm run desktop:linux"

if ($LASTEXITCODE -ne 0) {
  Write-Error "La compilación Linux falló con código $LASTEXITCODE."
  exit $LASTEXITCODE
}

Write-Host "Paquetes generados en release-desktop/ (tar.gz y deb)."
