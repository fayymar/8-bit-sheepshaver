# Smoke-скрипты M0
Производственный редактор: 6000.3.30f1 (`run_unity.ps1` по умолчанию, проект `_sandbox_v4\lts\smoke`, создаётся ключом `-create`). `BuildTools.cs` копировать в проект только после `SmokeTools.AddUrp`, иначе CS0234. Скриншот Windows-сборки: запуск с `-smokeShot <путь.png>`. Web-сборка попадает в `lts\builds\web`.
Воспроизводят проверку Unity URP + Blender FBX + сборки Windows/Web. Пути заданы на песочницу `D:\games\sheep_shaver\_sandbox_v4` (проект `smoke/`); при переносе поправьте `run_unity.ps1`, `serve.js`, `cdp_smoke.js`.
Порядок: `export_test.py` (Blender) → `SmokeTools.AddUrp` → `BuildTools.Setup` → `BuildTools.BuildWindows` → `BuildTools.BuildWeb` → `serve.js` + `cdp_smoke.js`.
