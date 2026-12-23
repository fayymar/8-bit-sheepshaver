# Полный smoke на чистой песочнице. Каждый запуск создаёт новые папки, ничего не удаляет.
# exit 0: всё PASS; 1: есть FAIL; 3: Windows PASS, Web BLOCKED (нет модуля).
param(
    [string]$Version = '6000.3.30f1',
    [string]$SandboxRoot = 'D:\games\sheep_shaver\_sandbox_v4\runs',
    [string]$BuildRoot = 'D:\games\sheep_shaver\builds',
    [string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
)
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$run = Join-Path $SandboxRoot $stamp
$build = Join-Path $BuildRoot "smoke\$stamp"
if ((Test-Path $run) -or (Test-Path $build)) { throw "already exists: $stamp" }
$proj = "$run\project"; $logs = "$run\logs"; $out = "$run\evidence"; $art = "$run\blender"
New-Item -ItemType Directory -Force $logs, $out, $art, $build | Out-Null
$env:STRIGAL_BUILD_DIR = $build
$results = [ordered]@{}

function Save-Evidence {
    $lines = @("unity=$Version", "run=$stamp", "commit=$(git -C $src rev-parse HEAD)", "uncommitted_changes=$([bool](git -C $src status --porcelain -- $src))")
    $lines += $results.GetEnumerator() | ForEach-Object { "$($_.Key): $($_.Value)" }
    $lines | Set-Content "$out\summary.txt" -Encoding utf8
    # в репозиторий идут только строки из белого списка: полные логи содержат имя ПК, IP и данные лицензии
    foreach ($f in Get-ChildItem $logs -Filter *.log) {
        Select-String -Path $f.FullName -Pattern '^(SMOKE_|FBX_IMPORT|SETUP_OK|BUILD_RESULT|URP_|Exception: FBX|Scripts have compiler|Initialize engine version)|error CS\d' |
            ForEach-Object { $_.Line } | Select-Object -Unique | Set-Content "$out\$($f.BaseName).txt" -Encoding utf8
    }
}
function Step($name, [scriptblock]$body) {
    $code = & $body
    $results[$name] = if ($code -eq 0) { 'PASS' } else { "FAIL (exit $code)" }
    Write-Host "$name : $($results[$name])"
    if ($code -ne 0) { Save-Evidence; Write-Host "run: $run"; exit 1 }
}
function Unity($log, $method, [switch]$create) {
    & "$src\run_unity.ps1" -Project $proj -Log "$logs\$log.log" -Version $Version -Method $method -Create:$create
    return $LASTEXITCODE
}
function Player($name, [string[]]$extra) {
    $p = Start-Process "$build\win\StrigalSmoke.exe" -ArgumentList ($extra + @('-logFile', "`"$logs\$name.log`"")) -PassThru
    $null = $p.Handle
    if (-not $p.WaitForExit(120000)) { $p.Kill(); Write-Host "$name timeout"; return 124 }
    if ($p.ExitCode -ne 0) { return $p.ExitCode }
    $text = Get-Content "$logs\$name.log" -Raw
    $start = "SMOKE_START unity=$([regex]::Escape($Version)) platform=WindowsPlayer pipeline=UniversalRenderPipelineAsset "
    if ($text -notmatch $start -or $text -notmatch 'SMOKE_OK' -or $text -match 'SMOKE_FAIL|Exception:') { return 1 }
    return 0
}

Step 'blender_export' {
    & $Blender -b --factory-startup --python-exit-code 1 --python "$src\export_test.py" -- $art | Out-Host
    if ($LASTEXITCODE -ne 0) { return $LASTEXITCODE }
    if (Test-Path "$art\SheepTest.fbx") { return 0 } else { return 1 }
}
Step 'create_project' { Unity 'create' '' -create }
New-Item -ItemType Directory -Force "$proj\Assets\Editor", "$proj\Assets\Scripts", "$proj\Assets\Models" | Out-Null
Copy-Item "$src\SmokeTools.cs" "$proj\Assets\Editor\"
Step 'add_urp' { Unity 'urp' 'SmokeTools.AddUrp' }
# BuildTools ссылается на URP, поэтому копируется только после установки пакета
Copy-Item "$src\BuildTools.cs" "$proj\Assets\Editor\"
Copy-Item "$src\SmokeRuntime.cs" "$proj\Assets\Scripts\"

# негативные проверки: без FBX и с испорченным FBX Setup обязан упасть по FBX_IMPORT_FAIL
function ExpectFbxFail($log) {
    if ((Unity $log 'BuildTools.Setup') -eq 0) { return 1 }
    if (Select-String -Path "$logs\$log.log" -Pattern 'FBX_IMPORT_FAIL' -Quiet) { return 0 } else { return 1 }
}
Step 'negative_fbx_missing' { ExpectFbxFail 'neg_missing' }
Set-Content "$proj\Assets\Models\SheepTest.fbx" 'not an fbx' -Encoding ascii
Step 'negative_fbx_broken' { ExpectFbxFail 'neg_broken' }
Copy-Item "$art\SheepTest.fbx" "$proj\Assets\Models\SheepTest.fbx" -Force

Step 'setup_scene' { Unity 'setup' 'BuildTools.Setup' }
Step 'build_windows' { Unity 'build_win' 'BuildTools.BuildWindows' }
Step 'run_windows_headless' { Player 'run_win_headless' @('-batchmode', '-nographics') }
Step 'run_windows_gpu' { Player 'run_win_gpu' @('-screen-fullscreen', '0', '-screen-width', '800', '-screen-height', '600', '-smokeShot', "`"$out\windows.png`"") }
Step 'screenshot_windows' { if (Test-Path "$out\windows.png") { 0 } else { 1 } }

$webModule = "C:\Program Files\Unity\Hub\Editor\$Version\Editor\Data\PlaybackEngines\WebGLSupport"
$blocked = -not (Test-Path $webModule)
if ($blocked) {
    $results['build_web'] = 'BLOCKED (no Web Build Support)'; $results['run_web'] = 'BLOCKED'
} else {
    Step 'build_web' { Unity 'build_web' 'BuildTools.BuildWeb' }
    Step 'run_web' { node "$src\cdp_smoke.js" "$build\web" $Version $out | Out-Host; $LASTEXITCODE }
}
Get-ChildItem $build -Recurse -File | ForEach-Object { "$((Get-FileHash $_.FullName -Algorithm SHA256).Hash)  $($_.FullName.Substring($build.Length + 1))" } |
    Set-Content "$out\build-manifest.txt" -Encoding utf8
Save-Evidence
Copy-Item "$out\summary.txt", "$out\build-manifest.txt" $build
Write-Host "run: $run"; Write-Host "build: $build"
if ($blocked) { Write-Host 'Web BLOCKED'; exit 3 }
Write-Host 'ALL PASS'; exit 0
