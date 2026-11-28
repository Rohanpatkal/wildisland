"""
Blender 5.2 headless script to generate stylized low-poly 3D game assets
for WildLand and export them as both .blend files and .glb files.

Usage:
  blender --background --python scripts/build_blender_assets.py
"""

import math
import os
import bmesh
import bpy
from mathutils import Vector

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_DIR = os.path.join(PROJECT_ROOT, "assets_src", "blender")
EXPORT_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "models")

os.makedirs(BLEND_DIR, exist_ok=True)
os.makedirs(EXPORT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, base_color, roughness=0.6, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def set_flat_shading(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = False


def set_smooth_shading(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def create_collection_root(name):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    return root


def parent_to(obj, root):
    obj.parent = root


def export_asset(name):
    blend_path = os.path.join(BLEND_DIR, f"{name}.blend")
    glb_path = os.path.join(EXPORT_DIR, f"{name}.glb")

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
    )
    print(f"Exported {name}: {glb_path}")


def _attach_to_bone(obj, arm, bone_name):
    world_matrix = obj.matrix_world.copy()
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    obj.matrix_world = world_matrix


def _reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def _key_bones(arm, frame, pose_map):
    for bone_name, transforms in pose_map.items():
        pb = arm.pose.bones[bone_name]
        if "loc" in transforms:
            pb.location = transforms["loc"]
            pb.keyframe_insert("location", frame=frame)
        if "rot" in transforms:
            pb.rotation_euler = transforms["rot"]
            pb.keyframe_insert("rotation_euler", frame=frame)


def _author_action(arm, name, keyframes):
    _reset_pose(arm)
    act = bpy.data.actions.new(name=name)
    arm.animation_data.action = act

    for frame, pose_map in keyframes:
        _key_bones(arm, frame, pose_map)

    arm.animation_data.action = None
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    start_frame = keyframes[0][0]
    strip = track.strips.new(name, start_frame, act)
    if hasattr(strip, "action_slot") and len(act.slots) > 0:
        strip.action_slot = act.slots[0]


def build_player():
    clear_scene()
    bpy.context.scene.render.fps = 30

    suit_mat = make_material("SuitBlue", (0.16, 0.45, 0.88), roughness=0.42)
    trim_mat = make_material("TrimSlate", (0.14, 0.17, 0.22), roughness=0.55)
    pack_mat = make_material("BackpackOrange", (0.90, 0.38, 0.12), roughness=0.48)
    visor_mat = make_material(
        "VisorGold",
        (0.98, 0.85, 0.25),
        roughness=0.18,
        metallic=0.25,
        emission=(0.98, 0.85, 0.25),
        emission_strength=0.4,
    )

    # Create Armature rig in Blender Z-up (+Y forward -> -Z in glTF)
    bpy.ops.object.armature_add(enter_editmode=True, location=(0.0, 0.0, 0.0))
    arm = bpy.context.active_object
    arm.name = "PlayerRig"
    edit_bones = arm.data.edit_bones
    edit_bones.remove(edit_bones[0])

    def add_bone(b_name, head, tail, parent=None):
        bone = edit_bones.new(b_name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        bone.roll = 0.0
        if parent:
            bone.parent = parent
        return bone

    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.56), (0.0, 0.0, 0.72))
    b_torso = add_bone("Torso", (0.0, 0.0, 0.72), (0.0, 0.0, 1.14), b_pelvis)
    add_bone("Head", (0.0, 0.0, 1.14), (0.0, 0.0, 1.62), b_torso)
    add_bone("Arm_L", (-0.38, 0.0, 1.06), (-0.42, 0.0, 0.62), b_torso)
    add_bone("Arm_R", (0.38, 0.0, 1.06), (0.42, 0.0, 0.62), b_torso)
    add_bone("Leg_L", (-0.18, 0.0, 0.56), (-0.18, 0.0, 0.04), b_pelvis)
    add_bone("Leg_R", (0.18, 0.0, 0.56), (0.18, 0.0, 0.04), b_pelvis)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Build mesh parts and parent each to its rig bone
    for side_label, side in (("L", -1), ("R", 1)):
        leg_bone = f"Leg_{side_label}"

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 0.18, 0.03, 0.11))
        boot = bpy.context.active_object
        boot.name = f"Boot_{side_label}"
        boot.scale = (0.18, 0.30, 0.22)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(boot, trim_mat)
        _attach_to_bone(boot, arm, leg_bone)

        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.10, depth=0.36, location=(side * 0.18, 0.0, 0.39))
        leg = bpy.context.active_object
        leg.name = f"LegMesh_{side_label}"
        assign_material(leg, suit_mat)
        set_smooth_shading(leg)
        _attach_to_bone(leg, arm, leg_bone)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.29, depth=0.58, location=(0.0, 0.0, 0.85))
    torso = bpy.context.active_object
    torso.name = "TorsoMesh"
    torso.scale = (1.08, 0.82, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(torso, suit_mat)
    set_smooth_shading(torso)
    _attach_to_bone(torso, arm, "Torso")

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.26, 0.88))
    pack = bpy.context.active_object
    pack.name = "Backpack"
    pack.scale = (0.36, 0.20, 0.44)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(pack, pack_mat)
    _attach_to_bone(pack, arm, "Torso")

    for side_label, side in (("L", -1), ("R", 1)):
        arm_bone = f"Arm_{side_label}"
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.085, depth=0.44, location=(side * 0.40, 0.0, 0.84))
        arm_mesh = bpy.context.active_object
        arm_mesh.name = f"ArmMesh_{side_label}"
        arm_mesh.rotation_euler = (0.0, side * -0.14, 0.0)
        bpy.ops.object.transform_apply(rotation=True)
        assign_material(arm_mesh, suit_mat)
        set_smooth_shading(arm_mesh)
        _attach_to_bone(arm_mesh, arm, arm_bone)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.28, location=(0.0, 0.0, 1.38))
    head = bpy.context.active_object
    head.name = "HeadMesh"
    assign_material(head, suit_mat)
    set_smooth_shading(head)
    _attach_to_bone(head, arm, "Head")

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.22, 1.40))
    visor = bpy.context.active_object
    visor.name = "Visor"
    visor.scale = (0.36, 0.14, 0.16)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(visor, visor_mat)
    _attach_to_bone(visor, arm, "Head")

    # Author pose animations on the armature
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    arm.animation_data_create()

    # 1. Idle (49 frames, ~1.6s loop)
    _author_action(arm, "Idle", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.04, 0.0, -0.06)},
            "Arm_R": {"rot": (-0.04, 0.0, 0.06)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, 0.025, 0.0)},
            "Torso": {"rot": (-0.04, 0.0, 0.0)},
            "Head": {"rot": (0.03, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.05, 0.0, -0.09)},
            "Arm_R": {"rot": (0.05, 0.0, 0.09)},
        }),
        (49, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.04, 0.0, -0.06)},
            "Arm_R": {"rot": (-0.04, 0.0, 0.06)},
        }),
    ])

    # 2. Run (25 frames, 0.8s loop)
    _author_action(arm, "Run", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (0.0, 0.08, 0.0)},
            "Torso": {"rot": (0.14, -0.10, 0.0)},
            "Head": {"rot": (-0.10, 0.04, 0.0)},
            "Leg_L": {"rot": (-0.75, 0.0, 0.0)},
            "Leg_R": {"rot": (0.75, 0.0, 0.0)},
            "Arm_L": {"rot": (0.75, 0.0, -0.08)},
            "Arm_R": {"rot": (-0.75, 0.0, 0.08)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, 0.05, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.18, 0.0, 0.0)},
            "Head": {"rot": (-0.12, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, -0.12)},
            "Arm_R": {"rot": (0.0, 0.0, 0.12)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (0.0, -0.08, 0.0)},
            "Torso": {"rot": (0.14, 0.10, 0.0)},
            "Head": {"rot": (-0.10, -0.04, 0.0)},
            "Leg_L": {"rot": (0.75, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.75, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.75, 0.0, -0.08)},
            "Arm_R": {"rot": (0.75, 0.0, 0.08)},
        }),
        (19, {
            "Pelvis": {"loc": (0.0, 0.05, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.18, 0.0, 0.0)},
            "Head": {"rot": (-0.12, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, -0.12)},
            "Arm_R": {"rot": (0.0, 0.0, 0.12)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (0.0, 0.08, 0.0)},
            "Torso": {"rot": (0.14, -0.10, 0.0)},
            "Head": {"rot": (-0.10, 0.04, 0.0)},
            "Leg_L": {"rot": (-0.75, 0.0, 0.0)},
            "Leg_R": {"rot": (0.75, 0.0, 0.0)},
            "Arm_L": {"rot": (0.75, 0.0, -0.08)},
            "Arm_R": {"rot": (-0.75, 0.0, 0.08)},
        }),
    ])

    # 3. Jump (15 frames, launch pose)
    _author_action(arm, "Jump", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.08, 0.0)},
            "Torso": {"rot": (0.18, 0.0, 0.0)},
            "Head": {"rot": (-0.10, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.35, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.35, 0.0, 0.0)},
            "Arm_L": {"rot": (0.45, 0.0, -0.15)},
            "Arm_R": {"rot": (0.45, 0.0, 0.15)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, 0.06, 0.0)},
            "Torso": {"rot": (-0.10, 0.0, 0.0)},
            "Head": {"rot": (-0.12, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.55, 0.0, 0.0)},
            "Leg_R": {"rot": (0.35, 0.0, 0.0)},
            "Arm_L": {"rot": (-1.25, 0.0, -0.35)},
            "Arm_R": {"rot": (-1.25, 0.0, 0.35)},
        }),
        (15, {
            "Pelvis": {"loc": (0.0, 0.04, 0.0)},
            "Torso": {"rot": (-0.06, 0.0, 0.0)},
            "Head": {"rot": (-0.08, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.45, 0.0, 0.0)},
            "Leg_R": {"rot": (0.28, 0.0, 0.0)},
            "Arm_L": {"rot": (-1.10, 0.0, -0.45)},
            "Arm_R": {"rot": (-1.10, 0.0, 0.45)},
        }),
    ])

    # 4. Fall (25 frames, airborne balance loop)
    _author_action(arm, "Fall", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.12, 0.0, 0.0)},
            "Head": {"rot": (0.08, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.30, 0.0, -0.12)},
            "Leg_R": {"rot": (0.25, 0.0, 0.12)},
            "Arm_L": {"rot": (-0.45, 0.0, -0.85)},
            "Arm_R": {"rot": (-0.45, 0.0, 0.85)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, 0.03, 0.0)},
            "Torso": {"rot": (0.16, 0.0, 0.0)},
            "Head": {"rot": (0.10, 0.0, 0.0)},
            "Leg_L": {"rot": (0.20, 0.0, -0.14)},
            "Leg_R": {"rot": (-0.28, 0.0, 0.14)},
            "Arm_L": {"rot": (-0.65, 0.0, -1.05)},
            "Arm_R": {"rot": (-0.65, 0.0, 1.05)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.12, 0.0, 0.0)},
            "Head": {"rot": (0.08, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.30, 0.0, -0.12)},
            "Leg_R": {"rot": (0.25, 0.0, 0.12)},
            "Arm_L": {"rot": (-0.45, 0.0, -0.85)},
            "Arm_R": {"rot": (-0.45, 0.0, 0.85)},
        }),
    ])

    # 5. Celebrate (31 frames, victory / pickup cheer)
    _author_action(arm, "Celebrate", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, -0.10)},
            "Arm_R": {"rot": (0.0, 0.0, 0.10)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
        }),
        (10, {
            "Pelvis": {"loc": (0.0, 0.14, 0.0), "rot": (0.0, 0.15, 0.0)},
            "Torso": {"rot": (-0.12, 0.0, 0.0)},
            "Head": {"rot": (-0.18, 0.0, 0.0)},
            "Arm_L": {"rot": (-2.4, 0.0, -0.35)},
            "Arm_R": {"rot": (-2.4, 0.0, 0.35)},
            "Leg_L": {"rot": (-0.25, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.25, 0.0, 0.0)},
        }),
        (20, {
            "Pelvis": {"loc": (0.0, 0.08, 0.0), "rot": (0.0, -0.15, 0.0)},
            "Torso": {"rot": (-0.08, 0.0, 0.0)},
            "Head": {"rot": (-0.12, 0.0, 0.0)},
            "Arm_L": {"rot": (-2.2, 0.0, -0.55)},
            "Arm_R": {"rot": (-2.2, 0.0, 0.55)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
        }),
        (31, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, -0.10)},
            "Arm_R": {"rot": (0.0, 0.0, 0.10)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
        }),
    ])

    _reset_pose(arm)
    bpy.ops.object.mode_set(mode="OBJECT")

    export_asset("player")


