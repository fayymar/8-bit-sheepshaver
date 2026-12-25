# blender -b --factory-startup --python-exit-code 1 --python build_shears.py -- <out.fbx> <out.blend>
# Геометрия makeSpringShears() из scissors.js (MIT, © 2026 Deepankar Biswas), переписанная для Blender: те же точки и размеры.
# Исходник в миллиметрах: x — к лезвиям, y — раствор, z — толщина. Здесь: x → вперёд, y → вправо, z → вверх; начало — центр хвата.
import bpy, bmesh, math, sys
from mathutils import Vector
out, blend = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
BX, BY, HO, THICK = -100, 13, 3, 2
GRIP = -45   # за какое место держит кисть: пальцы на рукоятях, не на лезвиях
OUTLINE = [(BX, BY + 2), (-34, 9), (0, 15), (60, 11), (108, -1.6), (110, -HO), (0, -HO), (-34, 4), (BX, BY - 2)]
mat = bpy.data.materials.new('steel')
mat.diffuse_color = (.33, .35, .41, 1)


def bl(x, y, z):  # миллиметры исходника -> Unity (y, z, x) -> Blender
    ux, uy, uz = y / 1000, z / 1000, x / 1000
    return Vector((-ux, -uz, uy))


def make(name, verts, faces, origin):
    bm = bmesh.new()
    vs = [bm.verts.new(bl(*v) - bl(*origin)) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o.location = bl(origin[0] - GRIP, *origin[1:])
    bpy.context.scene.collection.objects.link(o)
    print('PART', name, 'tris', len(me.polygons))


n = len(OUTLINE)
for name, s in (('half_right', 1), ('half_left', -1)):  # вторая половина перевёрнута вокруг x, как flip в исходнике
    verts = [(x, s * y, s * z) for z in (0, THICK) for x, y in OUTLINE]
    make(name, verts, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], (BX, s * BY, 0))
# пружинная дуга: труба радиусом 2 по полукольцу, по толщине растянута в 1,6 раза
R, K, SIDES = 2, 24, 8
verts, faces = [], []
for i in range(K + 1):
    a = math.pi / 2 + math.pi * i / K
    c = Vector((BX + 22.5 * math.cos(a), BY * math.sin(a)))
    t = Vector((-22.5 * math.sin(a), BY * math.cos(a))).normalized()
    for j in range(SIDES):
        b = 2 * math.pi * j / SIDES
        verts.append((c.x - t.y * R * math.cos(b), c.y + t.x * R * math.cos(b), 1.6 * R * math.sin(b)))
for i in range(K):
    for j in range(SIDES):
        k = (j + 1) % SIDES
        faces.append((i * SIDES + j, i * SIDES + k, (i + 1) * SIDES + k, (i + 1) * SIDES + j))
faces += [tuple(range(SIDES)), tuple(range(K * SIDES, (K + 1) * SIDES))]
make('bow', verts, faces, (BX, 0, 0))
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = bpy.context.scene.objects[0]
bpy.ops.export_scene.fbx(filepath=out, use_selection=True, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE', bake_anim=False)
# только сцена, без настроек окна: в них Blender пишет путь к папке пользователя
bpy.data.libraries.write(blend, set(bpy.data.scenes), compress=True)
print('EXPORT_DONE')
