# Нагрузка стада в Windows-сборке: win_herd.ps1 <папка сборки>. Окно 1280×720 без вертикальной синхронизации, 5, 60 и 250 овец.
param([Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'
$out = "$Dir\evidence\herd"
New-Item -ItemType Directory -Force $out | Out-Null
$all = foreach ($n in 5, 60, 250) {
    $log = "$Dir\logs\herd_$n.log"
    $p = Start-Process "$Dir\win\Strigal.exe" -PassThru -ArgumentList @('-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720', '-strigalHerd', $n, '-strigalSmoke', "`"$out`"", '-logFile', "`"$log`"")
    $null = $p.Handle
    $peak = 0
    while (-not $p.HasExited) { $p.Refresh(); $peak = [Math]::Max($peak, $p.WorkingSet64); Start-Sleep -Milliseconds 500 }
    Select-String -Path $log -Pattern '^SMOKE_(START|HERD|OK)|Exception:' | ForEach-Object { $_.Line }
    "PROCESS_MEMORY sheep=$n peak_working_set_mb=$([int]($peak / 1MB)) exit=$($p.ExitCode)"
}
$all | Set-Content "$Dir\evidence\herd_win.txt" -Encoding utf8
$all
