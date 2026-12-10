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
    # taskkill reports an error for a child that exits on its own while the tree
    # is being stopped (seen with the console host); that is not a failure.
    & taskkill.exe /PID $id /T /F 2>&1 | Out-Null
    Start-Sleep -Milliseconds 500
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) {
        Write-Error "PID $id is still running."
        exit 1
    }
    Write-Host "Stopped PID $id and the processes it started."
}
Remove-Item $pidFile
exit 0
