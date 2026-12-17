"""Regenerate skin weights for the user's anatomically re-rigged Tripo hand.

The user's source armature is read-only. On the exported working copy, the thumb IP
bone (thumb_3) also gets an anatomical hinge-frame correction: rolled +90° in the
right-handed convention around its own long axis (equivalent to -90° in the
left-hand screw convention), so IP flexion faces the fingers under opposition.

Input (read-only):  tripo-hand/rig/tripo-hand-rigged.blend  (user-edited armature;
                    the old automatic weights inside it are discarded)
Outputs:
  tripo-hand/rig/tripo-hand-rigged-weighted.blend  (working copy with fresh weights)
  tripo-hand/rig/tripo-hand-rigged.glb             (exported for the web project)
  tripo-hand/rig/rig_meta.json                     (current skeleton + weight stats)

Run in Blender 5.x (background): blender -b --factory-startup -P tripo-hand/rig/rebind_weights.py
"""
import bpy
import hashlib
import json
import math
import os
import time
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RIG_DIR = os.path.join(ROOT, 'tripo-hand', 'rig')
SRC_BLEND = os.path.join(RIG_DIR, 'tripo-hand-rigged.blend')
OUT_BLEND = os.path.join(RIG_DIR, 'tripo-hand-rigged-weighted.blend')
OUT_GLB = os.path.join(RIG_DIR, 'tripo-hand-rigged.glb')
META = os.path.join(RIG_DIR, 'rig_meta.json')
JOINTS_JSON = os.path.join(RIG_DIR, 'joints.json')

EXPECTED = ['palm', 'thumb_1', 'thumb_2', 'thumb_3', 'index_1', 'index_2', 'index_3', 'index_4',
            'middle_1', 'middle_2', 'middle_3', 'middle_4', 'ring_1', 'ring_2', 'ring_3', 'ring_4',
            'little_1', 'little_2', 'little_3', 'little_4']
PARENT = {'palm': None, 'thumb_1': 'palm', 'thumb_2': 'thumb_1', 'thumb_3': 'thumb_2'}
for f in ['index', 'middle', 'ring', 'little']:
    PARENT[f'{f}_1'] = 'palm'; PARENT[f'{f}_2'] = f'{f}_1'; PARENT[f'{f}_3'] = f'{f}_2'; PARENT[f'{f}_4'] = f'{f}_3'

LIMIT = 4
MIN_WEIGHT = 0.001


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def normalize_and_limit(obj, limit=LIMIT, min_w=MIN_WEIGHT):
    me = obj.data
    removed = 0
    for v in me.vertices:
        weights = [(g.group, g.weight) for g in v.groups if g.weight >= min_w]
        weights.sort(key=lambda t: t[1], reverse=True)
        keep = weights[:limit]
        keep_idx = {gi for gi, _ in keep}
        for gi, _ in [(g.group, g.weight) for g in v.groups]:
            if gi not in keep_idx:
                obj.vertex_groups[gi].remove([v.index])
                removed += 1
        total = sum(w for _, w in keep)
        if total > 0:
            for gi, w in keep:
                obj.vertex_groups[gi].add([v.index], w / total, 'REPLACE')
    return removed


def weight_stats(obj, bone_names):
    me = obj.data
    gi = {g.index: g.name for g in obj.vertex_groups}
    zero = 0
    bad_sum = 0
    max_infl = 0
    total_infl = 0
    dominant = {n: 0 for n in bone_names}
    influenced = {n: 0 for n in bone_names}
    for v in me.vertices:
        gs = [(gi[g.group], g.weight) for g in v.groups if g.weight > 1e-6 and gi.get(g.group) in bone_names]
        if not gs:
            zero += 1
            continue
        total = sum(w for _, w in gs)
        if abs(total - 1.0) > 0.01:
            bad_sum += 1
        max_infl = max(max_infl, len(gs))
        total_infl += len(gs)
        for n, _ in gs:
            influenced[n] += 1
        best = max(gs, key=lambda t: t[1])
        dominant[best[0]] += 1
    return {
        'zero_weight_verts': zero, 'sum_not_one': bad_sum, 'max_influences': max_infl,
        'avg_influences': round(total_infl / max(1, len(me.vertices)), 2),
        'dominant': dominant, 'influenced': influenced,
    }


t0 = time.time()
src_hash_before = sha256(SRC_BLEND)
src_mtime = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(os.path.getmtime(SRC_BLEND)))
bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
scene = bpy.context.scene

mesh_obj = bpy.data.objects.get('HandTripo')
if mesh_obj is None or mesh_obj.type != 'MESH':
    mesh_obj = max([o for o in scene.objects if o.type == 'MESH'], key=lambda o: len(o.data.vertices))
