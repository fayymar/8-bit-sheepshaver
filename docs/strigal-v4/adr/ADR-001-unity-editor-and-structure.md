# ADR-001: версия Unity и структура проекта
Статус: **approved** (владелец, 2026-12-23). Версия, URP, размещение в `unity/` и ветка. Этап: M0 (STR4-M00-03/04).

## Решение
Разработка СТРИГАЛЬ V4 ведётся на **Unity 6000.3.30f1 LTS + URP** (URP 17.3.0, поставляется с редактором).

## Причины
- долгосрочная поддержка (по странице поддержки Unity, найденной поиском: 6.3 LTS до декабря 2027);
- стабильность;
- производственная версия фиксируется в начале проекта.

## Отклонённые альтернативы
- **Unity 6000.6.12f1** (Update-релиз, Windows и WebGL уже установлены). Отклонена: нет долгой поддержки, потребовалась бы миграция. Использовалась только как среда первоначального M0-smoke и производственной версией не является.
- Ждать 6.7 LTS: блокирует работу.

## Факты
- Проект, созданный в 6000.6.12f1, в 6000.3.30f1 как есть не открывается (не найдены `com.unity.modules.physicscore2d`, `tetgen`, `timelinefoundation`). Производственный проект создаётся сразу в 6000.3.30f1.
- Чистый проект в 6000.3.30f1: URP, импорт FBX, сборка и запуск Windows проверены.
- Web Build Support установлен владельцем; 2026-12-24 Web-сборка и запуск в 6000.3.30f1 проверены.

## Структура (из MASTER_PLAN, без изменений)
```
unity/            Unity-проект (Assets/Strigal/{Core,Economy,Gameplay,World,UI,Story,Art,Audio,Data,Localization}, Assets/Tests/{EditMode,PlayMode})
art-src/          .blend и инструменты адаптации
docs/strigal-v4/  пакет документов, ADR, отчёты, реестр источников
scripts/v4/       smoke, сборка, симуляция, валидация
D:\games\sheep_shaver\builds   локальные сборки, вне репозитория
```
Legacy (`index.html`, `index3d.html`, `src/`, `tests/`, `tools/`) не меняется и не переносится. В `unity/` свой `.gitignore` (Library, Temp, Logs, Obj, Builds, UserSettings); `.meta`, Assets, Packages, ProjectSettings в Git. Корневой `.gitignore` и корневой `CLAUDE.md` не трогаем: правила V4 из пакета подключаются как `unity/CLAUDE.md` (scoped).

## Ветка
`feat/strigal-v4-unity` (коллизий не было). Push этой ветки разрешён владельцем 2026-12-23; PR, merge в `main` и смена default branch без разрешения не делаются.
