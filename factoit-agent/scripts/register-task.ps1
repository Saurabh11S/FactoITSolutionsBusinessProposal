# Registers a Windows Task Scheduler job that runs the agent every day at the given time.
# The job runs only while you are logged in, because the lead finder opens a visible browser window.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1 [-Time 09:00] [-Remove]
param(
  [string]$Time = '09:00',
  [switch]$Remove
)
$name = 'FactoIT Agent Daily'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  "Removed scheduled task '$name'."
  return
}

$script = Join-Path $PSScriptRoot 'daily.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2) -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
"Registered '$name' to run daily at $Time. Logs: data\logs\daily-<date>.log"
"Test it now with:  Start-ScheduledTask -TaskName '$name'"