arm_obj = bpy.data.objects.get('HandRig')
if arm_obj is None or arm_obj.type != 'ARMATURE':
    arm_obj = next(o for o in scene.objects if o.type == 'ARMATURE')

bone_names = [b.name for b in arm_obj.data.bones]
assert set(bone_names) == set(EXPECTED) and len(bone_names) == 20, f'Unexpected bones: {bone_names}'
for n in EXPECTED:
    actual = next(b for b in arm_obj.data.bones if b.name == n)
    assert (actual.parent.name if actual.parent else None) == PARENT[n], f'parent mismatch for {n}'
for b in arm_obj.data.bones:
    assert b.use_deform, f'bone {b.name} is not a deform bone'

# ---------------------------------------------------------------------------
# discard the old (copied) weights and rebuild from the user's new armature
# ---------------------------------------------------------------------------
bpy.ops.object.mode_set(mode='OBJECT')
mesh_obj.vertex_groups.clear()
for m in list(mesh_obj.modifiers):
    if m.type == 'ARMATURE':
        mesh_obj.modifiers.remove(m)
world = mesh_obj.matrix_world.copy()
mesh_obj.parent = None
mesh_obj.matrix_world = world
bpy.ops.object.select_all(action='DESELECT')
mesh_obj.select_set(True)
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
auto_err = ''
auto_mode = 'auto'
try:
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
except Exception as exc:
    auto_err = repr(exc)
    auto_mode = 'auto_failed'
    print('AUTO_WEIGHT_ERROR', auto_err)
    # fallback: armature modifier + parent, weights computed below
    mod = mesh_obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj
    mesh_obj.parent = arm_obj

# ensure an armature modifier is present and the parent is right
if not any(m.type == 'ARMATURE' for m in mesh_obj.modifiers):
    mod = mesh_obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj
    mesh_obj.parent = arm_obj
for m in mesh_obj.modifiers:
    if m.type == 'ARMATURE':
        m.object = arm_obj
        m.use_vertex_groups = True
        m.use_bone_envelopes = False

# Remove any groups not belonging to the armature's deform bones.
for g in list(mesh_obj.vertex_groups):
    if g.name not in bone_names:
        mesh_obj.vertex_groups.remove(g)
# make sure all 20 groups exist (empty ones allowed if a bone gets no vertices).
for n in bone_names:
    if mesh_obj.vertex_groups.get(n) is None:
        mesh_obj.vertex_groups.new(name=n)

removed = normalize_and_limit(mesh_obj)
stats = weight_stats(mesh_obj, bone_names)
print('WEIGHT_STATS', json.dumps(stats))

# Thumb IP anatomical hinge correction (in-memory working copy only; source stays untouched).
# Right-hand +90° about local +Y == left-hand -90° about the same axis.
thumb_ip_fix = {'bone': 'thumb_3', 'angle_deg': 90, 'handedness': 'left-hand -90° (stored as right-hand +90°)'}
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT')
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode='EDIT')
tip_eb = arm_obj.data.edit_bones['thumb_3']
thumb_ip_fix['roll_before_deg'] = round(math.degrees(tip_eb.roll), 3)
old_x = (tip_eb.matrix.to_3x3() @ Vector((1, 0, 0))).normalized()
tip_eb.align_roll(old_x)
thumb_ip_fix['roll_after_deg'] = round(math.degrees(tip_eb.roll), 3)
bpy.ops.object.mode_set(mode='OBJECT')
print('THUMB_IP_ROLL', json.dumps(thumb_ip_fix))

# If the automatic solve left unweighted vertices, assign each to its nearest bone
# (this should normally not trigger, but keeps the asset fully skinned).
zero_fallback = 0
if stats['zero_weight_verts'] > 0:
    # pose-space bone segments
    segs = []
    for b in arm_obj.data.bones:
        segs.append((b.name, b.head_local.copy(), b.tail_local.copy()))
    for v in mesh_obj.data.vertices:
        if sum(g.weight for g in v.groups) > 1e-6:
            continue
        p = mesh_obj.matrix_world @ v.co
        best = None
        for name, a, b in segs:
            ab = b - a
            t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-12, ab.length_squared)))
            d = (p - (a + ab * t)).length
            if best is None or d < best[0]:
                best = (d, name)
        mesh_obj.vertex_groups[best[1]].add([v.index], 1.0, 'REPLACE')
        zero_fallback += 1
    removed += normalize_and_limit(mesh_obj)
    stats = weight_stats(mesh_obj, bone_names)

