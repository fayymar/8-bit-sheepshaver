# Запуск Unity 6000.3.30f1 для проекта unity/. Возвращает exit code Unity.
#   unity.ps1 -Method Strigal.EditorTools.FarmBuilder.Build -Log farm
#   unity.ps1 -Tests EditMode -Log edit
param(
    [string]$Method,
    [ValidateSet('EditMode', 'PlayMode')][string]$Tests,
    [string]$Filter,
    [Parameter(Mandatory)][string]$Log,
    [string]$LogDir = 'D:\games\sheep_shaver\builds\m2\_logs'
)
$version = '6000.3.30f1'
$unity = "C:\Program Files\Unity\Hub\Editor\$version\Editor\Unity.exe"
$project = (Resolve-Path "$PSScriptRoot\..\..\..\unity").Path
if (-not (Test-Path $unity)) { Write-Host "Unity $version not found"; exit 2 }
$free = (Get-PSDrive C).Free / 1GB
$ram = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
Write-Host ('C: free {0:N2} GB, RAM free {1:N2} GB' -f $free, $ram)
if ($free -lt 4) { Write-Host 'STOP: less than 4 GB free on C:'; exit 3 }
New-Item -ItemType Directory -Force $LogDir | Out-Null
$logFile = Join-Path $LogDir "$Log.log"
$a = @('-batchmode', '-projectPath', "`"$project`"", '-logFile', "`"$logFile`"")
if ($Tests) {
    $result = Join-Path $LogDir "$Log.xml"
    if (Test-Path $result) { Move-Item $result "$result.$(Get-Date -Format yyyyMMdd-HHmmss)" }
    $a += @('-nographics', '-runTests', '-testPlatform', $Tests, '-testResults', "`"$result`"")
    if ($Filter) { $a += @('-testFilter', "`"$Filter`"") }
} else { $a += @('-nographics', '-quit', '-executeMethod', $Method) }
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process $unity -ArgumentList $a -PassThru
$null = $p.Handle
$p.WaitForExit()
Write-Host "unity exit=$($p.ExitCode) sec=$([int]$sw.Elapsed.TotalSeconds)"
if ($Tests -and (Test-Path $result)) {
    [xml]$x = Get-Content $result
    $r = $x.'test-run'
    Write-Host "$Tests total=$($r.total) passed=$($r.passed) failed=$($r.failed) skipped=$($r.skipped)"
    $x.SelectNodes("//test-case[@result!='Passed']") | ForEach-Object { Write-Host "$($_.result) $($_.name): $($_.failure.message.InnerText)" }
}
exit $p.ExitCode
