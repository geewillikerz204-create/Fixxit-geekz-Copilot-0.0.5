$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$releaseRoot = Join-Path $projectRoot 'release\0.0.5'
$stageRoot = Join-Path $releaseRoot 'zip-stage'
$installerPath = Join-Path $projectRoot 'installer-release\0.0.5\Fixxit-Geekz Copilot Setup 0.0.5.exe'
$zipPath = Join-Path $releaseRoot 'Fixxit-Geekz-Copilot-0.0.5.zip'
$workspaceRoot = Split-Path -Parent $projectRoot
$docsPath = Join-Path $stageRoot 'docs'
$sourceStage = Join-Path $stageRoot 'source'

if (Test-Path -LiteralPath $stageRoot) {
    Remove-Item -LiteralPath $stageRoot -Recurse -Force
}

function Get-Sha256Hex([string]$path) {
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($path)
    try {
        return [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    } finally {
        $stream.Dispose()
        $sha256.Dispose()
    }
}

Push-Location $projectRoot
try {
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\.bin\electron-builder.cmd'))) {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    }

    npm run check
    if ($LASTEXITCODE -ne 0) { throw 'Project checks failed.' }
    npm test
    if ($LASTEXITCODE -ne 0) { throw 'Project tests failed.' }
    node scripts\prepare-release-data.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Release data preparation failed.' }
    npm run dist:app
    if ($LASTEXITCODE -ne 0) { throw 'Copilot app packaging failed.' }
    npm run dist:installer
    if ($LASTEXITCODE -ne 0) { throw 'Installer packaging failed.' }

    if (-not (Test-Path -LiteralPath $installerPath -PathType Leaf)) {
        throw "The 0.0.5 installer was not created: $installerPath"
    }
    if (Test-Path -LiteralPath $stageRoot) {
        Remove-Item -LiteralPath $stageRoot -Recurse -Force
    }
    New-Item -ItemType Directory -Path $docsPath,$sourceStage | Out-Null
    Copy-Item -LiteralPath $installerPath -Destination $stageRoot
    Copy-Item -LiteralPath (Join-Path $projectRoot 'scripts\Launch-Fixxit-Geekz-Installer.cmd') -Destination $stageRoot

    foreach ($directory in @('electron','schemas','scripts','test','animations','PCG-Assets')) {
        $source = Join-Path $projectRoot $directory
        if (Test-Path -LiteralPath $source -PathType Container) {
            Copy-Item -LiteralPath $source -Destination $sourceStage -Recurse
        }
    }
    foreach ($file in @('package.json','package-lock.json','Geekbro.ico','README.md','README.txt','README-Designer-Collaborator-Plan.md','README-Choppa-AI-Shared-Communications-Plan.md','CHANGELOG-0.0.5.txt','SOURCE-AND-ARCHIVE-MIGRATION-LOG.txt')) {
        $source = Join-Path $projectRoot $file
        if (Test-Path -LiteralPath $source -PathType Leaf) {
            Copy-Item -LiteralPath $source -Destination $sourceStage
        }
    }
    Copy-Item -LiteralPath (Join-Path $releaseRoot 'ai-data') -Destination (Join-Path $sourceStage 'AIData') -Recurse
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README-Designer-Collaborator-Plan.md') -Destination $docsPath
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README-Choppa-AI-Shared-Communications-Plan.md') -Destination $docsPath
    foreach ($file in @('README-Flasher-Collaborator-Plan.txt','PegCity-Database-Review-and-Work-Plan.txt','Fixxit-Geekz-Copilot-0.0.5-Blueprint.png','CHANGELOG-0.0.5.txt','SOURCE-AND-ARCHIVE-MIGRATION-LOG.txt')) {
        $source = Join-Path $projectRoot $file
        if (Test-Path -LiteralPath $source -PathType Leaf) {
            Copy-Item -LiteralPath $source -Destination $docsPath
        }
    }
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README.txt') -Destination $stageRoot
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README.md') -Destination $stageRoot

    $installerHash = Get-Sha256Hex (Join-Path $stageRoot 'Fixxit-Geekz Copilot Setup 0.0.5.exe')
    Set-Content -LiteralPath (Join-Path $stageRoot 'SHA256SUMS.txt') -Value "$installerHash  Fixxit-Geekz Copilot Setup 0.0.5.exe" -Encoding ascii
    if (Test-Path -LiteralPath $zipPath) {
        Remove-Item -LiteralPath $zipPath -Force
    }
    Compress-Archive -Path (Join-Path $stageRoot '*') -DestinationPath $zipPath -CompressionLevel Optimal
    $zipHash = Get-Sha256Hex $zipPath
    Set-Content -LiteralPath "$zipPath.sha256" -Value "$zipHash  $(Split-Path -Leaf $zipPath)" -Encoding ascii
    Remove-Item -LiteralPath $stageRoot -Recurse -Force

    Write-Output "Release ZIP: $zipPath"
    Write-Output "SHA-256: $zipHash"
} finally {
    if (Test-Path -LiteralPath $stageRoot) {
        Remove-Item -LiteralPath $stageRoot -Recurse -Force
    }
    Pop-Location
}
