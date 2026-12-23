# Запуск Unity в batchmode. Возвращает exit code самого Unity.
param(
    [Parameter(Mandatory)][string]$Project,
    [Parameter(Mandatory)][string]$Log,
    [string]$Method,
    [string]$Version = '6000.3.30f1',
    [switch]$Create
)
$u = "C:\Program Files\Unity\Hub\Editor\$Version\Editor\Unity.exe"
if (-not (Test-Path $u)) { Write-Host "Unity $Version not found: $u"; exit 2 }
$a = @('-batchmode', '-nographics', '-quit', '-logFile', "`"$Log`"")
if ($Create) { $a += @('-createProject', "`"$Project`"") } else { $a += @('-projectPath', "`"$Project`"") }
if ($Method) { $a += @('-executeMethod', $Method) }
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process $u -ArgumentList $a -Wait -PassThru
Write-Host "unity exit=$($p.ExitCode) sec=$([int]$sw.Elapsed.TotalSeconds)"
exit $p.ExitCode
