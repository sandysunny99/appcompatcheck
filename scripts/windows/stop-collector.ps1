<#
.SYNOPSIS
  Stop the collector window started by start-collector.ps1 (and only that one).
#>
param([string]$DataDir)
. (Join-Path $PSScriptRoot '_common.ps1')

$pidFile = Join-Path (Get-DataDir $DataDir) 'collector.pid'
if (-not (Test-Path $pidFile)) { Write-Host 'Not running.'; exit 0 }
$id = [int](Get-Content $pidFile)
$process = Get-Process -Id $id -ErrorAction SilentlyContinue
if ($process) {
    # Stop the window and everything it started. The tree is
    # powershell -> uv -> appcompat, so stopping only direct children left the
    # appcompat process running and holding the port.
    & taskkill.exe /PID $id /T /F | Out-Null
    Write-Host "Stopped PID $id and the processes it started."
}
Remove-Item $pidFile
