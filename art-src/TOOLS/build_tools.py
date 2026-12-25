# blender -b --factory-startup --python-exit-code 1 --python build_tools.py -- <папка FBX> <out.blend> [превью.png]
# Собственные модели проекта, сделаны этим скриптом с нуля: ни чужих мешей, ни текстур, ни логотипов.
# Координаты записаны как в Unity (метры): Z — вперёд к лезвиям, Y — вверх, X — вправо, начало — центр хвата.
import bpy, bmesh, math, os, sys
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
out, blend = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)

COLORS = dict(red=(.78, .10, .08), blue=(.10, .27, .62), grey=(.52, .56, .58), dark=(.13, .13, .15), black=(.03, .03, .035), metal=(.62, .65, .67),
              wood=(.45, .25, .12), glove=(.60, .45, .31), sleeve=(.29, .42, .54), motor=(.07, .12, .28))
parts = {}


def bl(p):  # Unity (левая система) -> Blender (правая)
    return Vector((-p[0], -p[2], p[1]))


def add(name, verts, faces):
    parts.setdefault(name, []).append(([bl(v) for v in verts], faces))


def loft(name, sections, sides=10, power=.55):
    """Корпус вдоль Z. sections: (z, полуширина, полувысота, сдвиг y[, сдвиг x]); power < 1 — ближе к прямоугольнику."""
    v, f = [], []
    for s in sections:
        z, w, h, y = s[:4]
        x0 = s[4] if len(s) > 4 else 0
        for i in range(sides):
            a = 2 * math.pi * (i + .5) / sides
            c, d = math.cos(a), math.sin(a)
            v.append((x0 + w * math.copysign(abs(c) ** power, c), y + h * math.copysign(abs(d) ** power, d), z))
    for k in range(len(sections) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            f.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    f.append(tuple(range(sides)))
    f.append(tuple(range((len(sections) - 1) * sides, len(sections) * sides)))
    add(name, v, f)


def tube(name, points, radii, sides=7):
    """Труба по точкам."""
    v, f = [], []
    pts = [Vector(p) for p in points]
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        n = t.cross(Vector((0, 0, 1)) if abs(t.z) < .8 else Vector((0, 1, 0))).normalized()
        b = t.cross(n)
        for i in range(sides):
            a = 2 * math.pi * i / sides
            v.append(tuple(p + (n * math.cos(a) + b * math.sin(a)) * radii[k]))
    for k in range(len(pts) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            f.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    f.append(tuple(range(sides)))
    f.append(tuple(range((len(pts) - 1) * sides, len(pts) * sides)))
    add(name, v, f)


def box(name, c, s):
    v = [(c[0] + s[0] / 2 * x, c[1] + s[1] / 2 * y, c[2] + s[2] / 2 * z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])


def wedge(name, x, y, z0, z1, w0, w1, h):
    """Зуб: сужается вперёд."""
    v = [(x + sx * w / 2, y + sy * (h if z == z0 else h * .35) / 2, z) for z, w in ((z0, w0), (z1, w1)) for sx in (-1, 1) for sy in (-1, 1)]
    add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (1, 5, 7, 3), (0, 4, 5, 1), (2, 3, 7, 6)])


def comb(half, z, tip, y=-.012, teeth=13, spread=1.0, metal='metal'):
    """Нижняя гребёнка с длинными зубьями и подвижный верхний нож (объект cutter)."""
    base = z + (tip - z) * .4
    loft(metal, [(z, half * .72, .0045, y), (base, half, .0045, y)], 8, .3)
    for i in range(teeth):
        k = i / (teeth - 1) * 2 - 1
        wedge(metal, k * (half - .003) * spread, y, base - .002, tip, half * 2 / teeth * .62, .0022, .008)
    top = y + .0085
    loft('cutter', [(z + .004, half * .30, .0035, top), (base - .002, half * .80, .0035, top)], 8, .3)
    for i in range(4):
        k = (i / 3 * 2 - 1) * .72
        wedge('cutter', k * half, top, base - .006, base + (tip - base) * .62, half * .30, .003, .006)


