# blender -b --factory-startup --python-exit-code 1 --python convert.py -- <scene.gltf> <out.fbx> <out.blend>
# Из набора берётся целая деревянная секция (Fence): столб и две жерди отдельными частями, чтобы собирать стороны любой длины.
# Металлический забор, фонарь, цепь и сломанные секции не используются.
import bpy, bmesh, sys
from mathutils import Matrix, Vector
src, fbx, blend = sys.argv[sys.argv.index('--') + 1:]
HEIGHT = 1.2    # над землёй, как у прежнего забора
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
fence = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Fence_Trim'))
m = fence.matrix_world.copy(); fence.parent = None; fence.matrix_world = m
for o in [o for o in bpy.data.objects if o != fence]: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = fence
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
fence.data.materials[0].name = 'trim'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
box = lambda o: [(min(v.co[k] for v in o.data.vertices), max(v.co[k] for v in o.data.vertices)) for k in range(3)]
parts = [o for o in bpy.data.objects if o.type == 'MESH']
posts = sorted([o for o in parts if box(o)[2][1] - box(o)[2][0] > 4], key=lambda o: box(o)[0][0])
rails = sorted([o for o in parts if o not in posts], key=lambda o: box(o)[2][0])
assert len(posts) == 2 and len(rails) == 2
s = HEIGHT / box(posts[0])[2][1]
mid = lambda o, k: sum(box(o)[k]) / 2
span = (mid(posts[1], 0) - mid(posts[0], 0)) * s
y, x0, x1 = mid(posts[0], 1), mid(posts[0], 0), (mid(posts[0], 0) + mid(posts[1], 0)) / 2
for o, x in ((posts[0], x0), (rails[0], x1), (rails[1], x1)): o.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-x, -y, 0)))
bpy.data.objects.remove(posts[1])
for o, name in ((posts[0], 'post'), (rails[0], 'rail_low'), (rails[1], 'rail_high')):
    o.name = o.data.name = name
    print('PART', name, 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons), [[round(c, 3) for c in b] for b in box(o)])
print('SPAN %.3f scale %.4f' % (span, s))
for i in list(bpy.data.images): print('IMAGE', i.name, i.size[:]); 
for mat in bpy.data.materials: mat.use_nodes = True; mat.node_tree.nodes.clear()
for i in list(bpy.data.images): bpy.data.images.remove(i)
bpy.data.libraries.write(blend, set(bpy.data.scenes), compress=True)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=False, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE', bake_anim=False, path_mode='STRIP')
print('EXPORT_DONE')
