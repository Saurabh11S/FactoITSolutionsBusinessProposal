# Runs the agent's daily pipeline and writes a dated log to data/logs.
# Used by the Windows Task Scheduler job (see register-task.ps1). Safe to run by hand too.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$logDir = Join-Path $root 'data\logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir ("daily-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))

"=== $(Get-Date -Format 's') daily run ===" | Out-File -Append -Encoding utf8 $log
npm run agent -- daily *>&1 | Out-File -Append -Encoding utf8 $log
"=== $(Get-Date -Format 's') finished (exit $LASTEXITCODE) ===" | Out-File -Append -Encoding utf8 $log
