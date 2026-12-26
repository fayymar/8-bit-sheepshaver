"""Готовит скачанные CC0-модели для Unity: облегчает сетку, уменьшает текстуры, пишет FBX без личных путей.
blender -b --factory-startup --python convert.py -- <папка source> <папка FBX> <папка превью>"""
import bpy, os, sys, math
from mathutils import Matrix, Vector
src, out, prev = [os.path.abspath(a) for a in sys.argv[sys.argv.index('--') + 1:]]
os.makedirs(out, exist_ok=True); os.makedirs(prev, exist_ok=True)

# имя: (файл, сколько треугольников оставить (None — все), размер текстур)
JOBS = {
    'INTAKE-01': ('INTAKE-01', None, 0), 'SHOP-01': ('SHOP-01', 9000, 512), 'WOOL-01': ('WOOL-01', None, 0),
    'TREE-birch': ('TREE-birch', 3000, 512), 'TREE-oak': ('TREE-oak', 1600, 512),
    'PEN-C-fence': ('PEN-C-fence', 420, 512), 'PEN-C-gate': ('PEN-C-gate', 1200, 512), 'GATE-01': ('GATE-01', None, 0),
    'SIGN-arrow': ('SIGN-arrow', None, 0), 'SIGN-post': ('SIGN-post', None, 0), 'SIGN-plate': ('SIGN-plate', None, 0),
    'DOG-01': ('DOG-01', None, 0),
}

palette = []    # общая палитра: у моделей без текстур один материал на всех
GRID = 16