def build_pine_tree():
    clear_scene()
    root = create_collection_root("PineTreeRoot")

    bark_mat = make_material("BarkBrown", (0.36, 0.21, 0.11), roughness=0.92)
    leaf_dark = make_material("PineDark", (0.12, 0.36, 0.16), roughness=0.82)
    leaf_mid = make_material("PineMid", (0.16, 0.45, 0.20), roughness=0.80)

    # Trunk with flared base at z = 0
    bpy.ops.mesh.primitive_cone_add(
        vertices=9, radius1=0.38, radius2=0.18, depth=2.0, location=(0.0, 0.0, 1.0)
    )
    trunk = bpy.context.active_object
    trunk.name = "Trunk"
    assign_material(trunk, bark_mat)
    set_flat_shading(trunk)
    parent_to(trunk, root)

    # 3 layered foliage tiers
    tiers = [
        (1.45, 2.0, 2.2, 0.0, leaf_dark),
        (1.12, 1.75, 3.25, 0.35, leaf_mid),
        (0.75, 1.45, 4.2, 0.7, leaf_dark),
    ]
    for idx, (radius, height, z_pos, rot_z, mat) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(
            vertices=9, radius1=radius, radius2=0.06, depth=height, location=(0.0, 0.0, z_pos)
        )
        cone = bpy.context.active_object
        cone.name = f"Foliage_{idx}"
        cone.rotation_euler = (0.0, 0.0, rot_z)
        assign_material(cone, mat)
        set_flat_shading(cone)
        parent_to(cone, root)

    export_asset("pine_tree")


def build_rock():
    clear_scene()
    root = create_collection_root("RockRoot")

    rock_mat = make_material("StoneGrey", (0.42, 0.46, 0.50), roughness=0.92)
    moss_mat = make_material("MossAccent", (0.24, 0.44, 0.20), roughness=0.88)

    # Main faceted boulder
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.95, location=(0.0, 0.0, 0.52))
    main_rock = bpy.context.active_object
    main_rock.name = "BoulderMain"
    main_rock.scale = (1.15, 0.95, 0.68)
    bpy.ops.object.transform_apply(scale=True)

    # Slightly perturb vertices for organic low-poly look and clamp bottom to z >= 0
    bm = bmesh.new()
    bm.from_mesh(main_rock.data)
    for i, v in enumerate(bm.verts):
        offset = 0.08 * math.sin(i * 2.1)
        v.co.x += offset
        v.co.y += 0.07 * math.cos(i * 1.7)
        if v.co.z + 0.52 < 0.0:
            v.co.z = -0.52
    bm.to_mesh(main_rock.data)
    bm.free()

    assign_material(main_rock, rock_mat)
    set_flat_shading(main_rock)
    parent_to(main_rock, root)

    # Secondary smaller rock beside it
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.45, location=(0.62, 0.25, 0.24))
    small_rock = bpy.context.active_object
    small_rock.name = "BoulderSide"
    small_rock.scale = (1.0, 0.85, 0.65)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(small_rock, moss_mat)
    set_flat_shading(small_rock)
    parent_to(small_rock, root)

    export_asset("rock")


def build_orb():
    clear_scene()
    root = create_collection_root("OrbRoot")

    core_mat = make_material(
        "OrbCoreGold",
        (1.0, 0.82, 0.18),
        roughness=0.18,
        metallic=0.35,
        emission=(1.0, 0.72, 0.10),
        emission_strength=0.65,
    )
    ring_mat = make_material(
        "OrbRingCyan",
        (0.22, 0.85, 0.95),
        roughness=0.25,
        metallic=0.6,
        emission=(0.15, 0.75, 0.92),
        emission_strength=0.35,
    )

    # Crystal octahedron core centered at origin (Collectible.js positions it at baseY)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.38, location=(0.0, 0.0, 0.0))
    core = bpy.context.active_object
    core.name = "CrystalCore"
    core.scale = (0.85, 0.85, 1.25)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(core, core_mat)
    set_flat_shading(core)
    parent_to(core, root)

    # Halo ring around core
    bpy.ops.mesh.primitive_torus_add(
        major_segments=24,
        minor_segments=10,
        major_radius=0.52,
        minor_radius=0.045,
        location=(0.0, 0.0, 0.0),
    )
    ring = bpy.context.active_object
    ring.name = "OrbitRing"
    ring.rotation_euler = (0.45, 0.25, 0.0)
    assign_material(ring, ring_mat)
    set_smooth_shading(ring)
    parent_to(ring, root)

    export_asset("orb")


