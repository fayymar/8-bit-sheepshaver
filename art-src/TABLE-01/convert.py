# blender -b --factory-startup --python-exit-code 1 --python convert.py -- <model.glb> <out.fbx> <out.blend>
# Геометрия и масштаб не меняются: применяются трансформации узлов, части называются по материалам.
import bpy, sys
src, fbx, blend = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    m = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = m
for o in [o for o in bpy.data.objects if o.type != 'MESH']:
    bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = [9] * 3, [-9] * 3
for o in meshes:
    o.name = o.data.name = o.material_slots[0].material.name
    bsdf = o.material_slots[0].material.node_tree.nodes['Principled BSDF']
    print('MATERIAL', o.name, [round(c, 3) for c in bsdf.inputs['Base Color'].default_value], 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons))
    for v in o.data.vertices:
        for i in range(3):
            lo[i], hi[i] = min(lo[i], v.co[i]), max(hi[i], v.co[i])
print('SIZE_XYZ', [round(b - a, 3) for a, b in zip(lo, hi)], 'MIN_Z', round(lo[2], 4))
# только сцена, без настроек окна: в них Blender пишет путь к папке пользователя
bpy.data.libraries.write(blend, set(bpy.data.scenes), compress=True)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=False, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', mesh_smooth_type='FACE', bake_anim=False)
print('EXPORT_DONE')