# final check
assert stats['zero_weight_verts'] == 0, f"unweighted vertices remain: {stats['zero_weight_verts']}"
assert stats['max_influences'] <= LIMIT and stats['sum_not_one'] == 0
assert set(g.name for g in mesh_obj.vertex_groups) == set(bone_names)

# ---------------------------------------------------------------------------
# save working copy + export + metadata
# ---------------------------------------------------------------------------
# Keep the user's source file untouched; save the regenerated result separately.
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, check_existing=False)

bpy.ops.object.select_all(action='DESELECT')
mesh_obj.select_set(True)
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
export_err = ''
try:
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format='GLB', use_selection=True, export_apply=False,
        export_yup=True, export_texcoords=False, export_normals=True, export_tangents=False,
        export_materials='EXPORT', export_animations=False, export_skins=True, export_morph=False,
        export_cameras=False, export_lights=False, export_extras=False,
    )
except Exception as exc:
    export_err = repr(exc)
    print('EXPORT_ERROR', export_err)

src_hash_after = sha256(SRC_BLEND)
assert src_hash_before == src_hash_after, 'source blend was modified unexpectedly'

# bone metadata from the user's rig (Blender rest/local coordinates, metres)
bones = {}
for b in arm_obj.data.bones:
    bones[b.name] = {
        'parent': b.parent.name if b.parent else None,
        'head': [round(v, 6) for v in b.head_local], 'tail': [round(v, 6) for v in b.tail_local],
        'length': round(b.length, 6), 'use_connect': bool(b.use_connect),
    }

# joints.json is kept as a readable snapshot of the user's rig for tooling.
with open(JOINTS_JSON, 'r', encoding='utf-8') as f:
    old_joints = json.load(f)
chains = {}
for finger, chain_names in {
    'thumb': ['thumb_1', 'thumb_2', 'thumb_3'],
    'index': ['index_1', 'index_2', 'index_3', 'index_4'],
    'middle': ['middle_1', 'middle_2', 'middle_3', 'middle_4'],
    'ring': ['ring_1', 'ring_2', 'ring_3', 'ring_4'],
    'little': ['little_1', 'little_2', 'little_3', 'little_4'],
}.items():
    chains[finger] = [bones[n]['head'] for n in chain_names] + [bones[chain_names[-1]]['tail']]
joints = {
    'frame': 'final rig frame (metres): X up along fingers, Y lateral with thumb negative, Z dorsal positive',
    'source': 'user-edited tripo-hand-rigged.blend (anatomical re-rig); kept unchanged',
    'palm': bones['palm']['head'],
    'chains': chains,
    'bone_heads': {n: bones[n]['head'] for n in EXPECTED},
    'bone_tails': {n: bones[n]['tail'] for n in EXPECTED},
    'diagnostics': {'source': 'bone positions read from the user-rigged blend'},
}
with open(JOINTS_JSON, 'w', encoding='utf-8') as f:
    json.dump(joints, f, indent=1)

meta = {
    'source': 'TripoHand.glb',
    'rig_source': 'user-edited tripo-hand-rigged.blend (anatomical re-rig; source file kept unchanged)',
    'source_blend': 'tripo-hand-rigged.blend',
    'source_blend_sha256': src_hash_before,
    'source_blend_mtime': src_mtime,
    'weight_mode': auto_mode,
    'auto_weight_error': auto_err,
    'weights': stats,
    'removed_influences': removed,
    'zero_weight_fallback': zero_fallback,
    'thumb_ip_roll': thumb_ip_fix,
    'limit_influences': LIMIT,
    'bones': bones,
    'vertices_original': len(mesh_obj.data.vertices),
    'polygons': len(mesh_obj.data.polygons),
    'glb_bytes': os.path.getsize(OUT_GLB) if os.path.exists(OUT_GLB) else None,
    'export_error': export_err,
    'source_sha_before': src_hash_before,
    'source_sha_after': src_hash_after,
    'seconds': round(time.time() - t0, 2),
    'output_blend': os.path.relpath(OUT_BLEND, ROOT).replace(os.sep, '/'),
    'output_glb': os.path.relpath(OUT_GLB, ROOT).replace(os.sep, '/'),
}
with open(META, 'w', encoding='utf-8') as f:
    json.dump(meta, f, indent=1)
print('REBIND_RESULT', json.dumps({k: meta[k] for k in ['weight_mode', 'auto_weight_error', 'weights', 'removed_influences', 'zero_weight_fallback', 'thumb_ip_roll', 'glb_bytes', 'export_error', 'seconds', 'source_sha_before', 'source_sha_after']}, ensure_ascii=False))