def build_rifle():
    """M416-style assault rifle oriented +Y forward (maps to -Z in glTF)."""
    clear_scene()
    root = create_collection_root("RifleRoot")

    metal_dark = make_material("GunMetalDark", (0.12, 0.13, 0.15), roughness=0.38, metallic=0.75)
    body_tan = make_material("RifleBodyTan", (0.48, 0.42, 0.31), roughness=0.55, metallic=0.15)
    grip_black = make_material("GripBlack", (0.08, 0.08, 0.09), roughness=0.8)
    sight_lens = make_material(
        "HoloLens",
        (0.95, 0.25, 0.2),
        roughness=0.15,
        emission=(0.95, 0.2, 0.15),
        emission_strength=0.6,
    )

    parts = [
        ("Receiver", (0.0, 0.08, 0.02), (0.06, 0.30, 0.08), body_tan),
        ("Handguard", (0.0, 0.34, 0.03), (0.055, 0.24, 0.065), body_tan),
        ("Stock", (0.0, -0.20, 0.01), (0.05, 0.26, 0.09), body_tan),
        ("Grip", (0.0, -0.02, -0.07), (0.04, 0.06, 0.13), grip_black),
        ("Magazine", (0.0, 0.12, -0.10), (0.035, 0.07, 0.16), metal_dark),
        ("HoloBase", (0.0, 0.06, 0.08), (0.04, 0.07, 0.035), metal_dark),
        ("HoloReticle", (0.0, 0.06, 0.09), (0.02, 0.01, 0.02), sight_lens),
    ]
    for name, loc, scale, mat in parts:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)

    # Barrel extending forward along +Y
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.014, depth=0.34, location=(0.0, 0.56, 0.03), rotation=(math.pi / 2, 0.0, 0.0)
    )
    barrel = bpy.context.active_object
    barrel.name = "Barrel"
    assign_material(barrel, metal_dark)
    set_smooth_shading(barrel)
    parent_to(barrel, root)

    export_asset("rifle")


def build_pistol():
    """P92-style sidearm pistol oriented +Y forward (maps to -Z in glTF)."""
    clear_scene()
    root = create_collection_root("PistolRoot")

    metal_dark = make_material("PistolMetal", (0.14, 0.15, 0.18), roughness=0.35, metallic=0.8)
    grip_black = make_material("PistolGrip", (0.08, 0.08, 0.10), roughness=0.82)

    parts = [
        ("Slide", (0.0, 0.08, 0.04), (0.04, 0.24, 0.05), metal_dark),
        ("Frame", (0.0, 0.06, 0.005), (0.036, 0.20, 0.03), metal_dark),
        ("Grip", (0.0, -0.01, -0.06), (0.034, 0.055, 0.11), grip_black),
    ]
    for name, loc, scale, mat in parts:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.011, depth=0.08, location=(0.0, 0.22, 0.04), rotation=(math.pi / 2, 0.0, 0.0)
    )
    muzzle = bpy.context.active_object
    muzzle.name = "Muzzle"
    assign_material(muzzle, metal_dark)
    set_smooth_shading(muzzle)
    parent_to(muzzle, root)

    export_asset("pistol")


