# PEN-01 B — деревянный забор, вид B

| Поле | Значение |
|---|---|
| Название на сайте | Low-Poly Fence Asset Pack |
| Страница | https://sketchfab.com/3d-models/low-poly-fence-asset-pack-d242ecdbb1bc418d95058aeb79b69112 |
| Автор | Andrew Walsh, https://sketchfab.com/AndrewWalsh |
| Лицензия | CC BY 4.0, http://creativecommons.org/licenses/by/4.0/ (автор и ссылка обязательны); текст автора — `license.txt` |
| Архив | `low-poly_fence_asset_pack.zip`, скачал владелец, взят с его разрешения 2026-12-26 |
| SHA-256 архива | `8be74321ef63cfc136d8b36bd153f2c4f2f921ad98fc382c3182d6583d0c0f6b` |

Содержимое: целая и сломанные деревянные секции, металлический забор, фонарь, цепь; одна текстура. В игру взята только целая деревянная секция (`Fence`) и текстура `Trim_Sheet_diffuse.png` без изменений.

Преобразование: `convert.py` в Blender 5.3 → `PEN-01-B.blend` и `unity/Assets/Strigal/Art/PEN-01-B/PEN-01-B.fbx`; секции расставляет `FarmBuilder.Sections`.

Изменения относительно исходника:

- общий масштаб 0,2436: столб 1,2 м над землёй;
- секция разобрана на столб и две жерди, чтобы собирать стороны загона любой длины;
- жерди растянуты или сжаты вдоль под шаг столбов.
