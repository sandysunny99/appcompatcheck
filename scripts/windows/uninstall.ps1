<#
.SYNOPSIS
  Stop AppCompatCheck and, only with -RemoveData, delete its local data.
.DESCRIPTION
  Without -RemoveData the database, token and configuration are kept.
  The repository checkout itself is never touched.
#>
param([string]$DataDir, [switch]$RemoveData)
. (Join-Path $PSScriptRoot '_common.ps1')

& (Join-Path $PSScriptRoot 'stop-collector.ps1') -DataDir $DataDir
$data = Get-DataDir $DataDir
if ($RemoveData) {
    if (Test-Path $data) {
        Remove-Item -Recurse -Force -Path $data -Confirm
        Write-Host "Removed $data."
    }
} else {
    Write-Host "Kept local data in $data. Re-run with -RemoveData to delete it."
}
