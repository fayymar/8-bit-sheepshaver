# Сборка и проверка одной платформы: build.ps1 -Target win|web. Каждый запуск создаёт новую папку, ничего не удаляет.
param(
    [Parameter(Mandatory)][ValidateSet('win', 'web')][string]$Target,
    [string]$BuildRoot = 'D:\games\sheep_shaver\builds\m3'
)
$ErrorActionPreference = 'Stop'
$version = '6000.3.30f1'
$repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$dir = Join-Path $BuildRoot (Get-Date -Format 'yyyyMMdd-HHmmss')
if (Test-Path $dir) { throw "already exists: $dir" }
New-Item -ItemType Directory -Force "$dir\evidence", "$dir\logs" | Out-Null
$env:STRIGAL_BUILD_DIR = $dir
$sw = [Diagnostics.Stopwatch]::StartNew()
$method = if ($Target -eq 'win') { 'BuildWindows' } else { 'BuildWeb' }
& "$PSScriptRoot\unity.ps1" -Method "Strigal.EditorTools.BuildCommands.$method" -Log "build_$Target" -LogDir "$dir\logs"
$code = $LASTEXITCODE
$seconds = [int]$sw.Elapsed.TotalSeconds
# в отчёт идут только строки из белого списка: полный лог содержит имя ПК, IP и данные лицензии
$pattern = '^(BUILD_RESULT|SMOKE_|FARM_OK)|error CS\d|Exception:|^Error building'
Select-String -Path "$dir\logs\build_$Target.log" -Pattern $pattern | ForEach-Object { $_.Line } | Select-Object -Unique | Set-Content "$dir\evidence\build_$Target.txt" -Encoding utf8
Get-Content "$dir\evidence\build_$Target.txt"

$files = @(Get-ChildItem "$dir\$Target" -Recurse -File -ErrorAction SilentlyContinue)
$changes = @(git -C $repo status --porcelain --untracked-files=all)
@("target=$Target", "unity=$version", "urp=17.3.0", "balance=$(( Get-Content "$repo\unity\Assets\Strigal\Data\Resources\balance.json" -Raw | ConvertFrom-Json).balanceVersion)", "schema=$([regex]::Match((Get-Content "$repo\unity\Assets\Strigal\Core\SaveData.cs" -Raw), "CurrentSchema = (\d+)").Groups[1].Value)", "commit=$(git -C $repo rev-parse HEAD)", "uncommitted_files=$($changes.Count)",
    "build_exit=$code", "build_seconds=$seconds", "files=$($files.Count)", "bytes=$(($files | Measure-Object Length -Sum).Sum)", '') +
    ($files | ForEach-Object { "$((Get-FileHash $_.FullName -Algorithm SHA256).Hash)  $($_.Length)  $($_.FullName.Substring($dir.Length + 1))" }) |
    Set-Content "$dir\manifest.txt" -Encoding utf8
if ($code -ne 0) { Write-Host "BUILD FAIL: $dir"; exit 1 }

if ($Target -eq 'win') {
    $p = Start-Process "$dir\win\Strigal.exe" -PassThru -ArgumentList @('-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720',
        '-strigalSmoke', "`"$dir\evidence`"", '-logFile', "`"$dir\logs\run_win.log`"")
    $null = $p.Handle
    if (-not $p.WaitForExit(900000)) { $p.Kill(); Write-Host 'RUN FAIL: timeout'; exit 1 }
    Select-String -Path "$dir\logs\run_win.log" -Pattern $pattern | ForEach-Object { $_.Line } | Set-Content "$dir\evidence\run_win.txt" -Encoding utf8
    $text = Get-Content "$dir\evidence\run_win.txt" -Raw
    $text
    $ok = $p.ExitCode -eq 0 -and $text -match "SMOKE_START unity=$([regex]::Escape($version)) platform=WindowsPlayer pipeline=UniversalRenderPipelineAsset " -and
        $text -match 'SMOKE_OK' -and $text -match 'SMOKE_CYCLE PASS' -and $text -match 'SMOKE_FONT .* missing=0' -and $text -notmatch 'Exception:'
    foreach ($v in @{ pen = 'pen_main'; table = 'table_manual_1'; intake = 'intake_ak45'; shop = 'shop_main' }.GetEnumerator()) {
        if ($text -notmatch "SMOKE_VIEW $($v.Key) .*target=$($v.Value)") { $ok = $false; Write-Host "FAIL view $($v.Key)" }
    }
    foreach ($s in 'start', 'entry', 'pen', 'table', 'intake', 'shop') { if (-not (Test-Path "$dir\evidence\$s.png")) { $ok = $false; Write-Host "FAIL no $s.png" } }
    # второй запуск: тестовый режим с шестью инструментами, снимки каждого во время среза и время одной овцы
    $p = Start-Process "$dir\win\Strigal.exe" -PassThru -ArgumentList @('-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720', '-strigalTools',
        '-strigalSmoke', "`"$dir\evidence`"", '-logFile', "`"$dir\logs\run_win_tools.log`"")
    $null = $p.Handle
    if (-not $p.WaitForExit(900000)) { $p.Kill(); Write-Host 'TOOLS FAIL: timeout'; exit 1 }
    Select-String -Path "$dir\logs\run_win_tools.log" -Pattern $pattern | ForEach-Object { $_.Line } | Set-Content "$dir\evidence\run_win_tools.txt" -Encoding utf8
    $text = Get-Content "$dir\evidence\run_win_tools.txt" -Raw
    $text
    if ($p.ExitCode -ne 0 -or $text -notmatch 'SMOKE_TOOLS PASS' -or $text -match 'Exception:') { $ok = $false; Write-Host 'FAIL tools' }
    if (-not $ok) { Write-Host "RUN FAIL: $dir"; exit 1 }
}
Write-Host "PASS: $dir"
exit 0
