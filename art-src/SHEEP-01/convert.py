# blender -b --factory-startup --python-exit-code 1 --python convert.py -- <scene.gltf> <out.fbx> <out.blend>
# Форма исходника не меняется: общий масштаб, центр туловища в начале координат, ноги разъяты на четыре части,
# для дальних овец те же части с меньшим числом треугольников.
import bpy, bmesh, sys
from mathutils import Matrix, Vector
src, fbx, blend = sys.argv[sys.argv.index('--') + 1:]
SCALE = 0.196   # длина 1,39 м, высота 1,10 м
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
parts = [o for o in bpy.data.objects if o.type == 'MESH']
for o in parts:
    m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
for o in [o for o in bpy.data.objects if o.type != 'MESH']:
    bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
NAMES = {'Material.001': 'dark', 'Material.002': 'white', 'Material.003': 'coat', 'Material.004': 'nose', 'Material.005': 'hoof'}
by = {}
for o in parts:
    m = o.data.materials[0]; m.name = NAMES[m.name]; by[m.name] = o
coat = [v.co.copy() for v in by['coat'].data.vertices]
# туловище без шеи, хвостовой кромки и рукавов ног: по нему ставятся участки шерсти
trunk = [c for c in coat if 2.2 < c.y < 6.0]
top = max(c.z for c in trunk); belly = min(c.z for c in trunk if 3.2 < c.y < 4.6)
lo, hi = min(c.y for c in coat if c.z < 2.6), max(c.y for c in coat)
centre = Vector((0, (lo + hi) / 2, (top + belly) / 2))
floor = min(v.co.z for v in by['hoof'].data.vertices)
print('TRUNK half x %.3f y %.3f z %.3f centre_height %.3f' % (max(c.x for c in trunk) * SCALE, (hi - lo) / 2 * SCALE, (top - belly) / 2 * SCALE, (centre.z - floor) * SCALE))
place = Matrix.Scale(SCALE, 4) @ Matrix.Translation(-centre)
for o in parts:
    o.data.transform(place); o.data.update()

def split(o, name, keep):
    """Копия части: только острова, для центра которых keep(центр) истинно."""
    c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = name
    bpy.context.scene.collection.objects.link(c)
    bm = bmesh.new(); bm.from_mesh(c.data)
    weld = {}
    for v in bm.verts: weld.setdefault(tuple(round(x, 5) for x in v.co), []).append(v)
    seen, drop = set(), []
    for v in bm.verts:
        if v in seen: continue
        stack, island = [v], []; seen.add(v)
        while stack:
            a = stack.pop(); island.append(a)
            for w in [e.other_vert(a) for e in a.link_edges] + weld[tuple(round(x, 5) for x in a.co)]:
                if w not in seen: seen.add(w); stack.append(w)
        mid = sum((q.co for q in island), Vector()) / len(island)
        if not keep(mid): drop += island
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(c.data); bm.free()
    return c

def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = objects[0].data.name = name
    return objects[0]

LEG = (2.2 - centre.z) * SCALE  # ниже — ноги
legs = []
for x, sx in ((-1, 'R'), (1, 'L')):
    for y, sy in ((-1, 'front'), (1, 'back')):
        mine = lambda c, x=x, y=y: c.z < LEG - 0.2 and c.x * x > 0 and c.y * y > 0
        legs.append(join([split(by['dark'], 'a', mine), split(by['hoof'], 'b', mine)], 'leg_%s_%s' % (sy, sx)))
head = split(by['dark'], 'head', lambda c: c.z >= LEG - 0.2)
for o in (by['dark'], by['hoof']): bpy.data.objects.remove(o)
by['coat'].name = by['coat'].data.name = 'coat'
head = join([head, by['white'], by['nose']], 'head')
near = [by['coat'], head] + legs
for leg in legs:  # ось шага у верхнего края ноги
    top_z = max(v.co.z for v in leg.data.vertices)
    ring = [v.co for v in leg.data.vertices if v.co.z > top_z - 0.02]
    pivot = sum(ring, Vector()) / len(ring)
    leg.data.transform(Matrix.Translation(-pivot)); leg.location = pivot

def far(objects, name, tris):
    copies = []
    for o in objects:
        c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); c.data.transform(Matrix.Translation(c.location)); c.location = (0, 0, 0); copies.append(c)
    c = join(copies, name) if len(copies) > 1 else copies[0]
    c.name = c.data.name = name
    bm = bmesh.new(); bm.from_mesh(c.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(c.data); bm.free()
    d = c.modifiers.new('d', 'DECIMATE'); d.ratio = tris / len(c.data.polygons)
    bpy.context.view_layer.objects.active = c; bpy.ops.object.select_all(action='DESELECT'); c.select_set(True)
    bpy.ops.object.modifier_apply(modifier='d')
    for p in c.data.polygons: p.use_smooth = False
    return c
near += [far([by['coat']], 'far_coat', 220), far([head] + legs, 'far_rest', 260)]
for o in near:
    lo3 = [round(min((o.matrix_world @ v.co)[k] for v in o.data.vertices), 3) for k in range(3)]
    hi3 = [round(max((o.matrix_world @ v.co)[k] for v in o.data.vertices), 3) for k in range(3)]
    print('PART', o.name, [m.name for m in o.data.materials], 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons), 'at', [round(x, 3) for x in o.location], lo3, hi3)
# только сцена, без настроек окна: в них Blender пишет путь к папке пользователя
bpy.data.libraries.write(blend, set(bpy.data.scenes), compress=True)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=False, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE', bake_anim=False)
print('EXPORT_DONE')
