# Диагностика проекта «СТРИГАЛЬ»

Корень: `D:\games\sheep_shaver\8-bit-sheepshaver`. Ничего не установлено, не изменено, не закоммичено; все команды только читали данные.

## 1. Git

| Параметр | Значение |
|---|---|
| Ветка | `main`, в синхроне с `origin/main` |
| Рабочее дерево | чистое, stash пуст |
| origin | `https://github.com/fayymar/8-bit-sheepshaver.git` (публичный) |
| Ветки на origin | `main`, `claude/happy-fermat-ij3kmc` (не слита) |
| Коммитов | 97, последний `d53e7af` от 2026-12-12 |
| Git / gh | git 2.56.1, gh 2.106.1, вход как `fayymar` |
| Открытые Issues | нет |

## 2. Текущая реализация

- Стек: чистый JS + Three.js 0.149, без зависимостей. `index3d.html` (1,1 МБ) генерируется `python3 src/build3d.py`, вручную не правится.
- `src/`: `game3d.js` (201 КБ, 2381 строка), `config3d.js`, `econ3d.js`, `story3d.js`, `comic3d.js`, `lowpoly3d.js`, `post3d.js`, `music_engine.js`, `remote3d.js`, `vendor/`.
- `index.html` — старая 2D-версия (v2), не развивается.
- Тесты: 33 файла `tests/t_*.js` + `econ.test.js` (Node), фикстура `save-v3-rev1.json`.
- `tools/`: `balance-*.js`, `shear-calib.js`, `supabase-sql.js`, `textures-prep.py`.
- Прочее: `supabase/`, `assets/textures/` (PNG из Figma), `.claude/skills/`, `docs/agents/`.
- Нет `GLOSSARY.md` и `docs/adr/`, хотя `CLAUDE.md` на них ссылается (`docs/agents/domain.md` разрешает молча пропускать).

## 3. GDD V3

- Рабочий GDD v3: `GAME_DESIGN.md` (96 КБ, версия документа 3.0, 9 декабря 2026). При расхождении с кодом прав код.
- Источники чисел: `src/econ3d.js`, `config3d.js`, `game3d.js`, `story3d.js`.
- Дополнения: `docs/design-v3.md`, `balance-v3-report.md`, `golden-sheep-v3.md`, бэклоги плейтестов, `decisions-2026-12-01.md`.
- **Нет файла `STRIGAL_CLAUDE_CODE_v3.md`**, названного источником требований в `design-v3.md`.
- Часть старых разделов `GAME_DESIGN.md` помечена устаревшей.

## 4. Версии и пути

| Программа | Версия / путь |
|---|---|
| Claude Code | 2.1.317, `C:\Users\pirne\AppData\Local\Microsoft\WinGet\Packages\Anthropic.ClaudeCode_...\claude.exe` |
| Unity Hub | 4.0.3 (Microsoft Store), `C:\Program Files\WindowsApps\UnityTechnologies.UnityHub_...\app\Unity Hub.exe` |
| Unity Editor | 6000.3.30f1 и 6000.6.12f1 в `C:\Program Files\Unity\Hub\Editor\<версия>\Editor\Unity.exe` |
| Blender | 5.3.1, `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`, нет в PATH |
| Node | v26.13.0 |
| .NET SDK | 11.0.101 |
| Python | не установлен (заглушка Microsoft Store) |

## 5. Модули сборки Unity

| Редактор | Windows Standalone | WebGL |
|---|---|---|
| 6000.3.30f1 | есть | нет |
| 6000.6.12f1 | есть | есть |

- В `editors-v2.json` Hub'а редакторы не зарегистрированы (список пуст), хотя папки есть.
- Backend Windows-модуля (Mono/IL2CPP) не проверялся.
- Для Web+Windows годится только 6000.6.12f1 (не LTS; срок поддержки не проверялся).
- Файла лицензии `Unity_lic.ulf` не найдено ни в `ProgramData`, ни в `AppData`: вероятно, нужна активация через Hub.

## 6. Управление из командной строки

- **Blender — работает.** `blender.exe -b --factory-startup --python-expr ...` отработал без окна: Python 3.13.13, экспорт glTF и FBX доступен.
- **Unity — должно работать, не проверено.** `-batchmode -nographics -quit -projectPath ... -executeMethod Build.Run -logFile`; нужна проверка на пустом проекте после активации лицензии.
- Проект, открытый в редакторе, нельзя одновременно собирать из CLI — нужны отдельные копии (worktree).
- В репозитории нет `.mcp.json`; для управления открытым редактором Unity нужен MCP-сервер (установка, не выполнялась).

