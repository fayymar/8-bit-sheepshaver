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

## Овца и забор (добавлены 2026-12-26)

| Поле | SHEEP-01 | PEN-01 B |
|---|---|---|
| category | модель, овца всего стада | модель, забор загонов на 10, 20 и 40 овец |
| sourceURL | https://sketchfab.com/3d-models/sheep-5b11b1aedc9a478eb5e2f3adcf0f4e2e | https://sketchfab.com/3d-models/low-poly-fence-asset-pack-d242ecdbb1bc418d95058aeb79b69112 |
| license | CC BY 4.0, http://creativecommons.org/licenses/by/4.0/ | CC BY 4.0, http://creativecommons.org/licenses/by/4.0/ |
| author | DibArts, https://sketchfab.com/youssefe22 | Andrew Walsh, https://sketchfab.com/AndrewWalsh |
| assetVersion | архив, скачанный владельцем | архив, скачанный владельцем |
| downloadHash | SHA-256 `6fcf4484707cf5458b7b31492387d9d1de56348fa2d71099c8ffa92cca839070` | SHA-256 `8be74321ef63cfc136d8b36bd153f2c4f2f921ad98fc382c3182d6583d0c0f6b` |
| changes | масштаб, ноги отдельно, цвета проекта, добавлено остриженное тело, шерсть разбита на участки, упрощённая копия для дальних | взята только целая деревянная секция; масштаб, разобрана на столб и жерди, жерди подогнаны по длине |
| requiredCredits | да, в сборке `StreamingAssets/CREDITS.txt` | да, в сборке `StreamingAssets/CREDITS.txt` |
| path | `art-src/SHEEP-01/`, `unity/Assets/Strigal/Art/SHEEP-01/SHEEP-01.fbx` (SHA-256 `6b63ee4650524c369a165bf492d95fe78493a348fa88b1a73939b8983c46aa08`) | `art-src/PEN-01-B/`, `unity/Assets/Strigal/Art/PEN-01-B/` (FBX SHA-256 `f72f346d2056998a9fb2006b4bea13e03296fb93e9f4c9b422c4644cd4811aed`) |
| importSettings | bakeAxisConversion, чтение сетки включено, без анимации, камер и света; материалы назначает `FarmBuilder` | так же |
| дата проверки | 2026-12-26 | 2026-12-26 |
