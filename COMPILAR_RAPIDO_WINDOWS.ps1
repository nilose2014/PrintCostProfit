# PCP — compilación rápida del instalador Windows x64; versión leída desde package.json.
[CmdletBinding()]
param(
    [string]$FocusedTestScript = '',
    [switch]$RebuildDependencyCache
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
Set-Location -LiteralPath $Root
. (Join-Path $Root 'scripts\windows-build-common.ps1')

Write-Host ''
$PackageManifest = Get-Content -LiteralPath (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$PcpVersion = [string]$PackageManifest.version
if ($PcpVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'La versión de package.json no es válida.' }
Write-Host "PRINT COST & PROFIT $PcpVersion - COMPILACION RAPIDA WINDOWS x64" -ForegroundColor Cyan
Write-Host '==============================================================' -ForegroundColor Cyan
$build = Initialize-PcpBuildEnvironment -ProjectRoot $Root -RebuildDependencyCache:$RebuildDependencyCache
$node = $build.NodePath
$npm = $build.NpmPath
Write-Host "Node.js: $($build.NodeVersion) · npm: $($build.NpmVersion)" -ForegroundColor Green
Write-Host "Caché de dependencias: $($build.CachePath)" -ForegroundColor Gray

Write-Host 'Comprobando dependencias de compilación...' -ForegroundColor Yellow
& $npm run test:github-release-audit
if ($LASTEXITCODE -ne 0) { throw 'La auditoría de publicación GitHub 2.1.0 no ha superado las comprobaciones.' }
& $npm run test:release-package-audit
if ($LASTEXITCODE -ne 0) { throw 'La auditoría de manifiestos, licencias y recursos de distribución ha fallado.' }
& $npm run test:windows-test-pattern-runner
if ($LASTEXITCODE -ne 0) { throw 'El lanzador portable de filtros de pruebas no conserva los argumentos.' }
& $node '.\tests\installer-nsis-resource-v2.0.692.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La guía post-instalación de Orca no está correctamente integrada en NSIS.' }
& $node '.\tests\help-documents-v2.0.692.test.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La documentación local de Ayuda o sus capturas no están completas.' }
& $node '.\tests\orca-postinstall-wizard-v2.0.692.test.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La configuración post-instalación de Orca no está completa.' }
& $node '.\tests\packaged-third-party-licenses-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La distribución de licencias de terceros no está completa. No se continuará.' }
& $node '.\scripts\check-build-dependencies.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Faltan dependencias necesarias. Vuelve a ejecutar con -RebuildDependencyCache.' }
& $node '.\scripts\prepare-three-runtime-resource.cjs'
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron materializar los módulos Three.js para el servidor local de MoldLab.' }

if ($FocusedTestScript) {
    $scriptCheck = @'
const p = require('./package.json');
const name = process.argv[1];
if (!p.scripts || !Object.prototype.hasOwnProperty.call(p.scripts, name)) {
  console.error(`No existe el script de pruebas npm: ${name}`);
  process.exit(2);
}
'@
    & $node -e $scriptCheck $FocusedTestScript
    if ($LASTEXITCODE -ne 0) { throw "No se puede ejecutar la prueba enfocada '$FocusedTestScript'." }
    Write-Host "Ejecutando prueba enfocada: $FocusedTestScript" -ForegroundColor Yellow
    & $npm run $FocusedTestScript
    if ($LASTEXITCODE -ne 0) { throw "La prueba enfocada '$FocusedTestScript' ha fallado. No se generará el instalador." }
}

Write-Host "Validando interfaz PCP $($PcpVersion): exportación 2D/3MF, plantillas, diseños plegables desactivados y avisos del Monitor..." -ForegroundColor Yellow
& $npm run test:pcp-655-ui-and-exports
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de la actualización de interfaz y exportación 2D/3D.' }
Write-Host 'Validando el editor 2D: malla, selección múltiple, alineación y traducciones...' -ForegroundColor Yellow
& $npm run test:mesh-transform
if ($LASTEXITCODE -ne 0) { throw "Las pruebas de transformación 3D han fallado." }
& $npm run test:modeling-studio
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de la suite de modelado 3D.' }
& $npm run test:moldlab-professional-menus
if ($LASTEXITCODE -ne 0) { throw 'Han fallado los menús profesionales de MoldLab.' }
& $npm run test:design-editor-reimplementation
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas del editor de diseño 2D.' }
& $npm run test:design-editor-639
if ($LASTEXITCODE -ne 0) { throw 'Han fallado el grosor, borrado total, ejemplos o traducciones del editor 2D.' }
& $npm run test:mold-studio-profiles-639
if ($LASTEXITCODE -ne 0) { throw 'Han fallado los perfiles geométricos de cajas y moldes.' }
Write-Host 'Validando exportación nativa del Estudio de moldes y colores reales de los perfiles del laminador...' -ForegroundColor Yellow
& $npm run test:mold-studio-native-slicer-export
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la exportación nativa de perfiles y colores del Estudio de moldes. No se generará el instalador.' }

