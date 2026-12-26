# Скорость Windows-сборки: win_perf.ps1 <папка сборки>. Окно 1280×720 без вертикальной синхронизации; 5, 60, 250 овец и полная автоферма, по три прогона 60 с после прогрева.
param([Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'
$out = "$Dir\evidence\perf"
New-Item -ItemType Directory -Force $out | Out-Null
$all = foreach ($n in '5', '60', '250', 'auto') {
    $log = "$Dir\logs\perf_$n.log"
    $what = if ($n -eq 'auto') { @('-strigalAuto') } else { @('-strigalHerd', $n) }
    $p = Start-Process "$Dir\win\Strigal.exe" -PassThru -ArgumentList (@('-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720', '-strigalPerf', '-strigalSmoke', "`"$out`"", '-logFile', "`"$log`"") + $what)
    $null = $p.Handle
    $peak = 0
    while (-not $p.HasExited) { $p.Refresh(); $peak = [Math]::Max($peak, $p.WorkingSet64); Start-Sleep -Milliseconds 500 }
    Select-String -Path $log -Pattern '^SMOKE_(START|PERF|OK)|Exception:' | ForEach-Object { $_.Line }
    "PROCESS_MEMORY case=$n peak_working_set_mb=$([int]($peak / 1MB)) exit=$($p.ExitCode)"
}
$all | Set-Content "$Dir\evidence\perf_win.txt" -Encoding utf8
$all
