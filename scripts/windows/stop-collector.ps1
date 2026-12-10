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
    # Stop the window and the Python process it started.
    Get-CimInstance Win32_Process -Filter "ParentProcessId = $id" | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
    Stop-Process -Id $id
    Write-Host "Stopped PID $id."
}
Remove-Item $pidFile