Write-Host 'Validando Diseños plegables: bisagras, cinemática, 3MF, SQLite y traducciones...' -ForegroundColor Yellow
& $npm run test:moldlab-native-algorithm-provenance
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de algoritmos nativos de MoldLab.' }
& $npm run test:moldlab-foldable
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de Diseños plegables. No se generará el instalador.' }
& $npm run test:moldlab-i18n
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las traducciones completas de MoldLab. No se generará el instalador.' }

Write-Host 'Validando los cambios de Termoformado de esta versión...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-current-regressions
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de regiones, ajustes predeterminados, herrajes o vista completa. No se generará el instalador.' }
& $npm run test:inherited-algorithm-reimplementation
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la validación de algoritmos independientes de zonas y bordes raster.' }
& $npm run test:monitor-refresh-progress
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el indicador de actualización del Monitor. No se generará el instalador.' }
& $npm run test:monitor-background-printer-event-identity
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la identificación de eventos de impresoras en segundo plano.' }
& $npm run test:printer-speech-completion
if ($LASTEXITCODE -ne 0) { throw 'Han fallado los avisos hablados de finalización de impresión.' }
& $npm run test:monitor-u1-spool-index-null-guard
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la protección de índices de bobinas del Monitor.' }
& $npm run test:monitor-live-filament-i18n
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el renderizado de filamentos en vivo del Monitor. No se generará el instalador.' }
& $npm run test:monitor-unpriced-spool-expense
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el registro de gasto personal con bobinas sin precio. No se generará el instalador.' }
& $npm run test:bambu-a1-manual-accounting
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el registro manual de gasto personal/venta de Bambu A1 con G-code pendiente.' }
& $npm run test:bambu-ftps-gcode
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la lectura selectiva FTPS del G-code Bambu. No se generará el instalador.' }
& $npm run test:creality-i7-gcode-3mf
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la lectura del G-code 3MF activo de la Creality i7. No se generará el instalador.' }
& $npm run test:bambu-camera
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la cámara LAN de Bambu A1. No se generará el instalador.' }
& $npm run test:moldlab-structural-seat-migration
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la propiedad del cálculo geométrico por MoldLab Core. No se generará el instalador.' }

Write-Host 'Comprobaciones rápidas de recursos, dependencias Electron y versiones...' -ForegroundColor Yellow
& $node '.\tests\desktop-runtime-assets-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las comprobaciones de recursos del escritorio. No se generará el instalador.' }
& $node '.\tests\bambu-a1-integration-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las comprobaciones de integración Bambu A1.' }
& $node '.\tests\electron-main-local-dependencies-v2.0.258.cjs'
if ($LASTEXITCODE -ne 0) { throw 'El manifiesto app.asar omite una dependencia local de Electron. No se generará el instalador.' }
& $node '.\tests\windows-build-version-sync-v2.0.692.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Las versiones o las rutas de pruebas no están sincronizadas. No se generará el instalador.' }
& $node '.\tests\windows-build-pipeline-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La configuración de compilación rápida y validación completa no es coherente.' }
& $node '.\tests\windows-build-installer-artifact-name-v2.1.0.cjs'
if ($LASTEXITCODE -ne 0) { throw 'El nombre del instalador NSIS no coincide con package.json.' }

Write-Host 'Compilando únicamente el instalador EXE; no se ejecuta la batería completa de regresión...' -ForegroundColor Yellow
& $npm run dist:win:setup
if ($LASTEXITCODE -ne 0) { throw "La compilación terminó con código $LASTEXITCODE" }
$artifactTemplate = [string]$PackageManifest.build.win.artifactName
if ([string]::IsNullOrWhiteSpace($artifactTemplate)) { throw 'package.json no define build.win.artifactName.' }
$installerName = $artifactTemplate.Replace('${version}', $PcpVersion).Replace('${ext}', 'exe')
$installer = Join-Path (Join-Path $Root 'dist') $installerName
if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) {
    $availableInstallers = @(Get-ChildItem -LiteralPath (Join-Path $Root 'dist') -Filter '*Setup*.exe' -File -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
    $availableText = if ($availableInstallers.Count) { $availableInstallers -join ', ' } else { '(ninguno)' }
    throw "No se encontró el instalador esperado '$installerName'. EXE detectados: $availableText"
}
& $node '.\tests\installed-third-party-licenses-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'El árbol instalado no conserva todos los avisos de licencia de terceros.' }
Write-Host ''
Write-Host "INSTALADOR WINDOWS $PcpVersion GENERADO" -ForegroundColor Green
Write-Host "EXE: $installer" -ForegroundColor Green
Write-Host 'Validación completa disponible en VALIDAR_VERSION_COMPLETA_WINDOWS.bat.' -ForegroundColor Gray
