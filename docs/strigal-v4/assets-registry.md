# Реестр сторонних ассетов

Поля заданы в ADR-003. Сюда попадают только реально добавленные файлы.

| Поле | TABLE-01 | FONT-01 |
|---|---| --- |
| category | модель, оборудование | шрифт |
| id | TABLE-01 | FONT-01, Liberation Sans |
| sourceURL | https://3dassets.dev/assets/farm-livestock-and-barnyard-shearing-stand-5a988848 | пакет Unity `com.unity.ugui` 2.0.0, `TMP Essential Resources.unitypackage` (из установленного редактора 6000.3.30f1) |
| license | CC0 1.0 Universal | SIL Open Font License 1.1 |
| author | 3DAssets.dev (создано с помощью ИИ, указано на странице) | Google Corporation, Red Hat, Inc. |
| assetVersion | v1 (из адреса файла) | из com.unity.ugui 2.0.0 |
| downloadHash | SHA-256 `e6487f70f2c1690e6615e055442be8fd96a2556b60454393b572e551f96166fd` | SHA-256 `e5b0af421ea2bfbc1ac8d251d647268087ae82786234c57f757d1f0b90fa8b49` |
| changes | GLB → FBX через Blender 5.3.1, без изменения формы и масштаба; материалы URP назначены в Unity | нет |
| requiredCredits | не требуется | текст лицензии и авторские права, в сборке `StreamingAssets/CREDITS.txt` |
| path | `art-src/TABLE-01/`, `unity/Assets/Strigal/Art/TABLE-01/TABLE-01.fbx` (SHA-256 `9ab3cff8d3af95b98b59699e7dec72f30df4afb3a234cd0aae17bbd208a4c678`) | `unity/Assets/Strigal/UI/Fonts/` |
| importSettings | bakeAxisConversion, без анимации, камер и света; материалы переназначены | по умолчанию, данные шрифта включены |
| дата проверки | 2026-12-25 | 2026-12-25 |

Все остальные объекты сцены M1 собраны из примитивов Unity и мешей, созданных кодом проекта.

| Поле | SHEARS-01 |
|---|---|
| category | модель, инструмент 1 |
| sourceURL | https://github.com/bdeeps/scissorsclear, `js/scissors.js`, функция `makeSpringShears()` |
| license | MIT, Copyright (c) 2026 Deepankar Biswas |
| assetVersion | коммит `b30b9119fb8960d92c7f3f5cf3a2a4ed6a369a50` |
| downloadHash | SHA-256 `be2b6353f3c5875e50d690af904fe2a8adf2edbaac6210d3a7900f52b814d4d6` (`scissors.js`) |
| changes | геометрия переписана для Blender → FBX без изменения формы и размера; сам код в игру не входит |
| requiredCredits | текст MIT и авторские права, в сборке `StreamingAssets/CREDITS.txt` |
| path | `art-src/SHEARS-01/`, `unity/Assets/Strigal/Art/SHEARS-01/SHEARS-01.fbx` |
| importSettings | bakeAxisConversion, без анимации, камер и света; материал переназначен |
| дата проверки | 2026-12-25 |

## Собственные модели

| Поле | TOOLS (M3) |
|---|---|
| category | модели: кисть, инструменты 2–6, мотор |
| author / license | собственная работа проекта, сторонних прав нет |
| источник | `art-src/TOOLS/build_tools.py` → `TOOLS.blend` и FBX, Blender 5.3 |
| path | `unity/Assets/Strigal/Art/TOOLS/` |
| состояние вида | 3, 4 и 5 утверждены владельцем; 2 и 6 — **временные заглушки**, вид владельцем не выбран; 1 — чужая модель SHEARS-01 |
| importSettings | bakeAxisConversion, без анимации, камер и света; материалы переназначены |
| подробности | `art-src/TOOLS/SOURCE.md` |

Звуки ножниц и моторов синтезирует код, файлов звука нет.