def hand(w, h):
    """Правая кисть: ладонь справа, пальцы снизу до левого бока, большой палец сверху. w, h — полуразмеры рукояти."""
    loft('glove', [(-.050, .012, .026, -.004, w + .016), (-.030, .015, .036, -.002, w + .014), (.030, .014, .036, 0, w + .013), (.048, .010, .028, 0, w + .012)], 8, .6)
    for i in range(4):
        z = .038 - i * .0245
        r = (.0108, .0114, .0110, .0096)[i]
        tube('glove', [(w + .014, -.018, z), (w + .004, -(h + .006), z + .001), (0, -(h + r), z + .002), (-(w + .001), -(h * .72 + .004), z + .003), (-(w + r * .9), .001, z + .004)], [r, r, r, r * .95, r * .72], 6)
    tube('glove', [(w + .012, .024, -.012), (w * .75, h + .010, .010), (w * .10, h + .0125, .034), (-w * .35, h + .010, .052)], [.0135, .0128, .0118, .0088], 6)
    # предплечье уходит назад вдоль инструмента, мимо его хвоста
    tube('glove', [(w + .016, -.002, -.040), (w + .036, -.010, -.085), (w + .050, -.016, -.120)], [.025, .025, .030], 8)
    tube('sleeve', [(w + .048, -.015, -.112), (w + .062, -.022, -.170), (w + .085, -.040, -.75)], [.037, .040, .056], 8)


