<#
.SYNOPSIS
  Start the collector and local gateway in a separate, visible PowerShell window.
.DESCRIPTION
  The process runs as the current user and stops when its window is closed
  or stop-collector.ps1 is run. Nothing is installed as a service.
#>
param([string]$DataDir)
. (Join-Path $PSScriptRoot '_common.ps1')

Assert-Uv
$data = Get-DataDir $DataDir
New-Item -ItemType Directory -Force -Path $data | Out-Null
$pidFile = Join-Path $data 'collector.pid'
if (Test-Path $pidFile) {
    $existing = Get-Process -Id (Get-Content $pidFile) -ErrorAction SilentlyContinue
    if ($existing) { Write-Host "Already running (PID $($existing.Id))."; exit 0 }
}

$command = "`$env:APPCOMPAT_DATA_DIR='$data'; Set-Location '$($script:RepoRoot)'; uv run --locked --no-dev appcompat serve"
$process = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-NoExit', '-Command', $command) -PassThru -WindowStyle Minimized
Set-Content -Path $pidFile -Value $process.Id
Write-Host "Started (PID $($process.Id)). Dashboard: http://127.0.0.1:8765/"
Write-Host 'Run `uv run appcompat token` in the repository folder to get the access token.'
