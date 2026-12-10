<#
.SYNOPSIS
  Install AppCompatCheck's Python environment and create its data directory.
.DESCRIPTION
  Runs from a checkout of the repository. Needs uv (https://docs.astral.sh/uv/).
  Does not need administrator rights, does not change execution policy and
  does not register services or scheduled tasks.
#>
param([string]$DataDir)
. (Join-Path $PSScriptRoot '_common.ps1')

Assert-Uv
$env:APPCOMPAT_DATA_DIR = Get-DataDir $DataDir
Push-Location $script:RepoRoot
try {
    uv sync --locked --no-dev
    if ($LASTEXITCODE -ne 0) { throw 'uv sync failed' }
} finally { Pop-Location }

Invoke-AppCompat @('init')

$web = Join-Path $script:RepoRoot 'apps\web'
if (Get-Command npm -ErrorAction SilentlyContinue) {
    Push-Location $web
    try {
        npm ci --ignore-scripts
        npm run build
    } finally { Pop-Location }
} else {
    Write-Warning 'Node.js not found: the dashboard will not be built. The collector, API and MCP server still work.'
}
Write-Host "Setup complete. Data directory: $env:APPCOMPAT_DATA_DIR"
Write-Host 'Next: scripts\windows\start-collector.ps1'