def save(name, preview_x):
    objects = []
    for mat, meshes in parts.items():
        bm = bmesh.new()
        for v, f in meshes:
            vs = [bm.verts.new(p) for p in v]
            for q in f:
                bm.faces.new([vs[i] for i in q])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name + '_' + mat)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(mat, me)
        key = 'metal' if mat == 'cutter' else mat
        m = bpy.data.materials.get(key) or bpy.data.materials.new(key)
        m.diffuse_color = (*COLORS[key], 1)
        me.materials.append(m)
        bpy.context.scene.collection.objects.link(o)
        objects.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.fbx(filepath=os.path.join(out, name + '.fbx'), use_selection=True, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE', bake_anim=False)
    print('TOOL', name, 'tris', sum(len(o.data.polygons) for o in objects), 'parts', sorted(parts))
    for o in objects:  # в .blend и на превью инструменты стоят в ряд
        o.location.x -= preview_x
        o.name = name + '.' + o.name
    parts.clear()


# 1. Рука для ножниц SHEARS-01: полуширина — рукояти в раскрытом виде
hand(.0215, .007)
save('HAND-SHEARS', 0)

# 2. Механическая машинка, ВРЕМЕННАЯ: две рукояти, как у старых ручных машинок
for s in (-1, 1):
    tube('metal', [(.010 * s, 0, .100), (.018 * s, 0, .055), (.021 * s, 0, .030)], [.007, .007, .006], 6)
    tube('wood', [(.021 * s, 0, .050), (.023 * s, 0, 0), (.028 * s, 0, -.075), (.031 * s, 0, -.100)], [.009, .0115, .011, .008], 7)
loft('metal', [(.085, .020, .008, 0), (.120, .030, .009, -.002), (.135, .030, .007, -.004)], 8, .4)
tube('dark', [(0, .004, .110), (0, .017, .110)], [.011, .009], 8)
comb(.036, .130, .185, -.008, 11)
hand(.034, .012)
save('TOOL-02', .35)

# 3. Электрическая, проводная красная (вид утверждён владельцем)
loft('dark', [(-.150, .021, .020, 0), (-.142, .029, .027, 0), (-.070, .031, .029, 0), (-.058, .030, .028, 0)], 12)
for i in range(4):
    for s in (-1, 1):
        box('black', (.0295 * s, .004, -.132 + i * .015), (.004, .026, .006))
    box('black', (0, .0275, -.132 + i * .015), (.030, .004, .006))
loft('red', [(-.060, .0315, .0295, 0), (-.020, .031, .029, 0)], 12)
loft('dark', [(-.022, .0295, .0275, 0), (.022, .0285, .0265, 0)], 12)
loft('red', [(.020, .0300, .0280, 0), (.060, .0290, .0270, 0), (.110, .0240, .0210, -.001), (.128, .0230, .0165, -.003)], 12)
box('red', (0, .0290, .074), (.013, .008, .022))
box('dark', (0, .0262, .074), (.018, .006, .032))
loft('metal', [(.124, .0215, .0135, -.004), (.150, .0270, .0085, -.007), (.160, .0300, .0060, -.009)], 10, .45)
tube('black', [(0, .008, .136), (0, .024, .136), (0, .028, .136)], [.0125, .0125, .009], 10)
comb(.038, .155, .225, -.011, 13)
tube('black', [(0, 0, -.146), (0, -.001, -.172), (.004, -.012, -.205), (.012, -.040, -.235), (.016, -.075, -.245)], [.0085, .0060, .0045, .0045, .0045], 7)
hand(.030, .028)
save('TOOL-03', .7)

# 4. Профессиональная, аккумуляторная синяя (вид утверждён владельцем)
loft('dark', [(-.128, .026, .024, -.002), (-.122, .032, .030, -.002), (-.090, .033, .031, -.002), (-.084, .031, .029, 0)], 12, .4)
box('grey', (0, .0285, -.106), (.022, .005, .008))
loft('blue', [(-.086, .0315, .0290, 0), (-.030, .0300, .0275, 0), (.030, .0295, .0270, 0), (.085, .0300, .0260, 0), (.120, .0270, .0190, -.003)], 12)
for s in (-1, 1):
    box('dark', (.0292 * s, -.002, .002), (.004, .026, .074))
box('black', (0, .0275, .078), (.014, .006, .026))
loft('metal', [(.114, .0260, .0165, -.004), (.142, .0400, .0110, -.007), (.162, .0480, .0065, -.010)], 10, .45)
tube('dark', [(0, .006, .136), (0, .022, .136)], [.0125, .0110], 10)
comb(.054, .156, .232, -.012, 17)
hand(.030, .0275)
save('TOOL-04', 1.05)

# 5. Промышленная: рукоять, мотор отдельно на столбе (вид утверждён владельцем)
loft('red', [(-.072, .0260, .0250, 0), (-.060, .0285, .0270, 0), (.040, .0275, .0260, 0), (.070, .0270, .0230, 0)], 12)
loft('dark', [(.066, .0285, .0245, 0), (.100, .0320, .0210, -.003), (.134, .0380, .0120, -.008)], 12)
tube('metal', [(0, .012, .104), (0, .032, .104), (0, .036, .104)], [.0135, .0135, .0095], 10)
comb(.062, .126, .212, -.013, 19)
tube('metal', [(0, 0, -.070), (0, 0, -.088)], [.0170, .0170], 10)
tube('dark', [(0, 0, -.084), (0, 0, -.092), (0, 0, -.104), (0, 0, -.112)], [.013, .020, .020, .012], 10)
hand(.0285, .0265)
save('TOOL-05', 1.4)

# 6. Стригальная система, ВРЕМЕННАЯ: тонкая рукоять, широкая голова, два шланга
loft('dark', [(-.094, .0220, .0220, 0), (-.078, .0265, .0255, 0)], 12)
loft('grey', [(-.080, .0270, .0260, 0), (.050, .0265, .0250, 0), (.084, .0300, .0220, 0)], 12)
loft('dark', [(.018, .0280, .0265, 0), (.026, .0280, .0265, 0)], 12)
loft('grey', [(.082, .0310, .0225, 0), (.118, .0600, .0190, -.004), (.140, .0720, .0125, -.008)], 12, .45)
box('dark', (0, .0165, .118), (.070, .010, .018))
comb(.082, .134, .226, -.013, 25)
for s in (-1, 1):
    tube('black', [(.010 * s, 0, -.090), (.010 * s, -.002, -.120), (.010 * s, -.018, -.165), (.012 * s, -.055, -.200)], .0070, 7)
hand(.0275, .0255)
save('TOOL-06', 1.75)

# Мотор пятой ступени: начало — крепление на столбе, вал вниз
box('dark', (0, 0, .010), (.10, .22, .020))
box('dark', (0, .035, .060), (.05, .05, .10))
tube('motor', [(0, .135, .150), (0, .120, .150), (0, -.070, .150), (0, -.085, .150)], [.060, .085, .085, .065], 12)
for i in range(8):
    a = 2 * math.pi * (i + .5) / 8
    box('motor', (math.cos(a) * .086, .025, .150 + math.sin(a) * .086), (.014, .15, .014))
tube('dark', [(0, .134, .150), (0, .158, .150)], [.064, .050], 12)
tube('metal', [(0, -.084, .150), (0, -.112, .150)], [.030, .024], 10)
box('dark', (.088, .03, .150), (.03, .06, .05))
save('MOTOR-05', 2.15)

# только сцена, без настроек окна: в них Blender пишет путь к папке пользователя
bpy.data.libraries.write(blend, set(bpy.data.scenes), compress=True)
if len(args) > 2:
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.light = 'STUDIO'
    sc.render.resolution_x, sc.render.resolution_y = 1800, 640
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.55
    cam.location = (-1.07 + .8, 1.9, 1.7)
    cam.rotation_euler = (Vector((-1.07, .02, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = args[2]
    bpy.ops.render.render(write_still=True)
print('EXPORT_DONE')
