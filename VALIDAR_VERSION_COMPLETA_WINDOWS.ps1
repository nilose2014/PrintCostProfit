# PCP — batería completa de regresión para Windows; versión leída desde package.json.
# Este script valida la versión, pero NO compila ni genera el instalador.
[CmdletBinding()]
param([switch]$RebuildDependencyCache)
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
Set-Location -LiteralPath $Root
. (Join-Path $Root 'scripts\windows-build-common.ps1')

Write-Host ''
$PackageManifest = Get-Content -LiteralPath (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
$PcpVersion = [string]$PackageManifest.version
if ($PcpVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'La versión de package.json no es válida.' }
Write-Host "PRINT COST & PROFIT $PcpVersion - VALIDACION COMPLETA WINDOWS" -ForegroundColor Cyan
Write-Host '==========================================================' -ForegroundColor Cyan
$build = Initialize-PcpBuildEnvironment -ProjectRoot $Root -RebuildDependencyCache:$RebuildDependencyCache
$node = $build.NodePath
$npm = $build.NpmPath
Write-Host "Node.js: $($build.NodeVersion) · npm: $($build.NpmVersion)" -ForegroundColor Green
Write-Host "Dependencias: $($build.CachePath)" -ForegroundColor Gray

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
& $node '.\tests\windows-build-pipeline-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'La configuración de compilación rápida y validación completa no es coherente.' }

Write-Host 'Validando conexión Bambu Lab A1 por MQTT LAN y protección del código de acceso...' -ForegroundColor Yellow
& $npm run test:bambu-a1-integration
& $npm run test:bambu-ftps-gcode
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la integración Bambu A1 y la lectura FTPS.' }
& $npm run test:monitor-unpriced-spool-expense
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el registro de gasto personal con bobinas sin precio.' }
& $npm run test:bambu-a1-manual-accounting
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el registro manual de gasto personal/venta de Bambu A1 con G-code pendiente.' }
& $npm run test:bambu-camera
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de cámara Bambu A1.' }
& $npm run test:creality-i7-gcode-3mf
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la lectura del G-code 3MF activo de la Creality i7.' }
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la integración Bambu Lab A1.' }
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
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la exportación nativa de perfiles y colores del Estudio de moldes.' }

Write-Host 'Validando Diseños plegables: bisagras, cinemática, 3MF, SQLite y traducciones...' -ForegroundColor Yellow
& $npm run test:moldlab-native-algorithm-provenance
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de algoritmos nativos de MoldLab.' }
& $npm run test:moldlab-foldable
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de Diseños plegables.' }
Write-Host 'Ejecutando regresiones del Monitor CFS...' -ForegroundColor Yellow
& $npm run test:monitor-cfs-assignment
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de asignación de bobinas del Monitor.' }
& $npm run test:monitor-background-printer-event-identity
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la identificación de eventos de impresoras en segundo plano.' }
& $npm run test:printer-speech-completion
if ($LASTEXITCODE -ne 0) { throw 'Han fallado los avisos hablados de finalización de impresión.' }
& $npm run test:monitor-u1-spool-index-null-guard
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la protección de índices de bobinas del Monitor.' }
Write-Host 'Validando descuento recuperable de filamento y sonidos de eventos del Monitor...' -ForegroundColor Yellow
& $npm run test:monitor-stock-sounds
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de descuento de inventario o sonidos del Monitor.' }
Write-Host 'Validando animación, progreso y traducciones del refresco multiimpresora...' -ForegroundColor Yellow
& $npm run test:monitor-refresh-progress
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el indicador de actualización del Monitor.' }
Write-Host 'Validando propiedad de geometría estructural por MoldLab Core...' -ForegroundColor Yellow
& $npm run test:moldlab-structural-seat-migration
if ($LASTEXITCODE -ne 0) { throw 'La geometría de alojamientos estructurales no pertenece a MoldLab Core.' }
Write-Host 'Validando el editor Diseño 2D propiedad de MoldLab Core...' -ForegroundColor Yellow
& $npm run test:moldlab-design-editor
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas del editor Diseño 2D.' }
Write-Host 'Verificando que el Workspace no carga archivos del entorn heredado...' -ForegroundColor Yellow
& $node '.\tests\moldlab-workspace-independent-v2.0.372.cjs'
if ($LASTEXITCODE -ne 0) { throw 'El Workspace MoldLab no cumple el contrato de independencia.' }
Write-Host 'Validando la asignación propia de zonas de impresión y modificadores 3MF...' -ForegroundColor Yellow
& $npm run test:laminate-fabrication-reimplementation
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la validación completa de fabricación por zonas y exportación 3MF.' }
& $npm run test:thermoform-moldlab-native-hardware-and-3mf
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las regresiones de herrajes nativos y visor 3D.' }
& $npm run test:moldlab-grid-hardware-seats
if ($LASTEXITCODE -ne 0) { throw 'Han fallado los alojamientos delanteros/traseros de herrajes en MoldLab Core.' }
Write-Host 'Verificando algoritmos propios de zonas de impresión y distancia raster...' -ForegroundColor Yellow
& $npm run test:inherited-algorithm-reimplementation
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de algoritmos independientes de MoldLab.' }
Write-Host 'Validando el flujo propio de Termoformado, worker, Manifold y exportación 3MF...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-thermoform
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el flujo independiente de Termoformado.' }
Write-Host 'Validando valores predeterminados, tarjetas de regiones, complemento del conector y vista completa...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-current-regressions
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas actuales de Termoformado.' }
Write-Host 'Validando generación por fases, regeneración manual y progreso del Termoformado...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-generation-indicator
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la separación entre vista previa y fabricación de matrices.' }
Write-Host 'Comprobando movimiento en vivo de herrajes y navegación entre pasos...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-live-hardware-preview
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el movimiento en vivo de los herrajes.' }
& $npm run test:moldlab-workspace-step-navigation
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la navegación entre los pasos del Termoformado.' }
Write-Host 'Validando el kit de fabricación ZIP y sus 3MF por laminador...' -ForegroundColor Yellow
& $npm run test:thermoform-moldlab-kit-clone-compat
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la generación o validación del kit ZIP.' }
Write-Host 'Validando perfiles activos Bambu/Orca y parámetros nativos del proyecto 3MF de cuatro placas...' -ForegroundColor Yellow
& $npm run test:thermoform-moldlab-profile-driven
if ($LASTEXITCODE -ne 0) { throw 'No se han podido validar los perfiles activos del laminador y el 3MF multicolor de cuatro placas.' }
Write-Host 'Validando las cuatro etapas, la descarga ZIP y el guardado nativo de Windows...' -ForegroundColor Yellow
& $npm run test:moldlab-thermoform-three-stage-zip
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la navegación de etapas o la descarga del kit ZIP.' }
Write-Host 'Validando el panel de resultados y el guardado de ZIP/3MF/STL...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-result-panel
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el contrato de exportación ZIP/3MF/STL.' }
Write-Host 'Verificando la ayuda contextual de los cuatro pasos y sus traducciones...' -ForegroundColor Yellow
& $npm run test:moldlab-thermoform-field-help
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la ayuda en línea o sus traducciones.' }
Write-Host 'Validando Estudio de moldes independiente, geometría Manifold, worker, SQLite y exportaciones...' -ForegroundColor Yellow
& $npm run test:mold-studio-workspace
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las pruebas de Estudio de moldes.' }
Write-Host 'Validando el selector interactivo de dirección de extracción...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-pull-axis
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado el análisis de las seis direcciones de extracción.' }
Write-Host 'Validando colisiones, mallas, apoyo y límites de la impresora antes de exportar...' -ForegroundColor Yellow
& $npm run test:moldlab-workspace-physical-preflight
if ($LASTEXITCODE -ne 0) { throw 'Ha fallado la validación geométrica de fabricación.' }
Write-Host 'Verificando recursos locales, fuentes, resolver y versiones del escritorio...' -ForegroundColor Yellow
& $node '.\tests\desktop-runtime-assets-v2.0.664.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Han fallado las comprobaciones de recursos del escritorio.' }
Write-Host 'Verificando dependencias locales del proceso Electron...' -ForegroundColor Yellow
& $node '.\tests\electron-main-local-dependencies-v2.0.258.cjs'
if ($LASTEXITCODE -ne 0) { throw 'El manifiesto app.asar omite una dependencia local de Electron.' }
Write-Host 'Comprobando sincronización de versiones, caché y rutas de pruebas...' -ForegroundColor Yellow
& $node '.\tests\windows-build-version-sync-v2.0.692.cjs'
if ($LASTEXITCODE -ne 0) { throw 'Las versiones o las rutas de pruebas no están sincronizadas.' }

Write-Host ''
Write-Host 'VALIDACION COMPLETA FINALIZADA CORRECTAMENTE' -ForegroundColor Green
Write-Host 'No se ha generado ningún EXE. Para compilar, ejecuta COMPILAR_ESCRITORIO_WINDOWS.bat.' -ForegroundColor Gray
