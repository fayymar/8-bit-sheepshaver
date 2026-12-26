# MODELS-M11: модели и мостовая для вида фермы

Скачаны 2026-12-26 по разрешению владельца со страниц ниже, без входа и регистрации. На каждой странице указана лицензия CC0 1.0 (Public Domain). Пометки QAL ни у одной нет.

| Файл | Название и автор | Страница | SHA-256 исходника | Что изменено |
|---|---|---|---|---|
| `source/INTAKE-01.glb` | «Open Barn», Quaternius | https://poly.pizza/m/ZIdWHxYsUv | `3a49b4ce98b433c5b75cf94bbc7e4545e3cfafbd7767c976e4354450516ce2c7` | цвета автора, общая палитра, сжат по глубине |
| `source/SHOP-01.glb` | «General Store», Grab3D | https://grab3d.com/models/buildings/general-store/ | `3f38c502cf382975d41ae3ef5a1631649edda68a6e6dcc7af569bb2000e3e368` | 37 266 → 8 955 треугольников, текстуры 2048 → 512, масштаб 0,5 |
| `source/WOOL-01.glb` | «Bag», Quaternius | https://poly.pizza/m/VRfAODZ0Xk | `4f00b8e510b1f2f811b7f9fdbaef4a4acdb282c4cdf3363f8cc91462210aa959` | масштаб, общая палитра |
| `source/DOG-01.glb` | «Shiba Inu», Quaternius | https://poly.pizza/m/y4wdQpg767 | `9cbd4f1e12f85024126eab6a2c5706c099196df1a10db74e6c8b67bac3fff54a` | масштаб 0,25, общая палитра; из 12 движений взяты Idle, Idle_2, Walk, Gallop и Eating; лежащая поза для эпилога собрана по костям в convert.py |
| `source/TREE-birch.glb` | «Birch Tree» (лёгкий вариант), Grab3D | https://grab3d.com/models/nature/birch-tree/ | `c9f935776e151de76c01fdb0a24d07478e0b67842771b62d6e6abbec56de295b` | 11 456 → 2 997 треугольников, текстура 512 |
| `source/TREE-oak.glb` | «Oak Tree» (лёгкий вариант), Grab3D | https://grab3d.com/models/nature/oak-tree/ | `5bce65829cf50194c9634da1c6a4f9abade8fa121630b8a042f2a850496e3d5a` | 10 489 → 1 600 треугольников, текстура 512 |
| `source/PEN-C-fence.glb` | «Wooden Fence», Grab3D | https://grab3d.com/models/props/wooden-fence/ | `8147799bbfd0727b028d84d8d3ce3c8e20726d1149446e56e1c93bfd1d45c128` | 2 144 → 410 треугольников, текстура 512 |
| `source/PEN-C-gate.glb` | «Farm Gate», Grab3D | https://grab3d.com/models/props/farm-gate/ | `44bc472664ab9a6f2a8a6bebb8bed76feb92099d12eaf8b405403943685806c7` | 4 292 → 1 144 треугольника, текстуры 512 |
| `source/GATE-01.glb` | «Harvest Hearth Cross Braced Field Gate», 3DAssets.dev | https://3dassets.dev/assets/harvest-hearth-cross-braced-field-gate | `ca0bac343d1d82f1c21d1772c0ede4ffdfa44a7c3b605af390d075879543126b` | столбы отделены от створки, створка подогнана под проём |
| `source/SIGN-arrow.glb` | «Arrow Sign», Quaternius | https://poly.pizza/m/dwmvPHHCdq | `82e18a5f075c91d74b5e0ab1ffbf10ced35ff77819f1e9905b69433cd387b7af` | масштаб, надпись из игры |
| `source/SIGN-post.glb` | «Signpost», Kenney | https://poly.pizza/m/3U2lj1gpeH | `22dfa49158f1912622190d4e3c46d40f320e77fe742994e5b1f2839c75163697` | масштаб |
| `source/SIGN-plate.glb` | «Sign», Quaternius | https://poly.pizza/m/4MSsNFk5fc | `3952d6fa5123df4f638a4b83cd5a343b7fd1671e9dd7edfa6ba331b1317314c1` | масштаб |
| `source/grassy_cobblestone_diff_1k.jpg` | «Grassy Cobblestone», Dario Barresi, Poly Haven | https://polyhaven.com/a/grassy_cobblestone | `9e7ba40919fd1bb4b98397b9522de0e6e537be8ea4121344772238d63fe50fcc` | взята только карта цвета 1k, осветлена под палитру двора, 512 точек |

Пересборка (Blender 5.3):

```
blender -b --factory-startup --python art-src/MODELS-M11/convert.py -- art-src/MODELS-M11/source unity/Assets/Strigal/Art/M11 <папка для снимков>
```

После неё сцену собирает меню Strigal → Build Farm Scene.

Настоящие движения собаки в исходнике: Attack, Death, Eating, Gallop, Gallop_Jump, Idle, Idle_2, Idle_2_HeadLow, Idle_HitReact_Left, Idle_HitReact_Right, Jump_ToIdle, Walk. Сидения, лая и виляния хвостом среди них нет: хвостом виляет код.

Не получены: руки HANDS-01 и акварельная земля с itch.io — сайт отдаёт файл только через окно браузера.
