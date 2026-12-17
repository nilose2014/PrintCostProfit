[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
Set-Location -LiteralPath $Root

$manifestPath = Join-Path $Root 'package.json'
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    throw "No se encuentra package.json en $Root"
}
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$version = [string]$manifest.version
if ($version -ne '2.1.0') {
    throw "Este validador corresponde a PCP 2.1.0; package.json indica $version"
}

$template = [string]$manifest.build.win.artifactName
if ([string]::IsNullOrWhiteSpace($template)) {
    throw 'package.json no define build.win.artifactName.'
}
$installerName = $template.Replace('${version}', $version).Replace('${ext}', 'exe')
$installer = Join-Path (Join-Path $Root 'dist') $installerName
if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) {
    throw "No se encuentra el instalador generado: $installer"
}

$installerInfo = Get-Item -LiteralPath $installer
if ($installerInfo.Length -lt 1MB) {
    throw "El instalador existe, pero su tamaño parece incorrecto: $($installerInfo.Length) bytes"
}

$licenseTest = Join-Path $Root 'tests\installed-third-party-licenses-v2.0.664.cjs'
if (-not (Test-Path -LiteralPath $licenseTest -PathType Leaf)) {
    throw "No se encuentra la prueba de licencias del árbol instalado: $licenseTest"
}
$node = Get-Command node -ErrorAction Stop
Write-Host "EXE encontrado: $installer" -ForegroundColor Green
Write-Host ("Tamaño: {0:N1} MB" -f ($installerInfo.Length / 1MB)) -ForegroundColor Gray
Write-Host 'Validando licencias y recursos dentro de dist\win-unpacked...' -ForegroundColor Yellow
& $node.Source $licenseTest
if ($LASTEXITCODE -ne 0) {
    throw 'La validación de recursos/licencias del árbol instalado ha fallado.'
}
Write-Host ''
Write-Host "VALIDACIÓN FINAL WINDOWS PCP $version: PASS" -ForegroundColor Green
Write-Host "INSTALADOR LISTO: $installer" -ForegroundColor Green