def build_store_house():
    """Stylized WildLand supply store house oriented +Y front (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("StoreHouseRoot")

    floor_mat = make_material("ShopFloor", (0.36, 0.38, 0.42), roughness=0.9)
    wall_mat = make_material("ShopWall", (0.86, 0.78, 0.64), roughness=0.82)
    wood_mat = make_material("ShopWood", (0.44, 0.25, 0.13), roughness=0.85)
    roof_mat = make_material("ShopRoof", (0.16, 0.44, 0.32), roughness=0.72)
    awning_a = make_material("AwningGreen", (0.14, 0.62, 0.34), roughness=0.65)
    awning_b = make_material("AwningCream", (0.95, 0.92, 0.84), roughness=0.65)
    sign_mat = make_material(
        "ShopSign",
        (0.98, 0.80, 0.20),
        roughness=0.25,
        emission=(0.98, 0.75, 0.15),
        emission_strength=0.75,
    )
    window_mat = make_material("ShopInterior", (0.12, 0.16, 0.22), roughness=0.5)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    # Porch & base
    add_box("BaseDeck", (0.0, 0.2, 0.08), (4.8, 4.2, 0.16), floor_mat)
    # Main cabin walls (back, left, right, lower front, upper front)
    add_box("WallBack", (0.0, -1.45, 1.35), (4.2, 0.28, 2.4), wall_mat)
    add_box("WallLeft", (-1.96, 0.0, 1.35), (0.28, 3.18, 2.4), wall_mat)
    add_box("WallRight", (1.96, 0.0, 1.35), (0.28, 3.18, 2.4), wall_mat)
    add_box("WallFrontLow", (0.0, 1.45, 0.62), (3.64, 0.28, 0.92), wall_mat)
    add_box("WallFrontTop", (0.0, 1.45, 2.25), (3.64, 0.28, 0.6), wall_mat)
    add_box("ShopWindowBackdrop", (0.0, 1.28, 1.45), (3.4, 0.1, 1.1), window_mat)

    # Front service counter & posts
    add_box("ServiceCounter", (0.0, 1.62, 1.08), (3.6, 0.56, 0.14), wood_mat)
    add_box("PostLeft", (-1.95, 2.05, 1.25), (0.18, 0.18, 2.3), wood_mat)
    add_box("PostRight", (1.95, 2.05, 1.25), (0.18, 0.18, 2.3), wood_mat)

    # Striped front awning
    for idx in range(6):
        x_pos = -1.65 + idx * 0.66
        stripe = add_box(
            f"AwningStripe_{idx}",
            (x_pos, 1.92, 2.15),
            (0.64, 1.05, 0.1),
            awning_a if idx % 2 == 0 else awning_b,
        )
        stripe.rotation_euler = (-0.28, 0.0, 0.0)
        bpy.ops.object.transform_apply(rotation=True)

    # Pitched roof + sign
    bpy.ops.mesh.primitive_cone_add(
        vertices=4, radius1=3.35, radius2=0.1, depth=1.35, location=(0.0, 0.0, 3.22), rotation=(0.0, 0.0, math.pi / 4)
    )
    roof = bpy.context.active_object
    roof.name = "Roof"
    roof.scale = (1.05, 0.92, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(roof, roof_mat)
    set_flat_shading(roof)
    parent_to(roof, root)

    add_box("SignBoard", (0.0, 1.66, 2.72), (2.3, 0.16, 0.52), wood_mat)
    add_box("SignGlow", (0.0, 1.75, 2.72), (2.05, 0.06, 0.34), sign_mat)

    export_asset("store_house")


def build_vehicle():
    """PUBG-style off-road buggy oriented +Y forward (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("VehicleRoot")

    body_mat = make_material("BuggyOlive", (0.28, 0.36, 0.22), roughness=0.5, metallic=0.2)
    cage_mat = make_material("RollCageDark", (0.12, 0.14, 0.16), roughness=0.45, metallic=0.7)
    tire_mat = make_material("TireRubber", (0.07, 0.07, 0.08), roughness=0.9)
    rim_mat = make_material("WheelRim", (0.55, 0.58, 0.62), roughness=0.35, metallic=0.8)
    seat_mat = make_material("SeatTan", (0.48, 0.32, 0.18), roughness=0.8)
    light_mat = make_material(
        "Headlight",
        (1.0, 0.95, 0.72),
        roughness=0.15,
        emission=(1.0, 0.92, 0.65),
        emission_strength=1.2,
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    # Chassis, hood, rear deck, seat
    add_box("Chassis", (0.0, 0.0, 0.48), (1.42, 3.05, 0.38), body_mat)
    add_box("Hood", (0.0, 1.08, 0.72), (1.28, 0.92, 0.22), body_mat, rot=(-0.14, 0.0, 0.0))
    add_box("RearFrame", (0.0, -1.05, 0.78), (1.32, 0.85, 0.32), body_mat)
    add_box("BumperFront", (0.0, 1.60, 0.45), (1.46, 0.18, 0.20), cage_mat)
    add_box("Seat", (0.0, -0.15, 0.78), (0.85, 0.55, 0.42), seat_mat)

    # Roll cage pillars & roof bar
    for side in (-1, 1):
        add_box(f"PillarFront_{side}", (side * 0.60, 0.52, 1.12), (0.08, 0.08, 0.92), cage_mat, rot=(-0.22, 0.0, 0.0))
        add_box(f"PillarRear_{side}", (side * 0.60, -0.78, 1.14), (0.08, 0.08, 0.90), cage_mat, rot=(0.15, 0.0, 0.0))
        add_box(f"RoofRail_{side}", (side * 0.60, -0.12, 1.54), (0.08, 1.25, 0.08), cage_mat)
    add_box("RoofCrossFront", (0.0, 0.44, 1.54), (1.26, 0.08, 0.08), cage_mat)
    add_box("RoofCrossRear", (0.0, -0.68, 1.54), (1.26, 0.08, 0.08), cage_mat)

    # Headlights on +Y front
    for side in (-1, 1):
        add_box(f"Headlight_{side}", (side * 0.46, 1.54, 0.66), (0.22, 0.06, 0.14), light_mat)

    # 4 chunky wheels (axis along X)
    wheel_spots = [
        ("FL", -0.84, 1.02),
        ("FR", 0.84, 1.02),
        ("RL", -0.84, -1.02),
        ("RR", 0.84, -1.02),
    ]
    for label, wx, wy in wheel_spots:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.40, depth=0.30, location=(wx, wy, 0.40), rotation=(0.0, math.pi / 2, 0.0)
        )
        tire = bpy.context.active_object
        tire.name = f"Tire_{label}"
        assign_material(tire, tire_mat)
        set_smooth_shading(tire)
        parent_to(tire, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.22, depth=0.32, location=(wx, wy, 0.40), rotation=(0.0, math.pi / 2, 0.0)
        )
        rim = bpy.context.active_object
        rim.name = f"Rim_{label}"
        assign_material(rim, rim_mat)
        set_smooth_shading(rim)
        parent_to(rim, root)

    export_asset("vehicle")


def build_tank():
    """Heavy armored battle tank with rotatable TankTurret oriented +Y forward (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("TankRoot")

    armor_green = make_material("TankArmor", (0.24, 0.30, 0.19), roughness=0.58, metallic=0.25)
    armor_dark = make_material("TankTrim", (0.13, 0.15, 0.13), roughness=0.50, metallic=0.55)
    tread_mat = make_material("TankTreads", (0.07, 0.07, 0.08), roughness=0.92)
    barrel_mat = make_material("TankBarrel", (0.18, 0.21, 0.17), roughness=0.38, metallic=0.72)
    accent_mat = make_material("TankStripe", (0.78, 0.56, 0.14), roughness=0.45)
    light_mat = make_material(
        "TankHeadlight",
        (1.0, 0.94, 0.7),
        roughness=0.15,
        emission=(1.0, 0.9, 0.6),
        emission_strength=1.1,
    )

    def add_box(name, loc, scale, mat, parent_obj, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, parent_obj)
        return obj

    # Armored Hull & Front Glacis
    add_box("HullMain", (0.0, 0.0, 0.68), (1.92, 3.85, 0.72), armor_green, root)
    add_box("HullGlacis", (0.0, 1.85, 0.68), (1.85, 0.75, 0.45), armor_dark, root, rot=(0.45, 0.0, 0.0))
    add_box("EngineDeck", (0.0, -1.45, 1.06), (1.62, 0.92, 0.12), armor_dark, root)

    # Left & Right Armored Side Skirts + Treads + Road Wheels
    for side in (-1, 1):
        add_box(f"SideSkirt_{side}", (side * 1.18, 0.0, 0.62), (0.34, 4.05, 0.54), armor_green, root)
        add_box(f"TrackBelt_{side}", (side * 1.15, 0.0, 0.36), (0.48, 3.95, 0.68), tread_mat, root)

        for wy in (-1.45, -0.72, 0.0, 0.72, 1.45):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=14,
                radius=0.30,
                depth=0.52,
                location=(side * 1.15, wy, 0.32),
                rotation=(0.0, math.pi / 2, 0.0),
            )
            wheel = bpy.context.active_object
            wheel.name = f"RoadWheel_{side}_{wy:.2f}"
            assign_material(wheel, armor_dark)
            set_smooth_shading(wheel)
            parent_to(wheel, root)

        add_box(f"Headlight_{side}", (side * 0.68, 1.98, 0.86), (0.22, 0.08, 0.14), light_mat, root)

    # Rotatable Turret Pivot (at ground/hull center so child world heights stay exact)
    turret_pivot = bpy.data.objects.new("TankTurret", None)
    turret_pivot.location = (0.0, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(turret_pivot)
    turret_pivot.parent = root

    add_box("TurretMain", (0.0, 0.12, 1.42), (1.58, 1.95, 0.62), armor_green, turret_pivot)
    add_box("TurretCheek", (0.0, 1.08, 1.40), (1.28, 0.45, 0.50), armor_dark, turret_pivot, rot=(0.25, 0.0, 0.0))
    add_box("TurretBustle", (0.0, -0.95, 1.45), (1.24, 0.68, 0.52), armor_dark, turret_pivot)
    add_box("TurretStripe", (0.0, 0.12, 1.74), (1.20, 0.25, 0.04), accent_mat, turret_pivot)

    # Commander Cupola
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.28, depth=0.22, location=(-0.38, -0.18, 1.82)
    )
    cupola = bpy.context.active_object
    cupola.name = "CommanderCupola"
    assign_material(cupola, armor_dark)
    set_flat_shading(cupola)
    parent_to(cupola, turret_pivot)

    # Main 120mm Cannon Barrel + Muzzle Brake extending +Y (-Z in glTF)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14,
        radius=0.10,
        depth=2.25,
        location=(0.0, 2.20, 1.42),
        rotation=(math.pi / 2, 0.0, 0.0),
    )
    barrel = bpy.context.active_object
    barrel.name = "CannonBarrel"
    assign_material(barrel, barrel_mat)
    set_smooth_shading(barrel)
    parent_to(barrel, turret_pivot)

    add_box("MuzzleBrake", (0.0, 3.35, 1.42), (0.28, 0.26, 0.24), armor_dark, turret_pivot)

    muzzle_marker = bpy.data.objects.new("TankMuzzle", None)
    muzzle_marker.location = (0.0, 3.55, 1.42)
    bpy.context.scene.collection.objects.link(muzzle_marker)
    muzzle_marker.parent = turret_pivot

    export_asset("tank")


def build_water_pool():
    """Deep recessed oasis water pool with white beach sand apron, layered stones, underwater rocks, and clear water."""
    clear_scene()
    root = create_collection_root("WaterPoolRoot")

    white_sand_mat = make_material("WhiteBeachSand", (0.95, 0.92, 0.82), roughness=0.94)
    wet_sand_mat = make_material("WetPoolWallSand", (0.68, 0.66, 0.56), roughness=0.88)
    deep_floor_mat = make_material("DeepPoolFloor", (0.48, 0.68, 0.70), roughness=0.88)
    stone_light = make_material("RimStoneLight", (0.56, 0.58, 0.60), roughness=0.88)
    stone_dark = make_material("RimStoneDark", (0.36, 0.39, 0.42), roughness=0.90)
    stone_moss = make_material("RimMossStone", (0.30, 0.45, 0.28), roughness=0.88)
    wood_mat = make_material("DockWood", (0.48, 0.30, 0.15), roughness=0.84)
    lily_mat = make_material("LilyGreen", (0.16, 0.58, 0.22), roughness=0.65)
    lotus_mat = make_material("LotusPink", (0.98, 0.55, 0.72), roughness=0.45)
    reed_mat = make_material("ReedGreen", (0.20, 0.48, 0.18), roughness=0.8)

    water_mat = make_material(
        "WaterSurfaceMat",
        (0.05, 0.68, 0.90),
        roughness=0.05,
        metallic=0.10,
        emission=(0.03, 0.24, 0.36),
        emission_strength=0.15,
    )
    bsdf = water_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 0.62
    if hasattr(water_mat, "blend_method"):
        water_mat.blend_method = "BLEND"

    def make_oval_ring(name, inner_rx, inner_ry, inner_z, outer_rx, outer_ry, outer_z, mat, segs=36):
        bm = bmesh.new()
        inner_verts = []
        outer_verts = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            inner_verts.append(bm.verts.new((ca * inner_rx, sa * inner_ry, inner_z)))
            outer_verts.append(bm.verts.new((ca * outer_rx, sa * outer_ry, outer_z)))
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((inner_verts[i], outer_verts[i], outer_verts[j], inner_verts[j]))
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        assign_material(obj, mat)
        set_smooth_shading(obj)
        parent_to(obj, root)
        return obj

    # 1. White beach sand surrounding the pool (tapers from rim at z=0.08 down to grass at z=0.015)
    make_oval_ring("WhiteSandBeach", 4.65, 3.65, 0.08, 7.10, 6.10, 0.015, white_sand_mat)

    # 2. Deep recessed underwater basin walls (-1.15m deep!) + deep floor
    make_oval_ring("PoolBasinWalls", 3.05, 2.25, -1.15, 4.70, 3.70, 0.08, wet_sand_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=1.0, depth=0.08, location=(0.0, 0.0, -1.16))
    floor = bpy.context.active_object
    floor.name = "DeepPoolFloor"
    floor.scale = (3.15, 2.35, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(floor, deep_floor_mat)
    parent_to(floor, root)

    # 3. Crystal-clear translucent WaterSurface stored inside the recessed basin at z = -0.06m
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=28, y_subdivisions=28, size=1.0, location=(0.0, 0.0, -0.06))
    water = bpy.context.active_object
    water.name = "WaterSurface"
    bm = bmesh.new()
    bm.from_mesh(water.data)
    for v in bm.verts:
        vx = v.co.x * 2.0
        vy = v.co.y * 2.0
        r = math.hypot(vx, vy)
        if r > 1.0:
            vx /= r
            vy /= r
        v.co.x = vx * 4.58
        v.co.y = vy * 3.58
    bm.to_mesh(water.data)
    bm.free()
    assign_material(water, water_mat)
    set_smooth_shading(water)
    parent_to(water, root)

    # 4. Two layered rings of natural stones around the pool rim
    stone_mats = (stone_light, stone_dark, stone_moss)
    for i in range(32):
        angle = (i / 32) * math.pi * 2.0
        if abs(math.cos(angle) + 1.0) < 0.08 and abs(math.sin(angle)) < 0.24:
            continue
        rx = math.cos(angle) * (4.78 + 0.16 * math.sin(i * 2.3))
        ry = math.sin(angle) * (3.78 + 0.14 * math.cos(i * 1.7))
        rad = 0.44 + 0.22 * abs(math.sin(i * 1.6))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rad, location=(rx, ry, 0.14))
        st = bpy.context.active_object
        st.name = f"RimBoulder_{i}"
        st.scale = (1.2, 0.95, 0.56)
        st.rotation_euler = (0.14 * math.sin(i), 0.12 * math.cos(i), angle)
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(st, stone_mats[i % 3])
        set_flat_shading(st)
        parent_to(st, root)

    for i in range(28):
        angle = ((i + 0.5) / 28) * math.pi * 2.0
        if abs(math.cos(angle) + 1.0) < 0.12 and abs(math.sin(angle)) < 0.26:
            continue
        rx = math.cos(angle) * 5.28
        ry = math.sin(angle) * 4.28
        rad = 0.24 + 0.10 * abs(math.cos(i * 2.1))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rad, location=(rx, ry, 0.09))
        pebble = bpy.context.active_object
        pebble.name = f"ShorePebble_{i}"
        pebble.scale = (1.15, 0.9, 0.5)
        pebble.rotation_euler = (0.1, 0.2, angle + 0.4)
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(pebble, stone_mats[(i + 1) % 3])
        set_flat_shading(pebble)
        parent_to(pebble, root)

    # 5. Underwater stones visible through the clear deep water
    for idx, (ux, uy, uz, urad) in enumerate((
        (1.3, 0.7, -1.06, 0.42),
        (-1.5, -0.9, -1.05, 0.36),
        (0.2, -1.3, -1.08, 0.30),
        (-0.8, 1.4, -1.04, 0.34),
        (2.4, -0.5, -0.78, 0.35),
        (-2.3, 0.8, -0.74, 0.32),
    )):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=urad, location=(ux, uy, uz))
        ust = bpy.context.active_object
        ust.name = f"UnderwaterStone_{idx}"
        ust.scale = (1.2, 1.0, 0.58)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(ust, stone_dark if idx % 2 == 0 else stone_moss)
        set_flat_shading(ust)
        parent_to(ust, root)

    # 6. Wooden stepping dock on -X shore (facing spawn)
    for px, py in ((-5.1, -0.55), (-5.1, 0.55), (-3.7, -0.55), (-3.7, 0.55)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.09, depth=0.65, location=(px, py, -0.10))
        post = bpy.context.active_object
        post.name = f"DockPost_{px}_{py}"
        assign_material(post, wood_mat)
        parent_to(post, root)

    for idx in range(5):
        plank_x = -5.25 + idx * 0.42
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(plank_x, 0.0, 0.16))
        plank = bpy.context.active_object
        plank.name = f"DockPlank_{idx}"
        plank.scale = (0.36, 1.45, 0.07)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(plank, wood_mat)
        parent_to(plank, root)

    # 7. Floating lily pads & lotus blossoms on the water at z = -0.04
    lily_spots = [(1.4, 1.1, 0.42, True), (-1.2, -1.3, 0.36, True), (2.2, -0.9, 0.40, False)]
    for idx, (lx, ly, lrad, has_flower) in enumerate(lily_spots):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=lrad, depth=0.03, location=(lx, ly, -0.04))
        pad = bpy.context.active_object
        pad.name = f"LilyPad_{idx}"
        assign_material(pad, lily_mat)
        parent_to(pad, root)

        if has_flower:
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.14, location=(lx, ly, 0.03))
            flower = bpy.context.active_object
            flower.name = f"Lotus_{idx}"
            flower.scale = (1.0, 1.0, 0.65)
            bpy.ops.object.transform_apply(scale=True)
            assign_material(flower, lotus_mat)
            set_flat_shading(flower)
            parent_to(flower, root)

    # 8. Shoreline reeds on +X bank
    for idx, (rx, ry, h) in enumerate(((5.0, 1.8, 1.15), (5.2, 1.45, 0.95), (4.9, -1.9, 1.1))):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.04, depth=h, location=(rx, ry, h * 0.5 + 0.05))
        reed = bpy.context.active_object
        reed.name = f"Reed_{idx}"
        reed.rotation_euler = (0.08 * (idx - 1), -0.06, 0.0)
        assign_material(reed, reed_mat)
        parent_to(reed, root)

    export_asset("water_pool")


def build_zombie():
    """Rigged zombie with Walk, Attack, Idle, and Death NLA animations (+Y forward -> -Z in glTF)."""
    clear_scene()
    bpy.context.scene.render.fps = 30

    skin_mat = make_material("ZombieSkin", (0.38, 0.56, 0.30), roughness=0.75)
    shirt_mat = make_material("ZombieShirt", (0.24, 0.22, 0.28), roughness=0.88)
    pants_mat = make_material("ZombiePants", (0.16, 0.18, 0.22), roughness=0.9)
    eye_mat = make_material(
        "ZombieEyes",
        (0.95, 0.18, 0.14),
        roughness=0.2,
        emission=(0.95, 0.15, 0.10),
        emission_strength=1.2,
    )

    bpy.ops.object.armature_add(enter_editmode=True, location=(0.0, 0.0, 0.0))
    arm = bpy.context.active_object
    arm.name = "ZombieRig"
    edit_bones = arm.data.edit_bones
    edit_bones.remove(edit_bones[0])

    def add_bone(b_name, head, tail, parent=None):
        bone = edit_bones.new(b_name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        bone.roll = 0.0
        if parent:
            bone.parent = parent
        return bone

    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.56), (0.0, 0.0, 0.72))
    b_torso = add_bone("Torso", (0.0, 0.0, 0.72), (0.0, 0.0, 1.14), b_pelvis)
    add_bone("Head", (0.0, 0.0, 1.14), (0.0, 0.0, 1.60), b_torso)
    add_bone("Arm_L", (-0.37, 0.0, 1.06), (-0.40, 0.0, 0.62), b_torso)
    add_bone("Arm_R", (0.37, 0.0, 1.06), (0.40, 0.0, 0.62), b_torso)
    add_bone("Leg_L", (-0.17, 0.0, 0.56), (-0.17, 0.0, 0.04), b_pelvis)
    add_bone("Leg_R", (0.17, 0.0, 0.56), (0.17, 0.0, 0.04), b_pelvis)

    bpy.ops.object.mode_set(mode="OBJECT")

    for side_label, side in (("L", -1), ("R", 1)):
        leg_bone = f"Leg_{side_label}"
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 0.17, 0.02, 0.11))
        foot = bpy.context.active_object
        foot.name = f"ZFoot_{side_label}"
        foot.scale = (0.17, 0.27, 0.20)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(foot, pants_mat)
        _attach_to_bone(foot, arm, leg_bone)

        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.095, depth=0.38, location=(side * 0.17, 0.0, 0.39))
        leg = bpy.context.active_object
        leg.name = f"ZLeg_{side_label}"
        assign_material(leg, pants_mat)
        set_flat_shading(leg)
        _attach_to_bone(leg, arm, leg_bone)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.86))
    torso = bpy.context.active_object
    torso.name = "ZTorso"
    torso.scale = (0.56, 0.36, 0.54)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(torso, shirt_mat)
    _attach_to_bone(torso, arm, "Torso")

    for side_label, side in (("L", -1), ("R", 1)):
        arm_bone = f"Arm_{side_label}"
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.08, depth=0.46, location=(side * 0.39, 0.0, 0.84))
        arm_mesh = bpy.context.active_object
        arm_mesh.name = f"ZArm_{side_label}"
        assign_material(arm_mesh, skin_mat)
        _attach_to_bone(arm_mesh, arm, arm_bone)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 1.38))
    head = bpy.context.active_object
    head.name = "ZHead"
    head.scale = (0.44, 0.42, 0.44)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(head, skin_mat)
    _attach_to_bone(head, arm, "Head")

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 0.10, 0.21, 1.42))
        eye = bpy.context.active_object
        eye.name = f"ZEye_{side}"
        eye.scale = (0.07, 0.04, 0.06)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(eye, eye_mat)
        _attach_to_bone(eye, arm, "Head")

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    arm.animation_data_create()

    # Idle
    _author_action(arm, "Idle", [
        (1, {"Torso": {"rot": (0.12, 0.0, 0.06)}, "Head": {"rot": (0.08, 0.0, -0.14)}, "Arm_L": {"rot": (-1.15, 0.0, -0.08)}, "Arm_R": {"rot": (-1.05, 0.0, 0.08)}}),
        (24, {"Torso": {"rot": (0.18, 0.0, -0.06)}, "Head": {"rot": (0.14, 0.0, 0.12)}, "Arm_L": {"rot": (-1.28, 0.0, -0.10)}, "Arm_R": {"rot": (-1.18, 0.0, 0.10)}}),
        (48, {"Torso": {"rot": (0.12, 0.0, 0.06)}, "Head": {"rot": (0.08, 0.0, -0.14)}, "Arm_L": {"rot": (-1.15, 0.0, -0.08)}, "Arm_R": {"rot": (-1.05, 0.0, 0.08)}}),
    ])

    # Zombie shambling Walk (arms raised forward!)
    _author_action(arm, "Walk", [
        (1, {"Pelvis": {"loc": (0.0, -0.03, 0.0)}, "Torso": {"rot": (0.20, 0.0, 0.08)}, "Head": {"rot": (-0.08, 0.0, -0.12)}, "Leg_L": {"rot": (-0.52, 0.0, 0.0)}, "Leg_R": {"rot": (0.52, 0.0, 0.0)}, "Arm_L": {"rot": (-1.45, 0.0, -0.06)}, "Arm_R": {"rot": (-1.25, 0.0, 0.06)}}),
        (14, {"Pelvis": {"loc": (0.0, 0.04, 0.0)}, "Torso": {"rot": (0.22, 0.0, -0.08)}, "Head": {"rot": (-0.04, 0.0, 0.12)}, "Leg_L": {"rot": (0.52, 0.0, 0.0)}, "Leg_R": {"rot": (-0.52, 0.0, 0.0)}, "Arm_L": {"rot": (-1.25, 0.0, -0.06)}, "Arm_R": {"rot": (-1.45, 0.0, 0.06)}}),
        (28, {"Pelvis": {"loc": (0.0, -0.03, 0.0)}, "Torso": {"rot": (0.20, 0.0, 0.08)}, "Head": {"rot": (-0.08, 0.0, -0.12)}, "Leg_L": {"rot": (-0.52, 0.0, 0.0)}, "Leg_R": {"rot": (0.52, 0.0, 0.0)}, "Arm_L": {"rot": (-1.45, 0.0, -0.06)}, "Arm_R": {"rot": (-1.25, 0.0, 0.06)}}),
    ])

    # Attack lunge
    _author_action(arm, "Attack", [
        (1, {"Torso": {"rot": (-0.18, 0.0, 0.0)}, "Arm_L": {"rot": (-2.1, 0.0, -0.2)}, "Arm_R": {"rot": (-2.1, 0.0, 0.2)}}),
        (8, {"Torso": {"rot": (0.38, 0.0, 0.0)}, "Arm_L": {"rot": (-0.75, 0.0, -0.08)}, "Arm_R": {"rot": (-0.75, 0.0, 0.08)}}),
        (16, {"Torso": {"rot": (0.16, 0.0, 0.0)}, "Arm_L": {"rot": (-1.35, 0.0, -0.1)}, "Arm_R": {"rot": (-1.35, 0.0, 0.1)}}),
    ])

    # Death collapse backward onto ground
    _author_action(arm, "Death", [
        (1, {"Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (-1.2, 0.0, -0.2)}, "Arm_R": {"rot": (-1.2, 0.0, 0.2)}}),
        (10, {"Pelvis": {"loc": (0.0, -0.22, -0.15), "rot": (-0.78, 0.0, 0.1)}, "Arm_L": {"rot": (-0.4, 0.0, -0.5)}, "Arm_R": {"rot": (-0.4, 0.0, 0.5)}}),
        (20, {"Pelvis": {"loc": (0.0, -0.45, -0.42), "rot": (-1.52, 0.0, 0.14)}, "Arm_L": {"rot": (0.2, 0.0, -0.65)}, "Arm_R": {"rot": (0.2, 0.0, 0.65)}}),
    ])

    _reset_pose(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    export_asset("zombie")


def build_axe():
    """Low-poly woodcutter axe oriented +Y forward (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("AxeRoot")

    wood_mat = make_material("AxeHandle", (0.48, 0.28, 0.14), roughness=0.82)
    steel_mat = make_material("AxeBlade", (0.68, 0.72, 0.78), roughness=0.28, metallic=0.85)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8, radius=0.028, depth=0.72, location=(0.0, 0.22, 0.06), rotation=(math.pi * 0.36, 0.0, 0.0)
    )
    handle = bpy.context.active_object
    handle.name = "AxeHandleMesh"
    assign_material(handle, wood_mat)
    parent_to(handle, root)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.44, 0.22), rotation=(math.pi * 0.36, 0.0, 0.0))
    head = bpy.context.active_object
    head.name = "AxeHead"
    head.scale = (0.05, 0.18, 0.22)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(head, steel_mat)
    parent_to(head, root)

    export_asset("axe")


