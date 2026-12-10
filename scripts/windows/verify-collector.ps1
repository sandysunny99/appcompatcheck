<#
.SYNOPSIS
  Collect every source once and report which ones produced data.
.DESCRIPTION
  Exits with code 1 if any source failed. Safe to run at any time: all
  collectors are read-only.
#>
param([string]$DataDir)
. (Join-Path $PSScriptRoot '_common.ps1')

Assert-Uv
$env:APPCOMPAT_DATA_DIR = Get-DataDir $DataDir
Invoke-AppCompat @('collect', '--once') | Out-Null

Push-Location $script:RepoRoot
try {
    $lines = & uv run --locked --no-dev appcompat status
} finally { Pop-Location }

$failed = @()
foreach ($line in $lines) {
    $task = $line | ConvertFrom-Json
    if ($null -ne $task.last_success_at) {
        Write-Host ("OK      {0,-16} {1:N0} ms" -f $task.task, $task.last_duration_ms)
    } else {
        Write-Host ("FAILED  {0,-16} {1}" -f $task.task, $task.last_error)
        $failed += $task.task
    }
}
if ($failed.Count -gt 0) {
    Write-Error "Sources without data: $($failed -join ', ')"
    exit 1
}
Write-Host 'All sources collected.'
