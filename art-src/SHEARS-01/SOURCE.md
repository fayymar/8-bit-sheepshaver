# SHEARS-01 — ручные пружинные ножницы

| Поле | Значение |
|---|---|
| Источник | https://github.com/bdeeps/scissorsclear, функция `makeSpringShears()` |
| Коммит | `b30b9119fb8960d92c7f3f5cf3a2a4ed6a369a50` |
| Автор и лицензия | MIT, Copyright (c) 2026 Deepankar Biswas; текст в `LICENSE` |
| Скачано | 2026-12-25, выбор и разрешение владельца в проекте; только `js/scissors.js` и `LICENSE` |
| SHA-256 `scissors.js` | `be2b6353f3c5875e50d690af904fe2a8adf2edbaac6210d3a7900f52b814d4d6` |
| SHA-256 `LICENSE` | `25ef108aeda07f4bfd5c2baacdbfcf21f9a818698f78fc6f2e1f11d337f0e793` |

`scissors.js` хранится только как источник: он не выполнялся и в игру не входит. Медиа и тексты репозитория (CC BY) не брались.

`build_shears.py` повторяет те же точки и размеры в Blender 5.3 → `SHEARS-01.blend` и `unity/Assets/Strigal/Art/SHEARS-01/SHEARS-01.fbx`. Масштаб настоящий, длина 234,5 мм. Половины `half_left` и `half_right` вращаются на концах дуги `bow`, раствор до 6,5° на половину, как в исходнике. Отличия: дуга разбита на 24 сегмента вместо 40, цвет задаёт материал Unity `Tool_steel` (`#9AA0AB`).