def build_pickaxe():
    """Low-poly mining pickaxe oriented +Y forward (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("PickaxeRoot")

    wood_mat = make_material("PickHandle", (0.46, 0.26, 0.12), roughness=0.84)
    iron_mat = make_material("PickHead", (0.52, 0.56, 0.64), roughness=0.32, metallic=0.85)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8, radius=0.028, depth=0.74, location=(0.0, 0.22, 0.06), rotation=(math.pi * 0.36, 0.0, 0.0)
    )
    handle = bpy.context.active_object
    handle.name = "PickHandleMesh"
    assign_material(handle, wood_mat)
    parent_to(handle, root)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.45, 0.22), rotation=(math.pi * 0.36, 0.0, 0.0))
    cross = bpy.context.active_object
    cross.name = "PickCrossbar"
    cross.scale = (0.46, 0.06, 0.07)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(cross, iron_mat)
    parent_to(cross, root)

    export_asset("pickaxe")


def build_gold_rock():
    """Dark boulder embedded with glowing golden ore veins."""
    clear_scene()
    root = create_collection_root("GoldRockRoot")

    rock_mat = make_material("GoldBaseStone", (0.28, 0.30, 0.34), roughness=0.9)
    gold_mat = make_material(
        "GoldOreVein",
        (1.0, 0.80, 0.16),
        roughness=0.22,
        metallic=0.85,
        emission=(0.85, 0.58, 0.06),
        emission_strength=0.35,
    )

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.92, location=(0.0, 0.0, 0.52))
    boulder = bpy.context.active_object
    boulder.name = "GoldBoulder"
    boulder.scale = (1.1, 0.95, 0.72)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(boulder, rock_mat)
    set_flat_shading(boulder)
    parent_to(boulder, root)

    for idx, (gx, gy, gz) in enumerate(((0.45, 0.32, 0.65), (-0.38, 0.40, 0.58), (0.12, -0.45, 0.72), (-0.25, -0.22, 0.92))):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.22, location=(gx, gy, gz))
        nugget = bpy.context.active_object
        nugget.name = f"GoldNugget_{idx}"
        nugget.scale = (1.2, 0.85, 0.9)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(nugget, gold_mat)
        set_flat_shading(nugget)
        parent_to(nugget, root)

    export_asset("gold_rock")


def build_tractor():
    """Old-style small vintage farm tractor (+Y forward -> -Z in glTF) with rear TractorHitch."""
    clear_scene()
    root = create_collection_root("TractorRoot")

    paint_red = make_material("TractorRed", (0.76, 0.16, 0.14), roughness=0.45, metallic=0.15)
    chassis_dark = make_material("TractorIron", (0.16, 0.18, 0.20), roughness=0.55, metallic=0.65)
    rim_cream = make_material("TractorRimCream", (0.92, 0.86, 0.70), roughness=0.45)
    tire_black = make_material("TractorTire", (0.07, 0.07, 0.08), roughness=0.92)
    seat_tan = make_material("TractorSeat", (0.45, 0.28, 0.14), roughness=0.8)
    brass_mat = make_material("TractorBrass", (0.85, 0.68, 0.24), roughness=0.3, metallic=0.8)
    light_mat = make_material(
        "TractorLight", (1.0, 0.94, 0.7), roughness=0.15, emission=(1.0, 0.9, 0.6), emission_strength=1.0
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    # Vintage rounded hood, front radiator grille, chassis frame, rear fenders & seat
    add_box("Chassis", (0.0, 0.0, 0.56), (0.76, 2.25, 0.34), chassis_dark)
    add_box("EngineHood", (0.0, 0.42, 0.98), (0.68, 1.38, 0.52), paint_red)
    add_box("RadiatorGrille", (0.0, 1.12, 0.95), (0.62, 0.08, 0.48), rim_cream)
    add_box("Footrest", (0.0, -0.45, 0.66), (1.05, 0.55, 0.08), chassis_dark)
    add_box("SeatBase", (0.0, -0.78, 1.05), (0.52, 0.44, 0.14), seat_tan)
    add_box("SeatBack", (0.0, -0.98, 1.24), (0.48, 0.12, 0.32), seat_tan)

    # Steering column + wheel
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.04, depth=0.62, location=(0.0, -0.35, 1.16), rotation=(-0.45, 0.0, 0.0)
    )
    col = bpy.context.active_object
    col.name = "SteeringColumn"
    assign_material(col, chassis_dark)
    parent_to(col, root)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=16, minor_segments=8, major_radius=0.22, minor_radius=0.03, location=(0.0, -0.48, 1.40), rotation=(-0.45, 0.0, 0.0)
    )
    wheel = bpy.context.active_object
    wheel.name = "SteeringWheel"
    assign_material(wheel, tire_black)
    parent_to(wheel, root)

    # Spokes so steering wheel turning is clearly visible
    for s_idx, s_rot in enumerate(((-0.45, 0.0, 0.0), (-0.45, 0.0, math.pi / 2))):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.48, 1.40), rotation=s_rot)
        spoke = bpy.context.active_object
        spoke.name = f"SteeringSpoke_{s_idx}"
        spoke.scale = (0.40, 0.035, 0.025)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(spoke, chassis_dark)
        parent_to(spoke, root)

    # Tall old-style vertical exhaust stack
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.045, depth=0.82, location=(0.24, 0.68, 1.56))
    stack = bpy.context.active_object
    stack.name = "ExhaustPipe"
    assign_material(stack, chassis_dark)
    set_smooth_shading(stack)
    parent_to(stack, root)

    # Rear mudguard fenders + headlights + brass cap
    for side in (-1, 1):
        add_box(f"Fender_{side}", (side * 0.68, -0.68, 1.10), (0.34, 0.92, 0.10), paint_red)
        add_box(f"Headlight_{side}", (side * 0.40, 1.04, 1.02), (0.14, 0.10, 0.14), light_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.06, depth=0.08, location=(0.0, 0.96, 1.27))
    cap = bpy.context.active_object
    cap.name = "RadiatorCap"
    assign_material(cap, brass_mat)
    parent_to(cap, root)

    # Large rear tractor wheels & smaller front wheels
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=18, radius=0.58, depth=0.34, location=(side * 0.72, -0.68, 0.58), rotation=(0.0, math.pi / 2, 0.0)
        )
        rt = bpy.context.active_object
        rt.name = f"RearTire_{side}"
        assign_material(rt, tire_black)
        set_smooth_shading(rt)
        parent_to(rt, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.34, depth=0.36, location=(side * 0.72, -0.68, 0.58), rotation=(0.0, math.pi / 2, 0.0)
        )
        rr = bpy.context.active_object
        rr.name = f"RearRim_{side}"
        assign_material(rr, rim_cream)
        set_smooth_shading(rr)
        parent_to(rr, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.34, depth=0.22, location=(side * 0.62, 0.92, 0.34), rotation=(0.0, math.pi / 2, 0.0)
        )
        ft = bpy.context.active_object
        ft.name = f"FrontTire_{side}"
        assign_material(ft, tire_black)
        set_smooth_shading(ft)
        parent_to(ft, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.19, depth=0.24, location=(side * 0.62, 0.92, 0.34), rotation=(0.0, math.pi / 2, 0.0)
        )
        fr = bpy.context.active_object
        fr.name = f"FrontRim_{side}"
        assign_material(fr, rim_cream)
        set_smooth_shading(fr)
        parent_to(fr, root)

    # Rear tow hitch bar + empty attachment point
    add_box("TowBar", (0.0, -1.28, 0.42), (0.28, 0.42, 0.08), chassis_dark)
    hitch = bpy.data.objects.new("TractorHitch", None)
    hitch.location = (0.0, -1.52, 0.42)
    bpy.context.scene.collection.objects.link(hitch)
    hitch.parent = root

    export_asset("tractor")


def build_tractor_plow():
    """Compact low-poly 3-share farming plow attachment fitting cleanly behind the vintage tractor."""
    clear_scene()
    root = create_collection_root("PlowRoot")

    frame_red = make_material("PlowRed", (0.72, 0.22, 0.16), roughness=0.55)
    blade_steel = make_material("PlowSteel", (0.70, 0.74, 0.78), roughness=0.28, metallic=0.86)
    wheel_mat = make_material("PlowWheel", (0.10, 0.10, 0.12), roughness=0.9)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.07), frame_red)
    add_box("CrossBeam", (0.0, -0.70, 0.42), (1.02, 0.14, 0.10), frame_red)
    add_box("DepthBrace", (0.0, -0.52, 0.56), (0.52, 0.07, 0.07), frame_red)

    for idx, bx in enumerate((-0.34, 0.0, 0.34)):
        add_box(f"PlowShank_{idx}", (bx, -0.82, 0.24), (0.06, 0.16, 0.32), frame_red)
        add_box(f"PlowShare_{idx}", (bx, -0.92, 0.11), (0.20, 0.28, 0.12), blade_steel, rot=(0.24, 0.0, 0.32))

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.15, depth=0.10, location=(side * 0.56, -0.70, 0.15), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PlowWheel_{side}"
        assign_material(w, wheel_mat)
        parent_to(w, root)

    export_asset("tractor_plow")


def build_tractor_seeder():
    """Compact low-poly seed drill hopper trailer attachment."""
    clear_scene()
    root = create_collection_root("SeederRoot")

    green_mat = make_material("SeederGreen", (0.18, 0.56, 0.24), roughness=0.52)
    iron_mat = make_material("SeederIron", (0.20, 0.22, 0.24), roughness=0.55, metallic=0.6)
    wood_mat = make_material("SeederBox", (0.62, 0.46, 0.26), roughness=0.8)
    wheel_mat = make_material("SeederTire", (0.08, 0.08, 0.10), roughness=0.9)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.07), iron_mat)
    add_box("HopperBody", (0.0, -0.86, 0.64), (1.02, 0.50, 0.44), green_mat)
    add_box("HopperLid", (0.0, -0.86, 0.89), (1.08, 0.56, 0.07), wood_mat)

    for idx, sx in enumerate((-0.32, 0.0, 0.32)):
        add_box(f"SeedTube_{idx}", (sx, -0.88, 0.24), (0.07, 0.09, 0.32), iron_mat)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.22, depth=0.13, location=(side * 0.58, -0.86, 0.22), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"SeederWheel_{side}"
        assign_material(w, wheel_mat)
        parent_to(w, root)

    export_asset("tractor_seeder")


def build_tractor_pump():
    """Compact low-poly water bowser & irrigation sprayer bar attachment."""
    clear_scene()
    root = create_collection_root("PumpRoot")

    tank_blue = make_material("WaterTankBlue", (0.12, 0.56, 0.84), roughness=0.35, metallic=0.15)
    iron_mat = make_material("PumpFrame", (0.20, 0.22, 0.25), roughness=0.55, metallic=0.65)
    brass_mat = make_material("PumpNozzle", (0.85, 0.68, 0.22), roughness=0.32, metallic=0.8)
    wheel_mat = make_material("PumpTire", (0.08, 0.08, 0.10), roughness=0.9)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.07), iron_mat)
    add_box("TrailerBed", (0.0, -0.86, 0.34), (0.90, 0.84, 0.10), iron_mat)

    # Compact cylindrical water tank on trailer
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.33, depth=0.74, location=(0.0, -0.85, 0.72), rotation=(math.pi / 2, 0.0, 0.0)
    )
    wt = bpy.context.active_object
    wt.name = "WaterTank"
    assign_material(wt, tank_blue)
    set_smooth_shading(wt)
    parent_to(wt, root)

    # Compact rear irrigation pump & narrow precision sprayer bar
    add_box("PumpMotor", (0.0, -1.26, 0.52), (0.28, 0.22, 0.26), brass_mat)
    add_box("SprayBoom", (0.0, -1.40, 0.48), (1.24, 0.07, 0.07), iron_mat)
    for idx, nx in enumerate((-0.42, 0.0, 0.42)):
        add_box(f"SprayNozzle_{idx}", (nx, -1.40, 0.39), (0.05, 0.05, 0.12), brass_mat)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.22, depth=0.14, location=(side * 0.54, -0.86, 0.22), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PumpWheel_{side}"
        assign_material(w, wheel_mat)
        parent_to(w, root)

    export_asset("tractor_pump")


def build_sand_collector():
    """Coastal ocean sand dredger & island expander machine (+Y faces ocean)."""
    clear_scene()
    root = create_collection_root("SandCollectorRoot")

    steel_mat = make_material("DredgerSteel", (0.22, 0.26, 0.30), roughness=0.5, metallic=0.65)
    yellow_mat = make_material("DredgerYellow", (0.92, 0.68, 0.14), roughness=0.42, metallic=0.2)
    pipe_mat = make_material("DredgerPipe", (0.36, 0.42, 0.46), roughness=0.38, metallic=0.75)
    sand_pile_mat = make_material("DredgerSandPile", (0.89, 0.82, 0.64), roughness=0.92)
    beacon_mat = make_material(
        "DredgerBeacon", (0.14, 0.88, 0.62), roughness=0.2, emission=(0.12, 0.85, 0.58), emission_strength=1.1
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    # Base skids & main housing
    add_box("SkidLeft", (-0.85, 0.0, 0.14), (0.28, 2.5, 0.24), steel_mat)
    add_box("SkidRight", (0.85, 0.0, 0.14), (0.28, 2.5, 0.24), steel_mat)
    add_box("Deck", (0.0, 0.0, 0.32), (1.95, 2.2, 0.14), steel_mat)
    add_box("EngineCab", (0.0, -0.35, 0.92), (1.45, 1.15, 1.05), yellow_mat)

    # Rotating sand drum & sand pile
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14, radius=0.48, depth=1.1, location=(0.0, 0.52, 0.82), rotation=(0.0, math.pi / 2, 0.0)
    )
    drum = bpy.context.active_object
    drum.name = "CollectorDrum"
    assign_material(drum, steel_mat)
    set_smooth_shading(drum)
    parent_to(drum, root)

    # Ocean suction intake pipe dipping forward (+Y -> -Z toward ocean)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.14, depth=2.1, location=(0.0, 1.55, 0.22), rotation=(1.05, 0.0, 0.0)
    )
    intake = bpy.context.active_object
    intake.name = "IntakePipe"
    assign_material(intake, pipe_mat)
    set_smooth_shading(intake)
    parent_to(intake, root)

    # Rear chute pouring sand onto the island (-Y)
    add_box("SandChute", (0.0, -1.25, 0.55), (0.72, 1.25, 0.14), steel_mat, rot=(0.28, 0.0, 0.0))
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.65, radius2=0.12, depth=0.45, location=(0.0, -1.85, 0.22))
    pile = bpy.context.active_object
    pile.name = "SandHeap"
    assign_material(pile, sand_pile_mat)
    parent_to(pile, root)

    # Beacon light on cab roof
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.14, depth=0.22, location=(0.0, -0.35, 1.56))
    beacon = bpy.context.active_object
    beacon.name = "CollectorBeacon"
    assign_material(beacon, beacon_mat)
    parent_to(beacon, root)

    export_asset("sand_collector")


def build_wooden_fence():
    """Defensive wooden barricade fence (2.4m wide along X, 1.35m tall) to block zombies."""
    clear_scene()
    root = create_collection_root("WoodenFenceRoot")

    timber_mat = make_material("FenceTimber", (0.48, 0.31, 0.16), roughness=0.88)
    plank_mat = make_material("FencePlank", (0.58, 0.40, 0.22), roughness=0.84)
    iron_mat = make_material("FenceBracket", (0.20, 0.22, 0.25), roughness=0.5, metallic=0.7)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    for idx, px in enumerate((-1.05, 0.0, 1.05)):
        add_box(f"FencePost_{idx}", (px, 0.0, 0.65), (0.18, 0.18, 1.30), timber_mat)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.14, radius2=0.02, depth=0.22, location=(px, 0.0, 1.41), rotation=(0.0, 0.0, math.pi * 0.25))
        cap = bpy.context.active_object
        cap.name = f"PostCap_{idx}"
        assign_material(cap, timber_mat)
        parent_to(cap, root)

    # Heavy horizontal rails + vertical picket slats
    add_box("TopRail", (0.0, 0.08, 1.02), (2.36, 0.08, 0.15), plank_mat)
    add_box("MidRail", (0.0, 0.08, 0.56), (2.36, 0.08, 0.15), plank_mat)
    add_box("BaseBeam", (0.0, -0.06, 0.16), (2.32, 0.12, 0.20), timber_mat)

    for idx, sx in enumerate((-0.72, -0.36, 0.36, 0.72)):
        add_box(f"FenceSlat_{idx}", (sx, -0.06, 0.66), (0.16, 0.06, 1.15), plank_mat)

    for side in (-1, 1):
        add_box(f"IronStrap_{side}", (side * 0.52, 0.13, 0.78), (0.08, 0.03, 0.68), iron_mat, rot=(0.0, 0.65 * side, 0.0))

    export_asset("wooden_fence")


def build_tractor_trailer():
    """Compact farm cargo trolley / tipping trailer for hauling crops to the Store."""
    clear_scene()
    root = create_collection_root("TrailerRoot")

    frame_iron = make_material("TrailerIron", (0.18, 0.20, 0.22), roughness=0.55, metallic=0.6)
    bed_red = make_material("TrailerRed", (0.72, 0.18, 0.15), roughness=0.48)
    wood_mat = make_material("TrailerWood", (0.62, 0.42, 0.22), roughness=0.82)
    wheat_mat = make_material("TrailerWheat", (0.94, 0.78, 0.18), roughness=0.7)
    wheel_mat = make_material("TrailerTire", (0.08, 0.08, 0.10), roughness=0.9)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.07), frame_iron)
    add_box("TrailerChassis", (0.0, -1.08, 0.34), (0.98, 1.26, 0.10), frame_iron)
    add_box("TrailerFloor", (0.0, -1.08, 0.42), (0.94, 1.20, 0.06), wood_mat)

    # Side & end cargo rails
    for side in (-1, 1):
        add_box(f"TrailerWall_{side}", (side * 0.46, -1.08, 0.66), (0.06, 1.20, 0.42), bed_red)
        add_box(f"TrailerTopRail_{side}", (side * 0.46, -1.08, 0.88), (0.08, 1.22, 0.06), wood_mat)
    add_box("TrailerFrontWall", (0.0, -0.50, 0.66), (0.96, 0.06, 0.42), bed_red)
    add_box("TrailerBackWall", (0.0, -1.66, 0.64), (0.96, 0.06, 0.38), wood_mat)

    # Golden wheat cargo mound inside bed (scaled dynamically in-game)
    add_box("TrailerCropHeap", (0.0, -1.08, 0.62), (0.82, 1.04, 0.38), wheat_mat)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.24, depth=0.16, location=(side * 0.58, -1.08, 0.24), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"TrailerWheel_{side}"
        assign_material(w, wheel_mat)
        parent_to(w, root)

    export_asset("tractor_trailer")


def build_storage_silo():
    """Farm Grain Silo & Harvest Storage Shed (+Y forward -> -Z in glTF)."""
    clear_scene()
    root = create_collection_root("StorageSiloRoot")

    metal_mat = make_material("SiloMetal", (0.72, 0.76, 0.80), roughness=0.38, metallic=0.55)
    roof_mat = make_material("SiloRoof", (0.68, 0.18, 0.16), roughness=0.45)
    wood_mat = make_material("SiloWood", (0.56, 0.36, 0.18), roughness=0.84)
    base_mat = make_material("SiloConcrete", (0.48, 0.50, 0.52), roughness=0.92)
    gold_mat = make_material("SiloGrainSign", (0.96, 0.78, 0.16), roughness=0.4)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_material(obj, mat)
        parent_to(obj, root)
        return obj

    # Concrete plinth
    add_box("SiloPad", (0.0, 0.0, 0.10), (3.4, 2.8, 0.20), base_mat)

    # Cylindrical grain tower
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=1.05, depth=2.9, location=(-0.35, 0.0, 1.65))
    tower = bpy.context.active_object
    tower.name = "SiloTower"
    assign_material(tower, metal_mat)
    set_smooth_shading(tower)
    parent_to(tower, root)

    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=1.18, radius2=0.14, depth=0.95, location=(-0.35, 0.0, 3.55))
    dome = bpy.context.active_object
    dome.name = "SiloDome"
    assign_material(dome, roof_mat)
    parent_to(dome, root)

    # Attached wooden storage depot & grain chute facing +Y
    add_box("SiloShed", (0.75, 0.15, 1.05), (1.45, 1.65, 1.70), roof_mat)
    add_box("SiloShedRoof", (0.75, 0.15, 2.02), (1.65, 1.85, 0.24), wood_mat)
    add_box("SiloDoor", (0.75, 0.99, 0.85), (0.82, 0.08, 1.30), wood_mat)
    add_box("SiloSign", (0.0, 1.02, 2.25), (0.68, 0.08, 0.36), gold_mat)

    export_asset("storage_silo")


def main():
    build_player()
    build_pine_tree()
    build_rock()
    build_orb()
    build_rifle()
    build_pistol()
    build_store_house()
    build_vehicle()
    build_tank()
    build_water_pool()
    build_zombie()
    build_axe()
    build_pickaxe()
    build_gold_rock()
    build_tractor()
    build_tractor_plow()
    build_tractor_seeder()
    build_tractor_pump()
    build_sand_collector()
    build_wooden_fence()
    build_tractor_trailer()
    build_storage_silo()


if __name__ == "__main__":
    main()
