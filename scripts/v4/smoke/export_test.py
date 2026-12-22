import bpy, sys, os
out = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.5, location=(0,0,0.5))
o = bpy.context.object; o.name = "SheepBodyTest"
bpy.ops.object.shade_flat()
m = bpy.data.materials.new("WoolWhite"); m.use_nodes = True
m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.95,0.93,0.88,1)
o.data.materials.append(m)
bpy.ops.export_scene.fbx(filepath=os.path.join(out,"SheepTest.fbx"), use_selection=False, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y')
bpy.ops.export_scene.gltf(filepath=os.path.join(out,"SheepTest.glb"), export_format='GLB')
print("EXPORT_DONE", len(o.data.polygons), "polys")
