# DATABASE-BACKUP-SCHEDULE

- **Script:** `D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1`
- **Target RPO:** 6 hours | **Target RTO:** 60 minutes (actual restore drill: `15.93s`)

## Proposed Schedule (Nepal Time — NPT)
| Tier | Schedule | Retention |
| --- | --- | --- |
| Regular | Every 6 hours | 7 days |
| Daily | 03:00 AM NPT | 30 days |
| Weekly | Sunday 03:30 AM NPT | 12 weeks |
| Monthly | 1st of month 04:00 AM NPT | 12 months |
| Restore Drill | Weekly | Audit history |

To register in Windows Task Scheduler (Administrator PowerShell):
```powershell
$action = New-ScheduledTaskAction -Execute "pwsh.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(6) -RepetitionInterval (New-TimeSpan -Hours 6)
Register-ScheduledTask -TaskName "BabinRentals-DB-Backup-6H" -Action $action -Trigger $trigger -Description "Babin Rentals OS 6-hour production DB backup"
```
