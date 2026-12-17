# Compatibilidad: el nombre histórico ahora ejecuta la compilación rápida.
[CmdletBinding()]
param(
    [string]$FocusedTestScript = '',
    [switch]$RebuildDependencyCache
)
$arguments = @('-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'COMPILAR_RAPIDO_WINDOWS.ps1'))
if ($FocusedTestScript) { $arguments += @('-FocusedTestScript', $FocusedTestScript) }
if ($RebuildDependencyCache) { $arguments += '-RebuildDependencyCache' }
& powershell.exe @arguments
exit $LASTEXITCODE
