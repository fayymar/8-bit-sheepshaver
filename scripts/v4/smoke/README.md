# Smoke M0: Unity URP, FBX из Blender, сборки Windows и Web

Должны быть уже установлены: Unity 6000.3.30f1 (для Web ещё модуль Web Build Support), Blender 5.3, Node 22+, Edge, Git. Скрипт ничего не устанавливает.

Из корня репозитория:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\v4\smoke\run_smoke.ps1
```

Каждый запуск создаёт чистый проект в `D:\games\sheep_shaver\_sandbox_v4\runs\<дата-время>` и сборки в `D:\games\sheep_shaver\builds\smoke\<дата-время>`, ничего не удаляя. Другие пути задаются параметрами `-SandboxRoot`, `-BuildRoot`, `-Blender`; путь к Edge задаётся переменной `EDGE_PATH`.

Exit code: `0` всё прошло, `1` есть FAIL, `3` Windows прошёл, Web заблокирован из-за отсутствия модуля.

Результаты лежат в `<run>\evidence`: `summary.txt`, `build-manifest.txt`, отобранные строки логов и скриншоты. Полные логи из `<run>\logs` в Git не кладутся: в них имя компьютера, IP и сведения о лицензии.

Проверка самого Web-чекера (Unity не нужен): `node scripts\v4\smoke\selftest_cdp.js <рабочая папка>`.

Первоначальный smoke M0 на 6000.6.12f1 выполнялся прежними версиями скриптов (коммит `2d73f83`).