## 7. Компьютер

| Узел | Данные |
|---|---|
| CPU | AMD Ryzen 7 2700, 8 ядер / 16 потоков |
| GPU | NVIDIA GTX 1660 SUPER, драйвер 32.0.16.1714 (WMI показывает 4 ГБ из-за лимита поля; реальные 6 ГБ — по знанию модели, не проверено) |
| RAM | 16 ГБ |
| Диск C: | свободно 7,7 ГБ из 116 |
| Диск D: | свободно 738,9 ГБ |
| ОС | Windows 11 Home |

## 8. Ограничения

1. **C: почти полон.** Редакторы Unity занимают ~23 ГБ, кэш Unity растёт на C:. Проект и сборки держать на D:, кэши перенести или освободить C:.
2. **16 ГБ RAM / 6 ГБ VRAM:** реалистично 2 одновременных тяжёлых процесса.
3. **Нет Python:** `build3d.py` и `textures-prep.py` не запускаются.
4. Неясна лицензия Unity.
5. Нет `STRIGAL_CLAUDE_CODE_v3.md`.
6. Hub не знает о редакторах.
7. Кодировка: русский текст в консоли PowerShell отобразился «кракозябрами»; вероятно, только отображение, файлы в UTF-8 — не проверено.
8. Ветка `claude/happy-fermat-ij3kmc` неизвестного статуса.

## 9. Архитектура перехода Three.js → Unity

HTML-прототип остаётся эталоном; Unity-версия строится рядом и сверяется с ним.

```
8-bit-sheepshaver/
├─ index3d.html, src/, tests/, tools/    ← прототип, не трогаем (GitHub Pages)
├─ unity/                                 ← Unity-проект (6000.6.12f1)
│   ├─ Assets/Game/{Core,Economy,Story,UI,Art}
│   ├─ Assets/Tests/  (EditMode/PlayMode)
│   └─ Packages/, ProjectSettings/
├─ art-src/blender/*.blend  → .glb в unity/Assets/Game/Art/
├─ spec/                                   ← данные для обеих версий
│   ├─ econ.json, quests.json, story.json
│   └─ golden/*.json  (сохранения, эталонные траектории)
└─ docs/adr/
```

Принципы:
- Данные отдельно от кода: цены, 79 уровней, задания, письма выносятся из JS в JSON (`spec/`).
- Логика без движка: C#-сборка без `UnityEngine` (asmdef), быстро тестируется и сравнивается с JS.
- Эталонные тесты: для одного входа JS и C# дают одинаковый результат; начать с `econ`, `save`, `quests`.
- Сохранения: общий формат `save-v3-rev1.json`.
- Этапы: (1) пустой проект и CLI-сборка Web/Windows; (2) ядро логики на C# с тестами; (3) сцена фермы, управление, стрижка; (4) интерфейс, магазин, письма; (5) арт из Blender, звук; (6) WebGL-сборка отдельно от прототипа.
- Риск: WebGL в Unity — большой билд и медленная загрузка; Three.js-версию оставить как лёгкую веб-версию.

## 10. Несколько независимых сессий

- Git worktree на каждую сессию: `D:\games\sheep_shaver\wt\<задача>`, ветка `feat/<задача>`.
- Зоны: A — логика и данные (`Core`, `spec/`); B — арт и Blender (`art-src/`); C — интерфейс и сцены; D — HTML-прототип, тесты, баланс. Сцены и префабы Unity плохо сливаются — их правит одна сессия.
- Координация через GitHub Issues (метки из `CLAUDE.md`), слияние через PR в `main`.
- Remote Control позволяет вести сессии с другого устройства.
- Не больше двух одновременных Unity-сессий из-за 16 ГБ RAM.

## Вопросы до старта

1. Разрешено ли перенести кэши Unity на D: и освободить место на C:?
2. Есть ли Unity-аккаунт для активации лицензии?
3. Ставим Python или переводим сборщик на Node?
4. Где лежит `STRIGAL_CLAUDE_CODE_v3.md`?
5. Что делать с веткой `claude/happy-fermat-ij3kmc`?
