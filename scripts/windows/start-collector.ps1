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

# A collector started another way (or an older copy) may still hold the port;
# a second one could not listen there and the browser would reach the old one.
$listener = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $ownerId = $listener.OwningProcess
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerId" -ErrorAction SilentlyContinue
    Write-Warning "Port 8765 is already in use by $($owner.Name) (PID $ownerId)."
    # The collector runs as python.exe under the appcompat launcher, so match the command line.
    if ($owner -and $owner.CommandLine -match 'appcompat') {
        Write-Host 'That is an older AppCompatCheck collector. Stop it, then run this script again:'
        Write-Host "    Stop-Process -Id $ownerId"
    } else {
        Write-Host 'That is not AppCompatCheck. Close that program, then run this script again.'
    }
    exit 1
}

$command = "`$env:APPCOMPAT_DATA_DIR='$data'; Set-Location '$($script:RepoRoot)'; uv run --locked --no-dev appcompat serve"
$process = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-NoExit', '-Command', $command) -PassThru -WindowStyle Minimized
Set-Content -Path $pidFile -Value $process.Id
Write-Host "Started (PID $($process.Id)). Dashboard: http://127.0.0.1:8765/"
Write-Host 'Run `uv run appcompat token` in the repository folder to get the access token.'