def cell(colour):
    c = tuple(round(v, 4) for v in colour)
    if c not in palette: palette.append(c)
    i = palette.index(c)
    return ((i % GRID) + 0.5) / GRID, ((i // GRID) + 0.5) / GRID

def loose(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); objs[0].name = objs[0].data.name = name
    return objs[0]

def tris(objs): return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)

def preview(name, objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid, size = (lo + hi) / 2, (hi - lo).length
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.location = mid + Vector((0.55, -0.95, 0.45)) * size * 1.25
    cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (0.8, 0.2, 0.6); s.collection.objects.link(sun)
    s.world = bpy.data.worlds.new('w'); s.world.color = (0.6, 0.7, 0.8)
    s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.color_type = 'TEXTURE' if bpy.data.images else 'MATERIAL'; s.display.shading.light = 'STUDIO'
    s.render.resolution_x, s.render.resolution_y = 480, 360
    s.render.filepath = os.path.join(prev, name + '.png'); bpy.ops.render.render(write_still=True)
    for o in (cam, sun): bpy.data.objects.remove(o)
    return lo, hi

def lie():
    """Лежащая собака для эпилога: та же модель, поза собрана по костям (в исходнике такого движения нет)."""
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); dog = bpy.data.objects['ShibaInu']
    if arm.animation_data: arm.animation_data_clear()
    for b in arm.pose.bones: b.matrix_basis = Matrix()
    W = arm.matrix_world; I = W.inverted()
    def move(name, d, deg=0):
        """сдвиг и поворот кости вокруг поперечной оси, в координатах мира"""
        bpy.context.view_layer.update(); b = arm.pose.bones[name]; m = W @ b.matrix; p = m.to_translation()
        b.matrix = I @ (Matrix.Translation(p + Vector(d)) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ Matrix.Translation(-p) @ m)
    move('Back', (0, 0, -1.08))
    move('Neck1', (0, 0, 0), 12)
    for s in 'LR':
        move('FrontUpperLeg.' + s, (0, 0, 0), 8)
        move('FrontLowerLeg.' + s, (0, 0, 0), -84)
        move('IKFrontLeg.' + s, (0, -0.72, -0.08), -8)
        move('BackLeg.' + s, (0, 0, 0), -38)
        move('BackUpperLeg.' + s, (0, 0, 0), 66)
        move('IKBackLeg.' + s, (0, -0.35, 0), 0)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(dog.evaluated_get(bpy.context.evaluated_depsgraph_get())); mesh.transform(dog.matrix_world)
    o = bpy.data.objects.new('DogLie', mesh); bpy.context.scene.collection.objects.link(o)
    return o

for name, (file, keep, tex) in JOBS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, file + '.glb'))
    for o in [o for o in bpy.data.objects if o.name.startswith('Icosphere')]: bpy.data.objects.remove(o)
    objs = [o for o in bpy.data.objects if o.type == 'MESH']
    before = tris(objs)
    if name != 'DOG-01':
        for o in objs: m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
        for o in [o for o in bpy.data.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.make_single_user(object=True, obdata=True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if keep and before > keep:
        for o in objs:
            # glTF режет вершины по граням: без сварки упрощение рвёт поверхность
            w = o.modifiers.new('weld', 'WELD'); w.merge_threshold = 1e-4
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='weld')
            m = o.modifiers.new('less', 'DECIMATE'); m.ratio = keep / before
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='less')
    images = {}
    if tex:
        for m in bpy.data.materials:
            b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
            link = b.inputs['Base Color'].links[0].from_node if b and b.inputs['Base Color'].links else None
            while link and link.type != 'TEX_IMAGE':
                nxt = next((i.links[0].from_node for i in link.inputs if i.links), None); link = nxt
            if link: images[m.name] = link.image
        for i in set(images.values()):
            if i.size[0] > tex: i.scale(tex, tex)
            i.filepath_raw = os.path.join(out, name + '_' + i.name.split('.')[0].replace('-', '_') + '.png'); i.file_format = 'PNG'; i.save()
    if name == 'GATE-01':  # столбы отдельно от створки
        parts = []
        for o in list(objs): loose(o)
        for o in [o for o in bpy.data.objects if o.type == 'MESH']:
            zs = [v.co.z for v in o.data.vertices]; xs = [v.co.x for v in o.data.vertices]
            parts.append((o, max(zs) - min(zs) > 1.2 and max(xs) - min(xs) < 0.4))
        objs = [join([o for o, post in parts if post], 'posts'), join([o for o, post in parts if not post], 'leaf')]
    lo, hi = preview(name, objs)
    colours = {}
    for m in bpy.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
        if b: colours[m.name] = [round(c, 3) for c in b.inputs['Base Color'].default_value[:3]]
    print('##', name, 'tris', before, '->', tris(objs), 'lo', [round(v, 2) for v in lo], 'hi', [round(v, 2) for v in hi], 'parts', [o.name for o in objs])
    print('#M', name, {k: (images[k].name if k in images else v) for k, v in colours.items() if any(k == s.name for o in objs for s in o.material_slots)})
    flat = bpy.data.materials.new('palette'); shared = {}
    stem = lambda i: os.path.splitext(os.path.basename(i.filepath_raw))[0]
    for o in objs:
        uv = o.data.uv_layers[0] if o.data.uv_layers else o.data.uv_layers.new(name='UVMap')
        names = [s.material.name for s in o.material_slots]
        for p in o.data.polygons:
            n = names[p.material_index]
            if n in images: continue
            at = cell(colours[n])
            for l in p.loop_indices: uv.data[l].uv = at
        # один материал на текстуру, остальное на общей палитре: меньше вызовов отрисовки
        want = [shared.setdefault(stem(images[n]), bpy.data.materials.new(stem(images[n]))) if n in images else flat for n in names]
        slots = list(dict.fromkeys(want)); index = [slots.index(want[p.material_index]) for p in o.data.polygons]
        o.data.materials.clear()
        for m in slots: o.data.materials.append(m)
        for p, i in zip(o.data.polygons, index): p.material_index = i
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.material_slot_remove_unused()
        print('#S', name, o.name, [s.material.name for s in o.material_slots])
    animated = name == 'DOG-01'
    if animated:
        wanted = ('Idle', 'Idle_2', 'Walk', 'Gallop', 'Eating')
        for a in list(bpy.data.actions):
            if a.name.split('|')[-1].split('.')[0] not in wanted: bpy.data.actions.remove(a)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.fbx(filepath=os.path.join(out, name + '.fbx'), use_selection=True, apply_unit_scale=True, apply_scale_options='FBX_SCALE_ALL', object_types={'MESH', 'ARMATURE', 'EMPTY'},
                             bake_anim=animated, bake_anim_use_nla_strips=False, bake_anim_use_all_actions=animated, add_leaf_bones=False, path_mode='STRIP', mesh_smooth_type='FACE')
    if animated:
        o = lie(); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.export_scene.fbx(filepath=os.path.join(out, 'DOG-lie.fbx'), use_selection=True, apply_unit_scale=True, apply_scale_options='FBX_SCALE_ALL', object_types={'MESH'}, bake_anim=False, path_mode='STRIP', mesh_smooth_type='FACE')

img = bpy.data.images.new('palette', GRID * 4, GRID * 4)
srgb = lambda c: 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
px = []
for y in range(GRID * 4):
    for x in range(GRID * 4):
        i = (y // 4) * GRID + x // 4
        px += [srgb(v) for v in palette[i]] + [1] if i < len(palette) else [1, 0, 1, 1]
img.pixels = px; img.filepath_raw = os.path.join(out, 'palette.png'); img.file_format = 'PNG'; img.save()
print('PALETTE', len(palette))

# мостовая под палитру двора: светлее, спокойнее, 512 точек
stone = bpy.data.images.load(os.path.join(src, 'grassy_cobblestone_diff_1k.jpg')); stone.scale(512, 512)
px = list(stone.pixels)
for i in range(0, len(px), 4):
    grey = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]
    for k, tan in enumerate((0.80, 0.74, 0.62)): px[i + k] = min(1, tan * (0.52 + 1.15 * grey) * 0.85 + 0.15 * px[i + k])
done = bpy.data.images.new('cobblestone', 512, 512); done.pixels = px
done.filepath_raw = os.path.join(out, 'cobblestone.png'); done.file_format = 'PNG'; done.save()
