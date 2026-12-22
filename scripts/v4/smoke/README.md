# Smoke-скрипты M0
Воспроизводят проверку Unity URP + Blender FBX + сборки Windows/Web. Пути заданы на песочницу `D:\games\sheep_shaver\_sandbox_v4` (проект `smoke/`); при переносе поправьте `run_unity.ps1`, `serve.js`, `cdp_smoke.js`.
Порядок: `export_test.py` (Blender) → `SmokeTools.AddUrp` → `BuildTools.Setup` → `BuildTools.BuildWindows` → `BuildTools.BuildWeb` → `serve.js` + `cdp_smoke.js`.
