# Shared Windows build helpers for PCP. Keeps npm dependencies in a reusable
# per-lockfile cache under %LOCALAPPDATA% so each extracted release does not
# need to reinstall the same Electron toolchain.

function Initialize-PcpBuildEnvironment {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$ProjectRoot,
        [switch]$RebuildDependencyCache
    )

    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $nodeCommand) { $nodeCommand = Get-Command node -ErrorAction SilentlyContinue }
    if (-not $nodeCommand) { throw 'No se encuentra Node.js. Instala Node.js 22.12 o posterior.' }

    $npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npmCommand) { $npmCommand = Get-Command npm -ErrorAction SilentlyContinue }
    if (-not $npmCommand) { throw 'No se encuentra npm. Reinstala Node.js incluyendo npm.' }

    $nodePath = $nodeCommand.Source
    $npmPath = $npmCommand.Source
    $nodeVersionText = (& $nodePath --version).Trim().TrimStart('v')
    try { $nodeVersion = [version]$nodeVersionText } catch { throw "No se pudo identificar Node.js: $nodeVersionText" }
    if ($nodeVersion -lt [version]'22.12.0') { throw "Se necesita Node.js 22.12 o posterior. Detectado: $nodeVersionText" }
    $npmVersion = (& $npmPath --version).Trim()

    $root = (Resolve-Path -LiteralPath $ProjectRoot).Path
    $packagePath = Join-Path $root 'package.json'
    $lockPath = Join-Path $root 'package-lock.json'
    if (-not (Test-Path -LiteralPath $packagePath -PathType Leaf)) { throw "No se encuentra package.json en $root" }
    if (-not (Test-Path -LiteralPath $lockPath -PathType Leaf)) { throw "No se encuentra package-lock.json en $root" }

    # Ignore only the root application version in package-lock.json. The
    # dependency graph remains part of the fingerprint, so a real dependency
    # change naturally creates a new cache while PCP patch versions reuse it.
    $hashScript = @'
const fs = require('node:fs');
const crypto = require('node:crypto');
const lock = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
delete lock.version;
if (lock.packages && lock.packages['']) delete lock.packages[''].version;
process.stdout.write(crypto.createHash('sha256').update(JSON.stringify(lock)).digest('hex'));
'@
    $dependencyFingerprint = (& $nodePath -e $hashScript $lockPath).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $dependencyFingerprint) { throw 'No se pudo calcular la huella de dependencias del package-lock.json.' }

    $architecture = if ($env:PROCESSOR_ARCHITECTURE) { $env:PROCESSOR_ARCHITECTURE } else { 'unknown' }
    $cacheKey = "$dependencyFingerprint-node$nodeVersionText-npm$npmVersion-$architecture" -replace '[^A-Za-z0-9._-]', '_'
    $localAppData = $env:LOCALAPPDATA
    if (-not $localAppData) { $localAppData = Join-Path $env:USERPROFILE 'AppData\Local' }
    $cacheRoot = Join-Path $localAppData 'PrintCostProfit\BuildDependencyCache'
    $cacheDirectory = Join-Path $cacheRoot $cacheKey
    $cacheModules = Join-Path $cacheDirectory 'node_modules'
    $cacheMarker = Join-Path $cacheDirectory '.pcp-dependency-cache.json'
    $localModules = Join-Path $root 'node_modules'

    $cacheValid = $false
    if (-not $RebuildDependencyCache -and (Test-Path -LiteralPath $cacheMarker -PathType Leaf) -and (Test-Path -LiteralPath $cacheModules -PathType Container)) {
        try {
            $marker = Get-Content -LiteralPath $cacheMarker -Raw | ConvertFrom-Json
            $cacheValid = ($marker.fingerprint -eq $dependencyFingerprint -and $marker.nodeVersion -eq $nodeVersionText -and $marker.npmVersion -eq $npmVersion -and $marker.architecture -eq $architecture)
        } catch { $cacheValid = $false }
    }

    if (-not $cacheValid) {
        Write-Host 'Preparando caché compartida de dependencias Electron (solo la primera vez o si cambia el package-lock)...' -ForegroundColor Yellow
        if (-not (Test-Path -LiteralPath $cacheRoot -PathType Container)) { New-Item -ItemType Directory -Path $cacheRoot -Force | Out-Null }
        $tempDirectory = Join-Path $cacheRoot ("$cacheKey.tmp-$PID")
        if (Test-Path -LiteralPath $tempDirectory) { Remove-Item -LiteralPath $tempDirectory -Recurse -Force }
        New-Item -ItemType Directory -Path $tempDirectory -Force | Out-Null
        Copy-Item -LiteralPath $packagePath -Destination (Join-Path $tempDirectory 'package.json') -Force
        Copy-Item -LiteralPath $lockPath -Destination (Join-Path $tempDirectory 'package-lock.json') -Force

        Push-Location -LiteralPath $tempDirectory
        try {
            & $npmPath ci --include=dev --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "npm ci terminó con código $LASTEXITCODE. Comprueba la conexión a Internet y vuelve a ejecutar la compilación." }
        } finally {
            Pop-Location
        }

        $requiredCachePaths = @(
            (Join-Path $tempDirectory 'node_modules\electron\package.json'),
            (Join-Path $tempDirectory 'node_modules\electron-builder\package.json'),
            (Join-Path $tempDirectory 'node_modules\ms\package.json')
        )
        foreach ($requiredPath in $requiredCachePaths) {
            if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) { throw "La caché npm está incompleta. Falta: $requiredPath" }
        }

        $markerObject = [pscustomobject]@{
            fingerprint = $dependencyFingerprint
            nodeVersion = $nodeVersionText
            npmVersion = $npmVersion
            architecture = $architecture
            createdUtc = [DateTime]::UtcNow.ToString('o')
        }
        $markerObject | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $tempDirectory '.pcp-dependency-cache.json') -Encoding UTF8

        if (Test-Path -LiteralPath $cacheDirectory) { Remove-Item -LiteralPath $cacheDirectory -Recurse -Force }
        Move-Item -LiteralPath $tempDirectory -Destination $cacheDirectory
        $cacheValid = $true
    } else {
        Write-Host 'Dependencias reutilizadas desde la caché local: no se ejecuta npm ci.' -ForegroundColor Green
    }

    # Attach the reusable dependency tree to this extracted release. A Windows
    # junction avoids administrator-only symbolic-link permissions. If the
    # filesystem refuses a junction, fall back to a normal copy.
    if (Test-Path -LiteralPath $localModules) {
        $existing = Get-Item -LiteralPath $localModules -Force
        if (($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            & $env:ComSpec /c "rmdir `"$localModules`"" | Out-Null
        } else {
            Remove-Item -LiteralPath $localModules -Recurse -Force
        }
    }

    try {
        New-Item -ItemType Junction -Path $localModules -Target $cacheModules -ErrorAction Stop | Out-Null
        Write-Host 'Node_modules enlazado a la caché compartida.' -ForegroundColor Green
    } catch {
        Write-Warning "No se pudo crear el enlace de dependencias; se copiarán los paquetes localmente. Detalle: $($_.Exception.Message)"
        New-Item -ItemType Directory -Path $localModules -Force | Out-Null
        & robocopy $cacheModules $localModules /E /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "No se pudieron copiar las dependencias desde la caché (robocopy $LASTEXITCODE)." }
    }

    return [pscustomobject]@{
        NodePath = $nodePath
        NpmPath = $npmPath
        NodeVersion = $nodeVersionText
        NpmVersion = $npmVersion
        DependencyFingerprint = $dependencyFingerprint
        CachePath = $cacheDirectory
    }
}
