#!/usr/bin/env python3
"""Текстуры из Figma → assets/textures (исходники, игровые версии 1:1, manifest.json).

Запуск: python3 tools/textures-prep.py <папка с исходниками из Figma>
В папке лежат PNG с именами по первым 8 символам imageHash (так их отдаёт выгрузка Figma: download_assets → rawImages).
Соответствие hash → текстура задаётся ниже вручную: сверено с рендером страницы Texture (node 18:33).

Игровая версия: уменьшение ТОЛЬКО ближайшим соседом до размера компонента, без смены пропорций.
Если размер не совпал с ожидаемым — скрипт падает.
Текстуры, которых нет в MAP (пёс, люди, инструменты 5–6, лента, небо, герои, комикс), игра рисует по-старому.
"""
import json, os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'textures')
FILE = 'VccFaEJlUXRvWM0BDJggvq'

# имя → (hash8, node id компонента в Figma, ширина, высота, что это)
MAP = {
    'grass':                  ('26adffca', '32:946',  64, 64, 'трава, вся земля'),
    'path':                   ('87191540', '32:958',  16, 16, 'дорожки'),
    'sign_bg':                ('43a9c329', '32:999', 128, 32, 'фон всех табличек и ценника стола'),
    'skin_sheep_wool_normal': ('e545ca8b', '35:1113', 32, 32, 'шерсть обычной овцы'),
    'skin_sheep_wool_bred':   ('cca57ec9', '35:1121', 32, 32, 'шерсть породистой овцы'),
    'skin_sheep_wool_champ':  ('9a98372f', '35:1129', 32, 32, 'шерсть чемпионской овцы'),
    'skin_sheep_wool_golden': ('89ac12b7', '35:1137', 32, 32, 'шерсть золотой овцы'),
    'skin_sheep_shorn':       ('a5e19bf5', '35:1145', 32, 32, 'остриженное тело (кожа)'),
    'skin_sheep_head_front':  ('317fe052', '35:1153', 16, 16, 'морда спереди'),
    'skin_sheep_head_side':   ('73ab6de7', '35:1161', 16, 16, 'голова сбоку и сверху'),
    'skin_sheep_leg':         ('ac706825', '35:1169',  8, 24, 'ноги'),
    'skin_tool_tool0':        ('c0c4d73c', '35:1221', 64, 16, 'ножницы'),
    'skin_tool_tool1':        ('6e83ff36', '35:1229', 64, 16, 'нож цирюльника'),
    'skin_tool_tool2':        ('129305da', '35:1237', 64, 16, 'бритвенный станок'),
    'skin_tool_tool3':        ('0d6eff4b', '35:1245', 64, 16, 'электромашинка'),
}


def main(src):
    os.makedirs(os.path.join(OUT, 'source'), exist_ok=True)
    manifest = {}
    for name, (h, node, w, hgt, note) in MAP.items():
        f = os.path.join(src, h + '.png')
        if not os.path.exists(f):
            sys.exit(f'нет исходника {h}.png для {name}')
        im = Image.open(f)
        sw, sh = im.size
        if abs(sw / sh - w / hgt) > 1e-6:
            sys.exit(f'{name}: пропорции исходника {sw}×{sh} не совпадают с {w}×{hgt}')
        shutil.copyfile(f, os.path.join(OUT, 'source', name + '.png'))
        game = im.convert('RGBA').resize((w, hgt), Image.NEAREST)
        if game.getchannel('A').getextrema()[0] < 255:
            sys.exit(f'{name}: есть прозрачные пиксели, а текстура должна быть сплошной')
        game.convert('RGB').save(os.path.join(OUT, name + '.png'), optimize=True)
        chk = Image.open(os.path.join(OUT, name + '.png')).size
        if chk != (w, hgt):
            sys.exit(f'{name}: итоговый размер {chk}, ожидался {w}×{hgt}')
        manifest[name] = {'file': name + '.png', 'w': w, 'h': hgt, 'source': f'source/{name}.png', 'source_size': [sw, sh],
                          'figma': {'file': FILE, 'node': node, 'imageHash8': h}, 'note': note}
        print(f'{name:24s} {sw}×{sh} → {w}×{hgt}')
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=1)
    print(f'manifest.json: {len(manifest)} текстур')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
