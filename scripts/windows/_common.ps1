# Shared helpers for the AppCompatCheck Windows scripts. Dot-source only.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')

function Get-DataDir([string]$Override) {
    if ($Override) { return $Override }
    if ($env:APPCOMPAT_DATA_DIR) { return $env:APPCOMPAT_DATA_DIR }
    return Join-Path $env:LOCALAPPDATA 'AppCompatCheck'
}

function Assert-Uv {
    if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
        throw "uv is not installed. Install it from https://docs.astral.sh/uv/getting-started/installation/ and run this script again."
    }
}

function Invoke-AppCompat([string[]]$Arguments) {
    Push-Location $script:RepoRoot
    try {
        & uv run --locked --no-dev appcompat @Arguments
        if ($LASTEXITCODE -ne 0) { throw "appcompat $($Arguments -join ' ') failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
}
