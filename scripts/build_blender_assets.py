"""
Blender 5.2 headless script to generate stylized low-poly 3D game assets
for WildLand and export them as both .blend files and .glb files.

Usage:
  blender --background --python scripts/build_blender_assets.py
"""

import math
import os
import sys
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
    bpy.context.view_layer.update()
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


def _new_bmesh_obj(name, bm, mat=None, flat=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    if flat:
        set_flat_shading(obj)
    else:
        set_smooth_shading(obj)
    return obj


def _build_loft_part(name, rings, mat, cap_bottom=True, cap_top=True, flat=True):
    """Creates a clean faceted low-poly mesh by lofting elliptical/profiled Z-rings."""
    bm = bmesh.new()
    bm_rings = []
    for z, cx, cy, rx, ry, segs, pinch_front in rings:
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            px = math.cos(ang) * rx
            py = math.sin(ang) * ry
            if pinch_front and py > 0:
                px *= pinch_front
            v = bm.verts.new((cx + px, cy + py, z))
            ring.append(v)
        bm_rings.append(ring)

    for r_idx in range(len(bm_rings) - 1):
        r0 = bm_rings[r_idx]
        r1 = bm_rings[r_idx + 1]
        segs = len(r0)
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    if cap_bottom and len(bm_rings[0]) >= 3:
        bm.faces.new(list(reversed(bm_rings[0])))
    if cap_top and len(bm_rings[-1]) >= 3:
        bm.faces.new(bm_rings[-1])

    return _new_bmesh_obj(name, bm, mat=mat, flat=flat)


def _add_box_part(name, loc, size, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0.0:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES")
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
    assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def srgb_color(r, g, b):
    """Converts sRGB [0..1] colors into Blender linear color space for Principled BSDF."""
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b))


def build_player():
    clear_scene()
    bpy.context.scene.render.fps = 30

    # Palette sampled directly from concept art sheet (sRGB -> Blender linear)
    skin_mat = make_material("AdvSkin", srgb_color(0.92, 0.68, 0.50), roughness=0.55)
    hair_mat = make_material("AdvHairBeard", srgb_color(0.32, 0.18, 0.10), roughness=0.76)
    hair_hi_mat = make_material("AdvHairHighlight", srgb_color(0.42, 0.25, 0.14), roughness=0.74)
    shirt_mat = make_material("AdvShirtCream", srgb_color(0.92, 0.87, 0.76), roughness=0.68)
    shirt_shadow_mat = make_material("AdvShirtPocket", srgb_color(0.84, 0.78, 0.67), roughness=0.72)
    tee_mat = make_material("AdvUndershirtWhite", srgb_color(0.97, 0.96, 0.92), roughness=0.68)
    pants_mat = make_material("AdvPantsOlive", srgb_color(0.47, 0.41, 0.27), roughness=0.76)
    pants_dark_mat = make_material("AdvCargoPocket", srgb_color(0.39, 0.34, 0.22), roughness=0.78)
    knee_mat = make_material("AdvKneePad", srgb_color(0.28, 0.27, 0.24), roughness=0.65)
    belt_mat = make_material("AdvLeatherBrown", srgb_color(0.42, 0.24, 0.12), roughness=0.50)
    pack_mat = make_material("AdvBackpackOlive", srgb_color(0.36, 0.32, 0.22), roughness=0.75)
    glove_mat = make_material("AdvGloveCharcoal", srgb_color(0.18, 0.18, 0.20), roughness=0.62)
    boot_mat = make_material("AdvBootLeather", srgb_color(0.32, 0.22, 0.14), roughness=0.56)
    sole_mat = make_material("AdvBootSoleTan", srgb_color(0.64, 0.50, 0.32), roughness=0.72)
    steel_mat = make_material("AdvSteelBuckle", srgb_color(0.82, 0.84, 0.86), roughness=0.26, metallic=0.84)
    eye_white_mat = make_material("AdvEyeWhite", srgb_color(0.98, 0.98, 0.97), roughness=0.25)
    eye_iris_mat = make_material("AdvEyeDark", srgb_color(0.14, 0.09, 0.06), roughness=0.18)

    # Create 11-bone Humanoid Armature in Blender Z-up (+Y forward -> -Z in glTF)
    bpy.ops.object.armature_add(enter_editmode=True, location=(0.0, 0.0, 0.0))
    arm = bpy.context.active_object
    arm.name = "PlayerRig"
    edit_bones = arm.data.edit_bones
    edit_bones.remove(edit_bones[0])

    def add_bone(b_name, head, tail, parent=None, align_z=(0.0, 1.0, 0.0)):
        bone = edit_bones.new(b_name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        bone.align_roll(Vector(align_z))
        if parent:
            bone.parent = parent
        return bone

    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.86), (0.0, 0.0, 0.98), align_z=(0.0, -1.0, 0.0))
    b_torso = add_bone("Torso", (0.0, 0.0, 0.98), (0.0, 0.0, 1.44), b_pelvis, align_z=(0.0, -1.0, 0.0))
    add_bone("Head", (0.0, 0.0, 1.44), (0.0, 0.0, 1.78), b_torso, align_z=(0.0, -1.0, 0.0))

    b_arm_l = add_bone("Arm_L", (-0.23, 0.0, 1.38), (-0.29, 0.0, 1.12), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Forearm_L", (-0.29, 0.0, 1.12), (-0.33, 0.03, 0.82), b_arm_l, align_z=(0.0, 1.0, 0.0))

    b_arm_r = add_bone("Arm_R", (0.23, 0.0, 1.38), (0.29, 0.0, 1.12), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Forearm_R", (0.29, 0.0, 1.12), (0.33, 0.03, 0.82), b_arm_r, align_z=(0.0, 1.0, 0.0))

    b_leg_l = add_bone("Leg_L", (-0.11, 0.0, 0.88), (-0.12, 0.0, 0.48), b_pelvis, align_z=(0.0, 1.0, 0.0))
    add_bone("Shin_L", (-0.12, 0.0, 0.48), (-0.12, 0.0, 0.04), b_leg_l, align_z=(0.0, 1.0, 0.0))

    b_leg_r = add_bone("Leg_R", (0.11, 0.0, 0.88), (0.12, 0.0, 0.48), b_pelvis, align_z=(0.0, 1.0, 0.0))
    add_bone("Shin_R", (0.12, 0.0, 0.48), (0.12, 0.0, 0.04), b_leg_r, align_z=(0.0, 1.0, 0.0))

    bpy.ops.object.mode_set(mode="OBJECT")

    # 1. Pelvis / Hips & Belt + Buckle
    pelvis_mesh = _build_loft_part(
        "PelvisMesh",
        [
            (0.79, 0.0, 0.0, 0.185, 0.118, 12, 1.0),
            (0.88, 0.0, 0.0, 0.184, 0.116, 12, 1.0),
            (0.96, 0.0, 0.0, 0.174, 0.108, 12, 1.0),
        ],
        pants_mat,
    )
    _attach_to_bone(pelvis_mesh, arm, "Pelvis")

    belt = _build_loft_part(
        "WaistBelt",
        [
            (0.895, 0.0, 0.004, 0.182, 0.120, 12, 1.0),
            (0.955, 0.0, 0.004, 0.182, 0.120, 12, 1.0),
        ],
        belt_mat,
    )
    _attach_to_bone(belt, arm, "Pelvis")

    buckle = _add_box_part("BeltBuckle", (0.0, 0.126, 0.925), (0.068, 0.022, 0.066), steel_mat, bevel=0.005)
    _attach_to_bone(buckle, arm, "Pelvis")
    for lx in (-0.10, -0.045, 0.045, 0.10, -0.09, 0.09):
        ly = 0.117 if abs(lx) < 0.095 else -0.115
        loop = _add_box_part(f"BeltLoop_{lx:.2f}_{ly:.2f}", (lx, ly, 0.925), (0.018, 0.018, 0.068), belt_mat)
        _attach_to_bone(loop, arm, "Pelvis")

    # 2. Torso: Cream Field Shirt, V-neck Undershirt, Collar, Chest Pockets & Backpack
    torso_mesh = _build_loft_part(
        "TorsoShirt",
        [
            (0.89, 0.0, 0.0, 0.168, 0.106, 12, 1.0),
            (1.10, 0.0, 0.008, 0.194, 0.118, 12, 1.0),
            (1.30, 0.0, 0.010, 0.222, 0.126, 12, 0.98),
            (1.40, 0.0, 0.004, 0.195, 0.108, 12, 0.95),
            (1.45, 0.0, 0.0, 0.082, 0.075, 12, 1.0),
        ],
        shirt_mat,
    )
    _attach_to_bone(torso_mesh, arm, "Torso")

    # Neck & chest V-neck undershirt
    neck = _build_loft_part(
        "NeckMesh",
        [
            (1.40, 0.0, 0.012, 0.062, 0.060, 10, 1.0),
            (1.50, 0.0, 0.014, 0.056, 0.054, 10, 1.0),
        ],
        skin_mat,
    )
    _attach_to_bone(neck, arm, "Torso")

    undershirt = _add_box_part("UndershirtTee", (0.0, 0.108, 1.36), (0.095, 0.045, 0.115), tee_mat, rot=(0.24, 0.0, 0.0))
    _attach_to_bone(undershirt, arm, "Torso")

    placket = _add_box_part("ShirtPlacket", (0.0, 0.128, 1.15), (0.026, 0.018, 0.34), shirt_shadow_mat)
    _attach_to_bone(placket, arm, "Torso")

    for sx in (-1, 1):
        collar = _add_box_part(
            f"Collar_{sx}", (sx * 0.065, 0.085, 1.415), (0.085, 0.075, 0.042),
            shirt_mat, rot=(0.28, sx * -0.22, sx * -0.25), bevel=0.004
        )
        _attach_to_bone(collar, arm, "Torso")

        pocket = _add_box_part(
            f"ChestPocket_{sx}", (sx * 0.085, 0.126, 1.23), (0.072, 0.020, 0.088),
            shirt_shadow_mat, rot=(0.0, sx * -0.12, 0.0), bevel=0.004
        )
        _attach_to_bone(pocket, arm, "Torso")
        flap = _add_box_part(
            f"ChestFlap_{sx}", (sx * 0.085, 0.130, 1.268), (0.076, 0.022, 0.026),
            shirt_mat, rot=(0.0, sx * -0.12, 0.0), bevel=0.003
        )
        _attach_to_bone(flap, arm, "Torso")

        # Shoulder strap curving cleanly outside chest pockets & over shoulders
        strap_front = _add_box_part(
            f"PackStrapFront_{sx}", (sx * 0.138, 0.116, 1.22), (0.036, 0.032, 0.34),
            pack_mat, rot=(-0.14, sx * 0.12, 0.0), bevel=0.005
        )
        _attach_to_bone(strap_front, arm, "Torso")
        strap_top = _add_box_part(
            f"PackStrapTop_{sx}", (sx * 0.132, 0.0, 1.402), (0.042, 0.19, 0.036),
            pack_mat, rot=(0.0, sx * 0.14, 0.0), bevel=0.005
        )
        _attach_to_bone(strap_top, arm, "Torso")

    # Detailed Expedition Backpack (matches Back View)
    pack_main = _add_box_part("BackpackMain", (0.0, -0.215, 1.18), (0.28, 0.165, 0.38), pack_mat, bevel=0.018)
    _attach_to_bone(pack_main, arm, "Torso")
    pack_flap = _add_box_part("BackpackFlap", (0.0, -0.220, 1.325), (0.295, 0.178, 0.125), pack_mat, bevel=0.014)
    _attach_to_bone(pack_flap, arm, "Torso")
    pack_buckle = _add_box_part("BackpackBuckle", (0.0, -0.312, 1.255), (0.048, 0.022, 0.044), steel_mat, bevel=0.003)
    _attach_to_bone(pack_buckle, arm, "Torso")
    for sx in (-1, 1):
        p_strap = _add_box_part(f"PackBelt_{sx}", (sx * 0.072, -0.298, 1.19), (0.026, 0.022, 0.34), belt_mat)
        _attach_to_bone(p_strap, arm, "Torso")
        p_pouch = _add_box_part(f"PackPouch_{sx}", (sx * 0.072, -0.295, 1.08), (0.105, 0.045, 0.125), pack_mat, bevel=0.008)
        _attach_to_bone(p_pouch, arm, "Torso")

    # 3. Arms: Tapered Shoulder Cap -> Rolled Cream Shirt Sleeve -> Muscular Forearm -> Fingerless Gloves & Fingers
    for side_label, side in (("L", -1), ("R", 1)):
        arm_bone = f"Arm_{side_label}"
        fore_bone = f"Forearm_{side_label}"

        sleeve = _build_loft_part(
            f"Sleeve_{side_label}",
            [
                (1.13, side * 0.275, 0.0, 0.068, 0.068, 10, 1.0),
                (1.27, side * 0.250, 0.0, 0.075, 0.076, 10, 1.0),
                (1.36, side * 0.222, 0.0, 0.074, 0.074, 10, 1.0),
                (1.405, side * 0.185, 0.0, 0.048, 0.052, 10, 1.0),
            ],
            shirt_mat,
        )
        _attach_to_bone(sleeve, arm, arm_bone)

        cuff = _build_loft_part(
            f"SleeveCuff_{side_label}",
            [
                (1.11, side * 0.278, 0.0, 0.074, 0.074, 10, 1.0),
                (1.17, side * 0.268, 0.0, 0.077, 0.077, 10, 1.0),
            ],
            shirt_shadow_mat,
        )
        _attach_to_bone(cuff, arm, arm_bone)

        forearm = _build_loft_part(
            f"ForearmMesh_{side_label}",
            [
                (0.92, side * 0.315, 0.025, 0.046, 0.046, 8, 1.0),
                (1.04, side * 0.298, 0.012, 0.056, 0.056, 8, 1.0),
                (1.14, side * 0.278, 0.0, 0.058, 0.058, 8, 1.0),
            ],
            skin_mat,
        )
        _attach_to_bone(forearm, arm, fore_bone)

        # Fingerless tactical glove + skin fingers + thumb
        glove = _add_box_part(
            f"Glove_{side_label}", (side * 0.322, 0.032, 0.885), (0.054, 0.086, 0.088),
            glove_mat, rot=(0.08, side * -0.10, 0.0), bevel=0.008
        )
        _attach_to_bone(glove, arm, fore_bone)

        fingers = _add_box_part(
            f"Fingers_{side_label}", (side * 0.326, 0.036, 0.818), (0.046, 0.072, 0.068),
            skin_mat, rot=(0.12, side * -0.14, 0.0), bevel=0.006
        )
        _attach_to_bone(fingers, arm, fore_bone)

        thumb = _add_box_part(
            f"Thumb_{side_label}", (side * 0.294, 0.075, 0.855), (0.026, 0.032, 0.058),
            skin_mat, rot=(0.25, side * 0.22, 0.0), bevel=0.004
        )
        _attach_to_bone(thumb, arm, fore_bone)

    # Right-hand grip socket attached to Forearm_R (+Y forward along palm when arm aims ahead)
    hand_socket_r = bpy.data.objects.new("HandSocket_R", None)
    bpy.context.scene.collection.objects.link(hand_socket_r)
    hand_socket_r.location = (0.324, 0.042, 0.848)
    hand_socket_r.rotation_euler = (-math.pi / 2, 0.0, 0.0)
    _attach_to_bone(hand_socket_r, arm, "Forearm_R")

    # 4. Legs: Cargo Trousers -> Dark Knee Pads -> Rolled Cuffs -> Brown/Tan Hiking Boots
    for side_label, side in (("L", -1), ("R", 1)):
        leg_bone = f"Leg_{side_label}"
        shin_bone = f"Shin_{side_label}"

        thigh = _build_loft_part(
            f"Thigh_{side_label}",
            [
                (0.49, side * 0.114, 0.006, 0.078, 0.082, 10, 1.0),
                (0.68, side * 0.110, 0.004, 0.090, 0.094, 10, 1.0),
                (0.87, side * 0.096, 0.0, 0.090, 0.098, 10, 1.0),
            ],
            pants_mat,
        )
        _attach_to_bone(thigh, arm, leg_bone)

        cargo = _add_box_part(
            f"CargoPocket_{side_label}", (side * 0.180, 0.002, 0.65), (0.040, 0.112, 0.145),
            pants_dark_mat, rot=(0.0, side * 0.04, 0.0), bevel=0.006
        )
        _attach_to_bone(cargo, arm, leg_bone)

        knee_pad = _add_box_part(
            f"KneePad_{side_label}", (side * 0.118, 0.072, 0.49), (0.112, 0.048, 0.115),
            knee_mat, rot=(0.05, 0.0, 0.0), bevel=0.012
        )
        _attach_to_bone(knee_pad, arm, shin_bone)

        shin = _build_loft_part(
            f"ShinMesh_{side_label}",
            [
                (0.28, side * 0.120, 0.0, 0.068, 0.072, 10, 1.0),
                (0.49, side * 0.118, 0.004, 0.080, 0.082, 10, 1.0),
            ],
            pants_mat,
        )
        _attach_to_bone(shin, arm, shin_bone)

        pant_cuff = _build_loft_part(
            f"PantCuff_{side_label}",
            [
                (0.255, side * 0.120, 0.0, 0.076, 0.080, 10, 1.0),
                (0.305, side * 0.120, 0.0, 0.076, 0.080, 10, 1.0),
            ],
            pants_dark_mat,
        )
        _attach_to_bone(pant_cuff, arm, shin_bone)

        # Skin ankle peek just below rolled pant cuff
        ankle = _build_loft_part(
            f"Ankle_{side_label}",
            [
                (0.21, side * 0.120, 0.0, 0.052, 0.056, 8, 1.0),
                (0.27, side * 0.120, 0.0, 0.054, 0.058, 8, 1.0),
            ],
            skin_mat,
        )
        _attach_to_bone(ankle, arm, shin_bone)

        # Hiking Boot: tan thick sole + brown ankle boot + tan toe bumper + lace bars
        sole = _add_box_part(
            f"BootSole_{side_label}", (side * 0.120, 0.042, 0.024), (0.125, 0.245, 0.048),
            sole_mat, bevel=0.007
        )
        _attach_to_bone(sole, arm, shin_bone)

        boot_upper = _add_box_part(
            f"BootUpper_{side_label}", (side * 0.120, 0.032, 0.095), (0.116, 0.220, 0.105),
            boot_mat, bevel=0.012
        )
        _attach_to_bone(boot_upper, arm, shin_bone)

        boot_shaft = _add_box_part(
            f"BootShaft_{side_label}", (side * 0.120, 0.002, 0.175), (0.110, 0.135, 0.105),
            boot_mat, bevel=0.010
        )
        _attach_to_bone(boot_shaft, arm, shin_bone)

        toe_cap = _add_box_part(
            f"BootToeCap_{side_label}", (side * 0.120, 0.132, 0.068), (0.112, 0.062, 0.062),
            sole_mat, bevel=0.010
        )
        _attach_to_bone(toe_cap, arm, shin_bone)

        for lz, ly in ((0.12, 0.075), (0.155, 0.070), (0.190, 0.066)):
            lace = _add_box_part(
                f"BootLace_{side_label}_{lz:.2f}", (side * 0.120, ly, lz), (0.058, 0.016, 0.012),
                sole_mat
            )
            _attach_to_bone(lace, arm, shin_bone)

    # 5. Faceted Head, Sculpted Beard, Expressive Eyes/Brows, Nose, Ears & Swept Spiky Hair
    head_mesh = _build_loft_part(
        "HeadMesh",
        [
            (1.47, 0.0, 0.018, 0.072, 0.088, 10, 0.82),  # Chin / Jaw bottom
            (1.54, 0.0, 0.012, 0.108, 0.118, 10, 0.90),  # Jaw / Cheekbones
            (1.62, 0.0, 0.006, 0.116, 0.126, 10, 0.96),  # Eye / Temple level
            (1.70, 0.0, 0.002, 0.112, 0.122, 10, 0.98),  # Forehead
            (1.76, 0.0, -0.005, 0.078, 0.086, 10, 1.0),  # Crown
        ],
        skin_mat,
    )
    _attach_to_bone(head_mesh, arm, "Head")

    # Nose wedge & side ears
    nose = _add_box_part("Nose", (0.0, 0.132, 1.590), (0.032, 0.042, 0.056), skin_mat, rot=(-0.22, 0.0, 0.0), bevel=0.004)
    _attach_to_bone(nose, arm, "Head")
    for sx in (-1, 1):
        ear = _add_box_part(f"Ear_{sx}", (sx * 0.116, -0.004, 1.60), (0.032, 0.048, 0.066), skin_mat, rot=(0.0, 0.0, sx * 0.18), bevel=0.005)
        _attach_to_bone(ear, arm, "Head")

    # Full Beard + Mustache + Jaw sideburns
    chin_beard = _build_loft_part(
        "BeardChin",
        [
            (1.458, 0.0, 0.022, 0.074, 0.090, 10, 0.80),
            (1.525, 0.0, 0.018, 0.110, 0.120, 10, 0.88),
            (1.568, 0.0, 0.012, 0.115, 0.122, 10, 0.90),
        ],
        hair_mat,
    )
    _attach_to_bone(chin_beard, arm, "Head")

    mustache = _add_box_part("Mustache", (0.0, 0.125, 1.546), (0.086, 0.030, 0.025), hair_mat, bevel=0.004)
    _attach_to_bone(mustache, arm, "Head")
    for sx in (-1, 1):
        sideburn = _build_loft_part(
            f"Sideburn_{sx}",
            [
                (1.52, sx * 0.100, 0.036, 0.024, 0.042, 6, 1.0),
                (1.61, sx * 0.108, 0.026, 0.020, 0.038, 6, 1.0),
                (1.66, sx * 0.104, 0.012, 0.016, 0.032, 6, 1.0),
            ],
            hair_mat,
        )
        _attach_to_bone(sideburn, arm, "Head")

    # Expressive Eyes + Thick Brows
    for sx in (-1, 1):
        sclera = _add_box_part(f"EyeWhite_{sx}", (sx * 0.046, 0.118, 1.628), (0.044, 0.018, 0.026), eye_white_mat, rot=(0.0, 0.0, sx * -0.16))
        _attach_to_bone(sclera, arm, "Head")
        iris = _add_box_part(f"EyeIris_{sx}", (sx * 0.044, 0.126, 1.628), (0.022, 0.014, 0.024), eye_iris_mat, rot=(0.0, 0.0, sx * -0.16))
        _attach_to_bone(iris, arm, "Head")
        brow = _add_box_part(
            f"Brow_{sx}", (sx * 0.048, 0.126, 1.658), (0.056, 0.024, 0.020),
            hair_mat, rot=(0.0, sx * -0.16, sx * -0.14), bevel=0.003
        )
        _attach_to_bone(brow, arm, "Head")

    # Layered Swept Spiky Chestnut Hair (Tapered sculpted low-poly wedges)
    hair_cap = _build_loft_part(
        "HairCap",
        [
            (1.60, 0.0, -0.022, 0.118, 0.118, 10, 1.0),
            (1.69, 0.0, -0.010, 0.126, 0.128, 10, 1.0),
            (1.77, 0.0, -0.005, 0.112, 0.118, 10, 1.0),
            (1.825, 0.0, -0.010, 0.068, 0.075, 10, 1.0),
        ],
        hair_mat,
    )
    _attach_to_bone(hair_cap, arm, "Head")

    # Tapered hair wedges swept right/back like Head Closeup
    wedge_specs = [
        ("HairSweepMain", [
            (1.72, -0.03, 0.05, 0.095, 0.082, 8, 0.9),
            (1.78, 0.01, 0.07, 0.075, 0.068, 8, 0.8),
            (1.83, 0.07, 0.09, 0.028, 0.024, 8, 0.6),
        ], hair_hi_mat),
        ("HairSweepUpper", [
            (1.76, -0.04, 0.00, 0.088, 0.095, 8, 0.9),
            (1.82, 0.00, 0.02, 0.065, 0.072, 8, 0.8),
            (1.86, 0.06, 0.03, 0.022, 0.024, 8, 0.7),
        ], hair_mat),
        ("HairSpikeL", [
            (1.70, -0.085, 0.02, 0.050, 0.075, 8, 0.9),
            (1.76, -0.105, 0.03, 0.035, 0.052, 8, 0.8),
            (1.80, -0.120, 0.01, 0.014, 0.020, 8, 0.7),
        ], hair_mat),
        ("HairSpikeR", [
            (1.70, 0.085, 0.02, 0.050, 0.075, 8, 0.9),
            (1.76, 0.105, 0.04, 0.032, 0.052, 8, 0.8),
            (1.80, 0.118, 0.03, 0.012, 0.018, 8, 0.7),
        ], hair_hi_mat),
        ("HairBackNape", [
            (1.54, 0.0, -0.108, 0.078, 0.025, 8, 1.0),
            (1.63, 0.0, -0.116, 0.095, 0.030, 8, 1.0),
            (1.70, 0.0, -0.108, 0.090, 0.032, 8, 1.0),
        ], hair_mat),
    ]
    for h_name, rings, mat in wedge_specs:
        tuft = _build_loft_part(h_name, rings, mat)
        _attach_to_bone(tuft, arm, "Head")

    # Author pose animations on the 11-bone armature (all 5 WildLand states)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    arm.animation_data_create()

    # 1. Idle (49 frames, ~1.6s natural breathing loop)
    _author_action(arm, "Idle", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.04, 0.0, 0.04)},
            "Forearm_L": {"rot": (0.14, 0.0, 0.0)},
            "Arm_R": {"rot": (0.04, 0.0, -0.04)},
            "Forearm_R": {"rot": (0.16, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.02, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.02, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, 0.016, 0.0)},
            "Torso": {"rot": (0.03, 0.0, 0.0)},
            "Head": {"rot": (-0.02, 0.0, 0.0)},
            "Arm_L": {"rot": (0.03, 0.0, 0.06)},
            "Forearm_L": {"rot": (0.18, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.03, 0.0, -0.06)},
            "Forearm_R": {"rot": (0.20, 0.0, 0.0)},
            "Leg_L": {"rot": (0.02, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.04, 0.0, 0.0)},
            "Leg_R": {"rot": (0.02, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.04, 0.0, 0.0)},
        }),
        (49, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.04, 0.0, 0.04)},
            "Forearm_L": {"rot": (0.14, 0.0, 0.0)},
            "Arm_R": {"rot": (0.04, 0.0, -0.04)},
            "Forearm_R": {"rot": (0.16, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.02, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.02, 0.0, 0.0)},
        }),
    ])

    # 2. Run (25 frames, athletic forward-leaning bent-knee & bent-elbow stride)
    _author_action(arm, "Run", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.045, 0.0), "rot": (0.0, -0.08, 0.0)},
            "Torso": {"rot": (-0.16, 0.12, 0.0)},
            "Head": {"rot": (0.12, -0.06, 0.0)},
            "Leg_L": {"rot": (0.76, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.36, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.64, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.68, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.66, 0.0, 0.06)},
            "Forearm_L": {"rot": (0.68, 0.0, 0.0)},
            "Arm_R": {"rot": (0.74, 0.0, -0.06)},
            "Forearm_R": {"rot": (0.92, 0.0, 0.0)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, 0.045, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (-0.20, 0.0, 0.0)},
            "Head": {"rot": (0.15, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.10, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.22, 0.0, 0.0)},
            "Leg_R": {"rot": (0.28, 0.0, 0.0)},
            "Shin_R": {"rot": (-1.05, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, 0.08)},
            "Forearm_L": {"rot": (0.78, 0.0, 0.0)},
            "Arm_R": {"rot": (0.0, 0.0, -0.08)},
            "Forearm_R": {"rot": (0.78, 0.0, 0.0)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, -0.045, 0.0), "rot": (0.0, 0.08, 0.0)},
            "Torso": {"rot": (-0.16, -0.12, 0.0)},
            "Head": {"rot": (0.12, 0.06, 0.0)},
            "Leg_L": {"rot": (-0.64, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.68, 0.0, 0.0)},
            "Leg_R": {"rot": (0.76, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.36, 0.0, 0.0)},
            "Arm_L": {"rot": (0.74, 0.0, 0.06)},
            "Forearm_L": {"rot": (0.92, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.66, 0.0, -0.06)},
            "Forearm_R": {"rot": (0.68, 0.0, 0.0)},
        }),
        (19, {
            "Pelvis": {"loc": (0.0, 0.045, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (-0.20, 0.0, 0.0)},
            "Head": {"rot": (0.15, 0.0, 0.0)},
            "Leg_L": {"rot": (0.28, 0.0, 0.0)},
            "Shin_L": {"rot": (-1.05, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.10, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.22, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, 0.08)},
            "Forearm_L": {"rot": (0.78, 0.0, 0.0)},
            "Arm_R": {"rot": (0.0, 0.0, -0.08)},
            "Forearm_R": {"rot": (0.78, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, -0.045, 0.0), "rot": (0.0, -0.08, 0.0)},
            "Torso": {"rot": (-0.16, 0.12, 0.0)},
            "Head": {"rot": (0.12, -0.06, 0.0)},
            "Leg_L": {"rot": (0.76, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.36, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.64, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.68, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.66, 0.0, 0.06)},
            "Forearm_L": {"rot": (0.68, 0.0, 0.0)},
            "Arm_R": {"rot": (0.74, 0.0, -0.06)},
            "Forearm_R": {"rot": (0.92, 0.0, 0.0)},
        }),
    ])

    # 3. Jump (15 frames, athletic knee tuck matching Jump pose)
    _author_action(arm, "Jump", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.07, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.12, 0.0, 0.0)},
            "Leg_L": {"rot": (0.45, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.65, 0.0, 0.0)},
            "Leg_R": {"rot": (0.45, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.65, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.45, 0.0, 0.12)},
            "Forearm_L": {"rot": (0.55, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.45, 0.0, -0.12)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, 0.08, 0.0)},
            "Torso": {"rot": (-0.08, 0.0, 0.0)},
            "Head": {"rot": (0.06, 0.0, 0.0)},
            "Leg_L": {"rot": (1.05, 0.0, 0.0)},
            "Shin_L": {"rot": (-1.25, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.22, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.55, 0.0, 0.0)},
            "Arm_L": {"rot": (1.25, 0.0, 0.25)},
            "Forearm_L": {"rot": (0.80, 0.0, 0.0)},
            "Arm_R": {"rot": (1.25, 0.0, -0.25)},
            "Forearm_R": {"rot": (0.80, 0.0, 0.0)},
        }),
        (15, {
            "Pelvis": {"loc": (0.0, 0.04, 0.0)},
            "Torso": {"rot": (-0.05, 0.0, 0.0)},
            "Head": {"rot": (0.04, 0.0, 0.0)},
            "Leg_L": {"rot": (0.85, 0.0, 0.0)},
            "Shin_L": {"rot": (-1.05, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.18, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.45, 0.0, 0.0)},
            "Arm_L": {"rot": (0.95, 0.0, 0.35)},
            "Forearm_L": {"rot": (0.65, 0.0, 0.0)},
            "Arm_R": {"rot": (0.95, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.65, 0.0, 0.0)},
        }),
    ])

    # 4. Fall (25 frames, airborne balance loop)
    _author_action(arm, "Fall", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (-0.10, 0.0, 0.0)},
            "Head": {"rot": (-0.06, 0.0, 0.0)},
            "Leg_L": {"rot": (0.35, 0.0, 0.08)},
            "Shin_L": {"rot": (-0.45, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.22, 0.0, -0.08)},
            "Shin_R": {"rot": (-0.25, 0.0, 0.0)},
            "Arm_L": {"rot": (0.45, 0.0, 0.85)},
            "Forearm_L": {"rot": (0.45, 0.0, 0.0)},
            "Arm_R": {"rot": (0.45, 0.0, -0.85)},
            "Forearm_R": {"rot": (0.45, 0.0, 0.0)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, 0.03, 0.0)},
            "Torso": {"rot": (-0.14, 0.0, 0.0)},
            "Head": {"rot": (-0.08, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.18, 0.0, 0.10)},
            "Shin_L": {"rot": (-0.30, 0.0, 0.0)},
            "Leg_R": {"rot": (0.32, 0.0, -0.10)},
            "Shin_R": {"rot": (-0.50, 0.0, 0.0)},
            "Arm_L": {"rot": (0.65, 0.0, 1.05)},
            "Forearm_L": {"rot": (0.55, 0.0, 0.0)},
            "Arm_R": {"rot": (0.65, 0.0, -1.05)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (-0.10, 0.0, 0.0)},
            "Head": {"rot": (-0.06, 0.0, 0.0)},
            "Leg_L": {"rot": (0.35, 0.0, 0.08)},
            "Shin_L": {"rot": (-0.45, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.22, 0.0, -0.08)},
            "Shin_R": {"rot": (-0.25, 0.0, 0.0)},
            "Arm_L": {"rot": (0.45, 0.0, 0.85)},
            "Forearm_L": {"rot": (0.45, 0.0, 0.0)},
            "Arm_R": {"rot": (0.45, 0.0, -0.85)},
            "Forearm_R": {"rot": (0.45, 0.0, 0.0)},
        }),
    ])

    # 5. Celebrate (31 frames, victory cheer)
    _author_action(arm, "Celebrate", [
        (1, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, 0.08)},
            "Forearm_L": {"rot": (0.14, 0.0, 0.0)},
            "Arm_R": {"rot": (0.0, 0.0, -0.08)},
            "Forearm_R": {"rot": (0.14, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.02, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.02, 0.0, 0.0)},
        }),
        (10, {
            "Pelvis": {"loc": (0.0, 0.14, 0.0), "rot": (0.0, 0.15, 0.0)},
            "Torso": {"rot": (0.12, 0.0, 0.0)},
            "Head": {"rot": (0.18, 0.0, 0.0)},
            "Arm_L": {"rot": (2.4, 0.0, 0.30)},
            "Forearm_L": {"rot": (0.25, 0.0, 0.0)},
            "Arm_R": {"rot": (2.4, 0.0, -0.30)},
            "Forearm_R": {"rot": (0.25, 0.0, 0.0)},
            "Leg_L": {"rot": (0.25, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.35, 0.0, 0.0)},
            "Leg_R": {"rot": (0.25, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.35, 0.0, 0.0)},
        }),
        (20, {
            "Pelvis": {"loc": (0.0, 0.08, 0.0), "rot": (0.0, -0.15, 0.0)},
            "Torso": {"rot": (0.08, 0.0, 0.0)},
            "Head": {"rot": (0.12, 0.0, 0.0)},
            "Arm_L": {"rot": (2.2, 0.0, 0.48)},
            "Forearm_L": {"rot": (0.20, 0.0, 0.0)},
            "Arm_R": {"rot": (2.2, 0.0, -0.48)},
            "Forearm_R": {"rot": (0.20, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.05, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.05, 0.0, 0.0)},
        }),
        (31, {
            "Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)},
            "Torso": {"rot": (0.0, 0.0, 0.0)},
            "Head": {"rot": (0.0, 0.0, 0.0)},
            "Arm_L": {"rot": (0.0, 0.0, 0.08)},
            "Forearm_L": {"rot": (0.14, 0.0, 0.0)},
            "Arm_R": {"rot": (0.0, 0.0, -0.08)},
            "Forearm_R": {"rot": (0.14, 0.0, 0.0)},
            "Leg_L": {"rot": (0.0, 0.0, 0.0)},
            "Shin_L": {"rot": (-0.02, 0.0, 0.0)},
            "Leg_R": {"rot": (0.0, 0.0, 0.0)},
            "Shin_R": {"rot": (-0.02, 0.0, 0.0)},
        }),
    ])

    _reset_pose(arm)
    bpy.ops.object.mode_set(mode="OBJECT")

    export_asset("player")


def build_pine_tree():
    clear_scene()
    root = create_collection_root("PineTreeRoot")

    bark_mat = make_material("BarkBrown", srgb_color(0.38, 0.22, 0.11), roughness=0.92)
    bark_dark = make_material("BarkDark", srgb_color(0.26, 0.15, 0.08), roughness=0.94)
    leaf_dark = make_material("PineDark", srgb_color(0.11, 0.34, 0.14), roughness=0.82)
    leaf_mid = make_material("PineMid", srgb_color(0.16, 0.44, 0.18), roughness=0.78)
    leaf_tip = make_material("PineLight", srgb_color(0.22, 0.54, 0.22), roughness=0.74)

    # Organic tapered trunk loft with flared base and slight natural lean
    trunk = _build_loft_part(
        "Trunk",
        [
            (0.00, 0.00, 0.00, 0.42, 0.40, 9, 1.0),
            (0.45, 0.01, -0.01, 0.28, 0.27, 9, 1.0),
            (1.30, 0.03, 0.02, 0.21, 0.20, 9, 1.0),
            (2.40, 0.01, 0.03, 0.15, 0.15, 9, 1.0),
            (3.60, 0.00, 0.01, 0.09, 0.09, 9, 1.0),
        ],
        bark_mat,
    )
    parent_to(trunk, root)

    # 4 gnarled root buttresses anchoring the base
    for i in range(4):
        ang = i * (math.pi / 2) + 0.35
        r_dir = Vector((math.cos(ang), math.sin(ang), -0.38)).normalized()
        r_up = Vector((0.0, 0.0, 1.0))
        _add_loft_along_axis(
            f"RootButtress_{i}",
            [
                (Vector((math.cos(ang) * 0.16, math.sin(ang) * 0.16, 0.34)), 0.11, 0.14, r_dir, r_up),
                (Vector((math.cos(ang) * 0.54, math.sin(ang) * 0.54, 0.06)), 0.07, 0.09, r_dir, r_up),
                (Vector((math.cos(ang) * 0.72, math.sin(ang) * 0.72, 0.01)), 0.03, 0.03, r_dir, r_up),
            ],
            bark_dark,
            parent_obj=root,
        )

    # 4 jagged scalloped foliage tiers with branch ribs and top spire
    tier_specs = [
        (1.42, 1.56, 2.82, 0.00, leaf_dark),
        (2.18, 1.24, 3.36, 0.42, leaf_mid),
        (2.96, 0.92, 3.98, 0.88, leaf_dark),
        (3.68, 0.62, 4.72, 0.24, leaf_tip),
    ]
    for idx, (z_bot, rad, z_top, rot_z, mat) in enumerate(tier_specs):
        bm = bmesh.new()
        segs = 12
        bot_ring = []
        mid_ring = []
        for i in range(segs):
            a = (i / segs) * math.tau + rot_z
            jagged = 1.18 if i % 2 == 0 else 0.76
            r_b = rad * jagged
            z_j = z_bot - (0.14 if i % 2 == 0 else 0.0)
            bot_ring.append(bm.verts.new((math.cos(a) * r_b, math.sin(a) * r_b, z_j)))
            mid_ring.append(bm.verts.new((math.cos(a) * (r_b * 0.48), math.sin(a) * (r_b * 0.48), (z_bot + z_top) * 0.52)))
        apex = bm.verts.new((0.0, 0.0, z_top))
        under_hub = bm.verts.new((0.0, 0.0, z_bot + 0.18))
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((bot_ring[i], bot_ring[ni], mid_ring[ni], mid_ring[i]))
            bm.faces.new((mid_ring[i], mid_ring[ni], apex))
            bm.faces.new((bot_ring[ni], bot_ring[i], under_hub))
        cone = _new_bmesh_obj(f"Foliage_{idx}", bm, mat=mat, flat=True)
        parent_to(cone, root)

    export_asset("pine_tree")


def build_rock():
    clear_scene()
    root = create_collection_root("RockRoot")

    rock_light = make_material("StoneGrey", srgb_color(0.46, 0.49, 0.53), roughness=0.90)
    rock_dark = make_material("StoneSlate", srgb_color(0.32, 0.35, 0.39), roughness=0.92)
    moss_mat = make_material("MossAccent", srgb_color(0.24, 0.44, 0.19), roughness=0.86)

    def add_crag(name, loc, scale, rot, mat, seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.92, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        obj.rotation_euler = rot
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for i, v in enumerate(bm.verts):
            # Angular terraced strata + crisp flat bottom at world z=0
            nx = 0.12 * math.sin(i * 1.9 + seed) + 0.06 * math.cos(v.co.y * 4.5 + seed)
            ny = 0.12 * math.cos(i * 2.3 + seed) + 0.06 * math.sin(v.co.x * 4.2 + seed)
            nz = 0.08 * math.sin((v.co.x - v.co.y) * 3.8 + seed)
            v.co.x += nx
            v.co.y += ny
            v.co.z += nz
            if v.co.z + loc[2] < 0.0:
                v.co.z = -loc[2]
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    # Stratified main peak + flanking shelf + mossy base rubble
    add_crag("BoulderMain", (0.0, 0.0, 0.56), (1.18, 0.92, 0.72), (0.08, -0.12, 0.25), rock_light, 1.1)
    add_crag("BoulderShelf", (-0.58, -0.26, 0.34), (0.72, 0.66, 0.48), (-0.18, 0.16, -0.4), rock_dark, 3.7)
    add_crag("BoulderSpur", (0.64, 0.28, 0.24), (0.52, 0.44, 0.34), (0.14, 0.22, 0.9), moss_mat, 5.4)
    add_crag("MossTuft", (-0.12, 0.22, 0.92), (0.56, 0.44, 0.16), (0.15, -0.10, 0.3), moss_mat, 2.2)

    export_asset("rock")


def build_orb():
    clear_scene()
    root = create_collection_root("OrbRoot")

    core_mat = make_material(
        "OrbCoreGold",
        srgb_color(1.0, 0.84, 0.20),
        roughness=0.14,
        metallic=0.35,
        emission=srgb_color(1.0, 0.72, 0.12),
        emission_strength=0.80,
    )
    frame_mat = make_material("OrbGimbalBrass", srgb_color(0.78, 0.62, 0.24), roughness=0.28, metallic=0.88)
    ring_mat = make_material(
        "OrbRingCyan",
        srgb_color(0.20, 0.88, 0.98),
        roughness=0.22,
        metallic=0.55,
        emission=srgb_color(0.14, 0.76, 0.95),
        emission_strength=0.45,
    )

    # Cut hexagonal double-pyramid gem crystal centered at origin
    core = _build_loft_part(
        "CrystalCore",
        [
            (-0.46, 0.0, 0.0, 0.01, 0.01, 6, 1.0),
            (-0.18, 0.0, 0.0, 0.27, 0.27, 6, 1.0),
            (0.18, 0.0, 0.0, 0.27, 0.27, 6, 1.0),
            (0.46, 0.0, 0.0, 0.01, 0.01, 6, 1.0),
        ],
        core_mat,
    )
    parent_to(core, root)

    # Metallic equatorial bezel band + twin counter-tilted energy gyro rings
    bpy.ops.mesh.primitive_torus_add(
        major_segments=16, minor_segments=6, major_radius=0.32, minor_radius=0.032, location=(0.0, 0.0, 0.0)
    )
    bezel = bpy.context.active_object
    bezel.name = "GemBezel"
    assign_material(bezel, frame_mat)
    set_flat_shading(bezel)
    parent_to(bezel, root)

    for idx, rot in enumerate(((0.55, 0.30, 0.0), (-0.48, 0.65, 0.4))):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=20,
            minor_segments=6,
            major_radius=0.50 if idx == 0 else 0.43,
            minor_radius=0.035 if idx == 0 else 0.024,
            location=(0.0, 0.0, 0.0),
        )
        ring = bpy.context.active_object
        ring.name = f"OrbitRing_{idx}"
        ring.rotation_euler = rot
        assign_material(ring, ring_mat if idx == 0 else frame_mat)
        set_flat_shading(ring)
        parent_to(ring, root)

    export_asset("orb")


def _add_loft_along_axis(name, rings, mat, parent_obj=None, flat=True):
    """Builds a faceted low-poly loft along a custom centerline [(Vector pos, rx, rz, up_vec), ...]."""
    bm = bmesh.new()
    bm_rings = []
    segs = 8
    for pos, rx, rz, fwd, up in rings:
        center = Vector(pos)
        f_dir = Vector(fwd).normalized()
        u_dir = Vector(up).normalized()
        r_dir = f_dir.cross(u_dir).normalized()
        u_dir = r_dir.cross(f_dir).normalized()
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            pt = center + r_dir * (math.cos(ang) * rx) + u_dir * (math.sin(ang) * rz)
            ring.append(bm.verts.new(pt))
        bm_rings.append(ring)

    for r_idx in range(len(bm_rings) - 1):
        r0 = bm_rings[r_idx]
        r1 = bm_rings[r_idx + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    bm.faces.new(list(reversed(bm_rings[0])))
    bm.faces.new(bm_rings[-1])
    obj = _new_bmesh_obj(name, bm, mat=mat, flat=flat)
    if parent_obj is not None:
        parent_to(obj, parent_obj)
    return obj


def build_rifle():
    """Detailed low-poly tactical M416 rifle oriented +Y forward (-Z in glTF), grip near origin."""
    clear_scene()
    root = create_collection_root("RifleRoot")

    body_tan = make_material("RifleBodyFDE", srgb_color(0.56, 0.47, 0.34), roughness=0.52, metallic=0.18)
    metal_dark = make_material("RifleMetalDark", srgb_color(0.18, 0.19, 0.22), roughness=0.35, metallic=0.82)
    steel_trim = make_material("RifleSteelTrim", srgb_color(0.38, 0.40, 0.45), roughness=0.28, metallic=0.88)
    grip_rubber = make_material("RifleGripRubber", srgb_color(0.11, 0.11, 0.13), roughness=0.82)
    holo_lens = make_material(
        "RifleHoloLens",
        srgb_color(0.95, 0.22, 0.16),
        roughness=0.14,
        emission=srgb_color(0.95, 0.18, 0.12),
        emission_strength=0.75,
    )

    def box(name, loc, size, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, size, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    def cyl(name, loc, radius, depth, mat, rot=(math.pi / 2, 0.0, 0.0), verts=10):
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    # Stepped upper & lower tactical receiver + beveled magwell
    box("UpperReceiver", (0.0, 0.06, 0.042), (0.056, 0.285, 0.052), body_tan, bevel=0.006)
    box("LowerReceiver", (0.0, 0.055, -0.002), (0.052, 0.255, 0.048), body_tan, bevel=0.005)
    box("MagwellCollar", (0.0, 0.135, -0.032), (0.048, 0.095, 0.038), body_tan, bevel=0.005)
    box("EjectionCover", (0.029, 0.075, 0.038), (0.006, 0.088, 0.026), metal_dark)
    box("ChargingHandle", (0.0, -0.085, 0.058), (0.042, 0.032, 0.014), steel_trim, bevel=0.002)
    box("ForwardAssist", (0.028, -0.025, 0.040), (0.016, 0.026, 0.018), steel_trim, rot=(0.0, 0.0, -0.35))

    # Ergonomic pistol grip + trigger guard + curved trigger
    box("PistolGrip", (0.0, -0.028, -0.068), (0.038, 0.054, 0.118), grip_rubber, rot=(0.26, 0.0, 0.0), bevel=0.006)
    box("GripPommel", (0.0, -0.042, -0.120), (0.042, 0.058, 0.018), metal_dark, rot=(0.26, 0.0, 0.0), bevel=0.003)
    box("TriggerGuardBottom", (0.0, 0.046, -0.044), (0.018, 0.068, 0.010), metal_dark)
    box("TriggerGuardFront", (0.0, 0.078, -0.028), (0.018, 0.012, 0.036), metal_dark)
    box("Trigger", (0.0, 0.042, -0.028), (0.008, 0.012, 0.026), steel_trim, rot=(-0.35, 0.0, 0.0))

    # Curved 30-round PMAG magazine with ribs & baseplate
    box("MagUpper", (0.0, 0.138, -0.078), (0.034, 0.066, 0.082), metal_dark, rot=(0.06, 0.0, 0.0), bevel=0.004)
    box("MagLower", (0.0, 0.152, -0.152), (0.033, 0.064, 0.084), metal_dark, rot=(0.22, 0.0, 0.0), bevel=0.004)
    box("MagFloorplate", (0.0, 0.162, -0.194), (0.038, 0.070, 0.014), grip_rubber, rot=(0.22, 0.0, 0.0))

    # M-LOK / Quad-Rail handguard + top Picatinny rail teeth
    cyl("HandguardCore", (0.0, 0.315, 0.036), 0.032, 0.255, body_tan, verts=8)
    box("HandguardSideRailL", (-0.030, 0.315, 0.036), (0.010, 0.235, 0.024), metal_dark, bevel=0.002)
    box("HandguardSideRailR", (0.030, 0.315, 0.036), (0.010, 0.235, 0.024), metal_dark, bevel=0.002)
    box("HandguardUnderRail", (0.0, 0.315, 0.006), (0.024, 0.225, 0.012), metal_dark, bevel=0.002)
    box("TopRailBase", (0.0, 0.190, 0.070), (0.026, 0.490, 0.012), metal_dark)
    for idx in range(13):
        ry = -0.035 + idx * 0.037
        box(f"RailNotch_{idx}", (0.0, ry, 0.077), (0.028, 0.018, 0.006), steel_trim)

    # Angled tactical foregrip on under-rail
    box("Foregrip", (0.0, 0.305, -0.028), (0.030, 0.044, 0.068), grip_rubber, rot=(-0.22, 0.0, 0.0), bevel=0.005)

    # Fluted barrel + gas block + 3-chamber muzzle brake (tip at y = +0.74, z = +0.036)
    cyl("GasBlock", (0.0, 0.455, 0.042), 0.020, 0.038, steel_trim, verts=8)
    box("FrontSightPost", (0.0, 0.455, 0.088), (0.018, 0.028, 0.026), metal_dark, bevel=0.002)
    cyl("BarrelMain", (0.0, 0.560, 0.036), 0.013, 0.240, metal_dark, verts=10)
    cyl("BarrelCrown", (0.0, 0.698, 0.036), 0.018, 0.068, steel_trim, verts=10)
    box("BrakeVent1", (0.0, 0.688, 0.036), (0.040, 0.014, 0.022), metal_dark)
    box("BrakeVent2", (0.0, 0.712, 0.036), (0.040, 0.014, 0.022), metal_dark)
    cyl("MuzzleTip", (0.0, 0.734, 0.036), 0.015, 0.016, metal_dark, verts=10)

    # Tactical Collapsible Buttstock
    cyl("BufferTube", (0.0, -0.165, 0.030), 0.019, 0.210, metal_dark, verts=10)
    box("StockBody", (0.0, -0.225, 0.018), (0.044, 0.165, 0.068), body_tan, bevel=0.006)
    box("StockCheek", (0.0, -0.215, 0.048), (0.048, 0.145, 0.022), body_tan, bevel=0.004)
    box("StockLowerStrut", (0.0, -0.220, -0.028), (0.028, 0.150, 0.024), metal_dark, rot=(0.18, 0.0, 0.0))
    box("StockButtpad", (0.0, -0.312, -0.002), (0.046, 0.022, 0.118), grip_rubber, bevel=0.004)

    # EOTech-style Holographic Optic + Rear Flip Sight
    box("RearSightBase", (0.0, -0.045, 0.090), (0.026, 0.032, 0.022), metal_dark, bevel=0.002)
    box("HoloMount", (0.0, 0.075, 0.088), (0.036, 0.082, 0.018), metal_dark, bevel=0.003)
    box("HoloHoodTop", (0.0, 0.078, 0.126), (0.044, 0.066, 0.010), body_tan, bevel=0.002)
    box("HoloHoodL", (-0.018, 0.078, 0.110), (0.008, 0.066, 0.034), body_tan)
    box("HoloHoodR", (0.018, 0.078, 0.110), (0.008, 0.066, 0.034), body_tan)
    box("HoloGlass", (0.0, 0.078, 0.110), (0.026, 0.008, 0.024), holo_lens)

    export_asset("rifle")


def build_pistol():
    """Detailed low-poly tactical P92 sidearm oriented +Y forward (-Z in glTF), grip near origin."""
    clear_scene()
    root = create_collection_root("PistolRoot")

    slide_steel = make_material("PistolSlideSteel", srgb_color(0.20, 0.22, 0.26), roughness=0.32, metallic=0.84)
    frame_poly = make_material("PistolFramePolymer", srgb_color(0.13, 0.14, 0.16), roughness=0.72, metallic=0.08)
    grip_tex = make_material("PistolGripTexture", srgb_color(0.08, 0.08, 0.10), roughness=0.86)
    chrome_mat = make_material("PistolBarrelChrome", srgb_color(0.70, 0.72, 0.76), roughness=0.22, metallic=0.92)
    tritium = make_material(
        "PistolSightGlow",
        srgb_color(0.25, 0.95, 0.45),
        roughness=0.18,
        emission=srgb_color(0.25, 0.95, 0.45),
        emission_strength=0.75,
    )

    def box(name, loc, size, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, size, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    def cyl(name, loc, radius, depth, mat, rot=(math.pi / 2, 0.0, 0.0), verts=10):
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    # Beveled slide with rear serrations & exposed chrome barrel chamber
    box("SlideFront", (0.0, 0.155, 0.042), (0.036, 0.130, 0.042), slide_steel, bevel=0.005)
    box("SlideRear", (0.0, 0.000, 0.042), (0.037, 0.105, 0.042), slide_steel, bevel=0.005)
    box("ChamberHood", (0.0, 0.072, 0.044), (0.032, 0.048, 0.036), chrome_mat, bevel=0.003)
    for idx in range(4):
        sy = -0.038 + idx * 0.012
        box(f"SlideSerration_{idx}", (0.0, sy, 0.043), (0.039, 0.005, 0.030), frame_poly)

    # Hammer + Tritium 3-dot front/rear sights
    box("Hammer", (0.0, -0.056, 0.030), (0.012, 0.018, 0.022), chrome_mat, rot=(-0.45, 0.0, 0.0))
    box("RearSight", (0.0, -0.036, 0.068), (0.022, 0.016, 0.012), frame_poly, bevel=0.002)
    box("RearDotL", (-0.007, -0.044, 0.069), (0.004, 0.004, 0.004), tritium)
    box("RearDotR", (0.007, -0.044, 0.069), (0.004, 0.004, 0.004), tritium)
    box("FrontSight", (0.0, 0.206, 0.067), (0.007, 0.014, 0.011), frame_poly)
    box("FrontDot", (0.0, 0.199, 0.069), (0.004, 0.004, 0.004), tritium)

    # Exposed stainless inner barrel extending to muzzle y = +0.265
    cyl("InnerBarrel", (0.0, 0.220, 0.040), 0.011, 0.088, chrome_mat, verts=10)
    cyl("RecoilRod", (0.0, 0.185, 0.020), 0.008, 0.068, chrome_mat, verts=8)

    # Polymer lower dust cover + under-rail + trigger guard + curved trigger
    box("LowerFrame", (0.0, 0.075, 0.010), (0.034, 0.230, 0.028), frame_poly, bevel=0.004)
    box("UnderRail", (0.0, 0.165, -0.006), (0.026, 0.068, 0.010), frame_poly)
    box("BeaverTail", (0.0, -0.052, 0.018), (0.028, 0.026, 0.016), frame_poly, bevel=0.003)
    box("GuardBottom", (0.0, 0.064, -0.032), (0.016, 0.058, 0.009), frame_poly)
    box("GuardFront", (0.0, 0.092, -0.016), (0.016, 0.010, 0.034), frame_poly)
    box("Trigger", (0.0, 0.058, -0.016), (0.008, 0.010, 0.024), chrome_mat, rot=(-0.38, 0.0, 0.0))

    # Ergonomic raked grip + side grip panels + mag basepad
    box("GripCore", (0.0, -0.014, -0.058), (0.032, 0.056, 0.114), frame_poly, rot=(0.24, 0.0, 0.0), bevel=0.005)
    box("GripPanel", (0.0, -0.014, -0.056), (0.036, 0.042, 0.086), grip_tex, rot=(0.24, 0.0, 0.0), bevel=0.003)
    box("MagBasePad", (0.0, -0.028, -0.114), (0.035, 0.062, 0.016), slide_steel, rot=(0.24, 0.0, 0.0), bevel=0.003)

    export_asset("pistol")


def build_store_house():
    """Detailed low-poly Frontier Supply Outpost oriented +Y front (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("StoreHouseRoot")

    floor_mat = make_material("ShopFloor", srgb_color(0.38, 0.40, 0.44), roughness=0.90)
    wall_mat = make_material("ShopWall", srgb_color(0.86, 0.78, 0.64), roughness=0.82)
    trim_wood = make_material("ShopWood", srgb_color(0.44, 0.25, 0.13), roughness=0.84)
    plank_mat = make_material("ShopPlank", srgb_color(0.58, 0.37, 0.19), roughness=0.82)
    roof_mat = make_material("ShopRoof", srgb_color(0.16, 0.42, 0.30), roughness=0.68)
    roof_rib = make_material("ShopRoofTrim", srgb_color(0.12, 0.30, 0.22), roughness=0.72)
    awning_a = make_material("AwningGreen", srgb_color(0.14, 0.60, 0.32), roughness=0.65)
    awning_b = make_material("AwningCream", srgb_color(0.95, 0.92, 0.84), roughness=0.65)
    iron_mat = make_material("ShopIron", srgb_color(0.18, 0.20, 0.22), roughness=0.45, metallic=0.78)
    crate_mat = make_material("ShopCrate", srgb_color(0.68, 0.50, 0.26), roughness=0.80)
    sign_mat = make_material(
        "ShopSign",
        srgb_color(0.98, 0.80, 0.20),
        roughness=0.25,
        emission=srgb_color(0.98, 0.75, 0.15),
        emission_strength=0.75,
    )
    window_mat = make_material("ShopInterior", srgb_color(0.10, 0.14, 0.20), roughness=0.55)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Stone porch foundation & wooden front steps
    add_box("BaseDeck", (0.0, 0.22, 0.10), (4.85, 4.35, 0.20), floor_mat, bevel=0.02)
    add_box("PorchStep1", (0.0, 2.52, 0.06), (2.20, 0.34, 0.12), plank_mat, bevel=0.01)
    add_box("PorchDeckWood", (0.0, 1.92, 0.21), (4.55, 0.82, 0.05), plank_mat)

    # Cabin walls with exterior timber corner posts & wall siding slats
    add_box("WallBack", (0.0, -1.45, 1.38), (4.20, 0.26, 2.38), wall_mat)
    add_box("WallLeft", (-1.96, 0.0, 1.38), (0.26, 3.16, 2.38), wall_mat)
    add_box("WallRight", (1.96, 0.0, 1.38), (0.26, 3.16, 2.38), wall_mat)
    add_box("WallFrontLow", (0.0, 1.45, 0.64), (3.68, 0.26, 0.90), wall_mat)
    add_box("WallFrontTop", (0.0, 1.45, 2.28), (3.68, 0.26, 0.56), wall_mat)
    add_box("ShopWindowBackdrop", (0.0, 1.28, 1.48), (3.45, 0.10, 1.12), window_mat)

    for px in (-2.04, 2.04):
        for py in (-1.52, 1.52):
            add_box(f"CornerBeam_{px:.1f}_{py:.1f}", (px, py, 1.38), (0.20, 0.20, 2.46), trim_wood, bevel=0.01)
    for idx in range(5):
        z_slat = 0.42 + idx * 0.45
        add_box(f"SideSlatL_{idx}", (-2.10, 0.0, z_slat), (0.05, 2.95, 0.10), plank_mat)
        add_box(f"SideSlatR_{idx}", (2.10, 0.0, z_slat), (0.05, 2.95, 0.10), plank_mat)

    # Side display windows + shutters + counter ledge
    for side in (-1, 1):
        add_box(f"SideWin_{side}", (side * 2.11, 0.15, 1.45), (0.06, 1.15, 0.85), window_mat)
        add_box(f"SideWinFrame_{side}", (side * 2.13, 0.15, 1.45), (0.05, 1.28, 0.96), trim_wood)
        add_box(f"Shutter_{side}a", (side * 2.13, -0.58, 1.45), (0.05, 0.22, 0.90), awning_a)
        add_box(f"Shutter_{side}b", (side * 2.13, 0.88, 1.45), (0.05, 0.22, 0.90), awning_a)

    # Service counter, porch posts & iron awning braces + supply crates
    add_box("ServiceCounter", (0.0, 1.62, 1.10), (3.72, 0.58, 0.14), plank_mat, bevel=0.015)
    add_box("PostLeft", (-1.95, 2.12, 1.32), (0.18, 0.18, 2.26), trim_wood, bevel=0.01)
    add_box("PostRight", (1.95, 2.12, 1.32), (0.18, 0.18, 2.26), trim_wood, bevel=0.01)
    add_box("PorchCrate1", (-1.52, 2.02, 0.46), (0.52, 0.48, 0.46), crate_mat, rot=(0.0, 0.0, 0.18), bevel=0.01)
    add_box("PorchCrate2", (1.48, 2.00, 0.42), (0.48, 0.46, 0.38), crate_mat, rot=(0.0, 0.0, -0.22), bevel=0.01)

    for idx in range(6):
        x_pos = -1.65 + idx * 0.66
        add_box(
            f"AwningStripe_{idx}",
            (x_pos, 1.94, 2.18),
            (0.65, 1.08, 0.10),
            awning_a if idx % 2 == 0 else awning_b,
            rot=(-0.28, 0.0, 0.0),
            bevel=0.01,
        )
    for sx in (-1.95, 1.95):
        add_box(f"AwningBracket_{sx:.1f}", (sx, 1.78, 2.00), (0.07, 0.72, 0.07), iron_mat, rot=(0.55, 0.0, 0.0))

    # Pitched hipped roof + corrugated ribs + stove pipe chimney + glowing supply sign
    bpy.ops.mesh.primitive_cone_add(
        vertices=4, radius1=3.48, radius2=0.14, depth=1.45, location=(0.0, 0.06, 3.28), rotation=(0.0, 0.0, math.pi / 4)
    )
    roof = bpy.context.active_object
    roof.name = "Roof"
    roof.scale = (1.06, 0.96, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    assign_material(roof, roof_mat)
    set_flat_shading(roof)
    parent_to(roof, root)

    add_box("RoofFasciaFront", (0.0, 1.66, 2.58), (4.65, 0.16, 0.18), trim_wood)
    add_box("RoofFasciaBack", (0.0, -1.58, 2.58), (4.65, 0.16, 0.18), trim_wood)
    add_box("RoofRidgeCap", (0.0, 0.06, 3.98), (0.36, 0.36, 0.14), roof_rib, rot=(0.0, 0.0, math.pi / 4))

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.16, depth=0.95, location=(1.25, -0.75, 3.35))
    chimney = bpy.context.active_object
    chimney.name = "StoreChimney"
    assign_material(chimney, iron_mat)
    set_flat_shading(chimney)
    parent_to(chimney, root)

    add_box("SignBoard", (0.0, 1.72, 2.78), (2.45, 0.16, 0.56), trim_wood, bevel=0.02)
    add_box("SignTrim", (0.0, 1.78, 2.78), (2.26, 0.08, 0.44), iron_mat)
    add_box("SignGlow", (0.0, 1.82, 2.78), (2.06, 0.05, 0.34), sign_mat)

    export_asset("store_house")


def build_vehicle():
    """Detailed low-poly PUBG-style Nomad off-road buggy oriented +Y forward (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("VehicleRoot")

    body_mat = make_material("BuggyOlive", srgb_color(0.30, 0.38, 0.22), roughness=0.48, metallic=0.22)
    body_accent = make_material("BuggySand", srgb_color(0.62, 0.52, 0.32), roughness=0.55)
    cage_mat = make_material("RollCageDark", srgb_color(0.14, 0.15, 0.18), roughness=0.42, metallic=0.76)
    tire_mat = make_material("TireRubber", srgb_color(0.08, 0.08, 0.09), roughness=0.90)
    rim_mat = make_material("WheelRim", srgb_color(0.62, 0.65, 0.70), roughness=0.30, metallic=0.84)
    seat_mat = make_material("SeatTan", srgb_color(0.48, 0.30, 0.16), roughness=0.78)
    chrome_mat = make_material("BuggyChrome", srgb_color(0.75, 0.78, 0.82), roughness=0.22, metallic=0.90)
    light_mat = make_material(
        "Headlight",
        srgb_color(1.0, 0.95, 0.72),
        roughness=0.14,
        emission=srgb_color(1.0, 0.92, 0.65),
        emission_strength=1.2,
    )
    tail_mat = make_material(
        "Taillight",
        srgb_color(0.95, 0.16, 0.12),
        roughness=0.2,
        emission=srgb_color(0.95, 0.14, 0.10),
        emission_strength=0.9,
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Tapered buggy chassis tub, sloped nose hood & rear engine deck
    add_box("ChassisTub", (0.0, -0.05, 0.48), (1.38, 2.85, 0.32), body_mat, bevel=0.04)
    add_box("SkidPlate", (0.0, 1.48, 0.36), (0.86, 0.56, 0.12), cage_mat, rot=(-0.48, 0.0, 0.0), bevel=0.02)
    add_box("HoodMain", (0.0, 1.02, 0.74), (1.16, 0.98, 0.20), body_mat, rot=(-0.18, 0.0, 0.0), bevel=0.03)
    add_box("HoodStripe", (0.0, 1.02, 0.85), (0.42, 0.86, 0.03), body_accent, rot=(-0.18, 0.0, 0.0))
    add_box("FrontGrille", (0.0, 1.54, 0.60), (0.88, 0.10, 0.22), cage_mat, bevel=0.01)
    add_box("BullBarMain", (0.0, 1.66, 0.54), (1.36, 0.12, 0.10), cage_mat, bevel=0.02)
    add_box("BullBarLoop", (0.0, 1.64, 0.72), (0.96, 0.08, 0.08), cage_mat, bevel=0.015)

    # Cockpit dashboard, steering wheel & bucket seats
    add_box("Dashboard", (0.0, 0.42, 0.82), (1.14, 0.22, 0.26), cage_mat, bevel=0.02)
    add_box("SeatBottom", (0.0, -0.18, 0.68), (0.78, 0.52, 0.16), seat_mat, bevel=0.03)
    add_box("SeatBack", (0.0, -0.44, 0.96), (0.74, 0.16, 0.48), seat_mat, rot=(-0.16, 0.0, 0.0), bevel=0.03)
    add_box("SeatHeadrest", (0.0, -0.50, 1.24), (0.38, 0.12, 0.20), seat_mat, bevel=0.02)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=14, minor_segments=6, major_radius=0.16, minor_radius=0.024, location=(0.0, 0.24, 0.96), rotation=(-0.55, 0.0, 0.0)
    )
    sw = bpy.context.active_object
    sw.name = "BuggySteering"
    assign_material(sw, cage_mat)
    set_flat_shading(sw)
    parent_to(sw, root)

    # Rear engine cage, cylinder heads, twin exhaust headers & angled spare tire
    add_box("EngineBlock", (0.0, -1.10, 0.78), (0.82, 0.76, 0.42), cage_mat, bevel=0.03)
    add_box("EngineCover", (0.0, -1.08, 0.98), (1.18, 0.72, 0.14), body_mat, bevel=0.02)
    for side in (-1, 1):
        add_box(f"FenderFlare_{side}", (side * 0.72, 1.04, 0.72), (0.30, 0.72, 0.09), cage_mat, bevel=0.015)
        add_box(f"RearFlare_{side}", (side * 0.72, -1.04, 0.76), (0.30, 0.78, 0.10), cage_mat, bevel=0.015)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=8, radius=0.048, depth=0.52, location=(side * 0.34, -1.52, 0.86), rotation=(1.15, 0.0, side * 0.12)
        )
        ex = bpy.context.active_object
        ex.name = f"Exhaust_{side}"
        assign_material(ex, chrome_mat)
        set_flat_shading(ex)
        parent_to(ex, root)

        # Tubular roll cage + A/B/C pillars
        add_box(f"PillarFront_{side}", (side * 0.56, 0.50, 1.16), (0.075, 0.075, 0.94), cage_mat, rot=(-0.28, 0.0, 0.0), bevel=0.01)
        add_box(f"PillarRear_{side}", (side * 0.56, -0.74, 1.18), (0.075, 0.075, 0.90), cage_mat, rot=(0.18, 0.0, 0.0), bevel=0.01)
        add_box(f"CageStrutBack_{side}", (side * 0.52, -1.16, 1.24), (0.065, 0.065, 0.78), cage_mat, rot=(0.72, 0.0, 0.0), bevel=0.01)
        add_box(f"RoofRail_{side}", (side * 0.56, -0.12, 1.56), (0.075, 1.22, 0.075), cage_mat, bevel=0.01)
        add_box(f"SideSill_{side}", (side * 0.66, 0.0, 0.44), (0.08, 1.68, 0.09), cage_mat, bevel=0.01)

        add_box(f"Headlight_{side}", (side * 0.44, 1.56, 0.68), (0.20, 0.07, 0.12), light_mat, bevel=0.01)
        add_box(f"Taillight_{side}", (side * 0.44, -1.52, 0.72), (0.18, 0.06, 0.10), tail_mat)

    add_box("RoofCrossFront", (0.0, 0.38, 1.56), (1.18, 0.075, 0.075), cage_mat, bevel=0.01)
    add_box("RoofCrossRear", (0.0, -0.62, 1.56), (1.18, 0.075, 0.075), cage_mat, bevel=0.01)
    add_box("RoofLightBar", (0.0, 0.42, 1.65), (0.86, 0.10, 0.09), light_mat, bevel=0.01)

    # 4 off-road wheels with hubcaps (preserving Tire_*/Rim_* names)
    wheel_spots = [
        ("FL", -0.84, 1.04),
        ("FR", 0.84, 1.04),
        ("RL", -0.86, -1.04),
        ("RR", 0.86, -1.04),
    ]
    for label, wx, wy in wheel_spots:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.41, depth=0.31, location=(wx, wy, 0.41), rotation=(0.0, math.pi / 2, 0.0)
        )
        tire = bpy.context.active_object
        tire.name = f"Tire_{label}"
        assign_material(tire, tire_mat)
        set_flat_shading(tire)
        parent_to(tire, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.23, depth=0.33, location=(wx, wy, 0.41), rotation=(0.0, math.pi / 2, 0.0)
        )
        rim = bpy.context.active_object
        rim.name = f"Rim_{label}"
        assign_material(rim, rim_mat)
        set_flat_shading(rim)
        parent_to(rim, root)

    export_asset("vehicle")


def build_tank():
    """Detailed low-poly Composite MBT with rotatable TankTurret & TankMuzzle (+Y forward -> -Z in glTF)."""
    clear_scene()
    root = create_collection_root("TankRoot")

    armor_green = make_material("TankArmor", srgb_color(0.25, 0.31, 0.20), roughness=0.56, metallic=0.28)
    armor_dark = make_material("TankTrim", srgb_color(0.14, 0.16, 0.14), roughness=0.48, metallic=0.58)
    era_mat = make_material("TankERA", srgb_color(0.20, 0.25, 0.17), roughness=0.52, metallic=0.35)
    tread_mat = make_material("TankTreads", srgb_color(0.08, 0.08, 0.09), roughness=0.90)
    barrel_mat = make_material("TankBarrel", srgb_color(0.20, 0.23, 0.19), roughness=0.36, metallic=0.76)
    accent_mat = make_material("TankStripe", srgb_color(0.80, 0.58, 0.16), roughness=0.44)
    light_mat = make_material(
        "TankHeadlight",
        srgb_color(1.0, 0.94, 0.70),
        roughness=0.14,
        emission=srgb_color(1.0, 0.90, 0.60),
        emission_strength=1.1,
    )

    def add_box(name, loc, scale, mat, parent_obj, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, parent_obj)
        return obj

    # Armored Composite Hull, Upper/Lower Glacis + Reactive Armor Bricks
    add_box("HullMain", (0.0, -0.05, 0.68), (1.92, 3.76, 0.68), armor_green, root, bevel=0.04)
    add_box("HullGlacisUp", (0.0, 1.88, 0.76), (1.84, 0.74, 0.34), armor_dark, root, rot=(0.38, 0.0, 0.0), bevel=0.03)
    add_box("HullGlacisLow", (0.0, 2.02, 0.44), (1.80, 0.44, 0.34), armor_dark, root, rot=(-0.48, 0.0, 0.0), bevel=0.02)
    add_box("EngineDeck", (0.0, -1.42, 1.06), (1.66, 0.96, 0.12), armor_dark, root, bevel=0.02)
    for gx in (-0.52, 0.0, 0.52):
        add_box(f"EngineGrill_{gx:.1f}", (gx, -1.42, 1.13), (0.40, 0.74, 0.04), tread_mat, root)
        add_box(f"FrontERA_{gx:.1f}", (gx, 1.92, 0.88), (0.44, 0.24, 0.10), era_mat, root, rot=(0.38, 0.0, 0.0), bevel=0.01)

    # Left & Right Armored Side Skirts, Track Runs & Road Wheels
    for side in (-1, 1):
        add_box(f"SideSkirt_{side}", (side * 1.18, 0.0, 0.64), (0.34, 4.10, 0.50), armor_green, root, bevel=0.03)
        for sx in range(5):
            sy = -1.40 + sx * 0.70
            add_box(f"SkirtERA_{side}_{sx}", (side * 1.37, sy, 0.66), (0.08, 0.58, 0.36), era_mat, root, bevel=0.01)
        add_box(f"TrackBelt_{side}", (side * 1.15, 0.0, 0.36), (0.48, 3.98, 0.66), tread_mat, root, bevel=0.04)

        for wy in (-1.52, -0.76, 0.0, 0.76, 1.52):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=12,
                radius=0.31,
                depth=0.52,
                location=(side * 1.15, wy, 0.32),
                rotation=(0.0, math.pi / 2, 0.0),
            )
            wheel = bpy.context.active_object
            wheel.name = f"RoadWheel_{side}_{wy:.2f}"
            assign_material(wheel, armor_dark)
            set_flat_shading(wheel)
            parent_to(wheel, root)

        add_box(f"Headlight_{side}", (side * 0.68, 2.04, 0.88), (0.20, 0.09, 0.14), light_mat, root, bevel=0.01)
        add_box(f"TowHook_{side}", (side * 0.56, 2.18, 0.46), (0.12, 0.16, 0.12), armor_dark, root)

    # Rotatable Turret Pivot (exact origin so world coordinates match Tank.js)
    turret_pivot = bpy.data.objects.new("TankTurret", None)
    turret_pivot.location = (0.0, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(turret_pivot)
    turret_pivot.parent = root

    add_box("TurretMain", (0.0, 0.08, 1.44), (1.62, 1.98, 0.62), armor_green, turret_pivot, bevel=0.06)
    add_box("TurretMantlet", (0.0, 1.12, 1.42), (0.88, 0.36, 0.44), armor_dark, turret_pivot, bevel=0.03)
    for side in (-1, 1):
        add_box(f"TurretCheek_{side}", (side * 0.58, 0.98, 1.44), (0.58, 0.56, 0.54), era_mat, turret_pivot, rot=(0.18, 0.0, side * -0.28), bevel=0.02)
        add_box(f"SmokeDischarger_{side}", (side * 0.86, 0.48, 1.46), (0.14, 0.24, 0.20), armor_dark, turret_pivot, rot=(0.35, 0.0, side * -0.4))
    add_box("TurretBustle", (0.0, -1.04, 1.48), (1.28, 0.68, 0.50), armor_dark, turret_pivot, bevel=0.03)
    add_box("TurretStripe", (0.0, 0.08, 1.76), (1.24, 0.26, 0.04), accent_mat, turret_pivot)

    # Commander Cupola + Pintle MG
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.28, depth=0.24, location=(-0.38, -0.18, 1.84)
    )
    cupola = bpy.context.active_object
    cupola.name = "CommanderCupola"
    assign_material(cupola, armor_dark)
    set_flat_shading(cupola)
    parent_to(cupola, turret_pivot)
    add_box("PintleMG", (-0.38, 0.26, 2.02), (0.08, 0.68, 0.10), tread_mat, turret_pivot, bevel=0.01)

    # 120mm Smoothbore Cannon + Bore Evacuator + Slotted Muzzle Brake + TankMuzzle
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.10, depth=2.28, location=(0.0, 2.22, 1.42), rotation=(math.pi / 2, 0.0, 0.0)
    )
    barrel = bpy.context.active_object
    barrel.name = "CannonBarrel"
    assign_material(barrel, barrel_mat)
    set_flat_shading(barrel)
    parent_to(barrel, turret_pivot)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.15, depth=0.46, location=(0.0, 1.82, 1.42), rotation=(math.pi / 2, 0.0, 0.0)
    )
    evac = bpy.context.active_object
    evac.name = "BoreEvacuator"
    assign_material(evac, armor_dark)
    set_flat_shading(evac)
    parent_to(evac, turret_pivot)

    add_box("MuzzleBrake", (0.0, 3.36, 1.42), (0.28, 0.28, 0.24), armor_dark, turret_pivot, bevel=0.03)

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
    """Stylized low-poly zombie rigged with fixed Idle, Walk, Attack & Death NLA animations (+Y forward -> -Z in glTF)."""
    clear_scene()
    bpy.context.scene.render.fps = 30

    skin_mat = make_material("ZombieSkin", srgb_color(0.42, 0.58, 0.34), roughness=0.76)
    skin_dark = make_material("ZombieSkinBruise", srgb_color(0.28, 0.38, 0.24), roughness=0.82)
    shirt_mat = make_material("ZombieShirt", srgb_color(0.26, 0.24, 0.30), roughness=0.88)
    vest_mat = make_material("ZombieVestTorn", srgb_color(0.32, 0.30, 0.22), roughness=0.86)
    pants_mat = make_material("ZombiePants", srgb_color(0.18, 0.20, 0.24), roughness=0.88)
    boot_mat = make_material("ZombieBoot", srgb_color(0.14, 0.12, 0.11), roughness=0.78)
    tooth_mat = make_material("ZombieTeeth", srgb_color(0.86, 0.82, 0.68), roughness=0.55)
    eye_mat = make_material(
        "ZombieEyes",
        srgb_color(0.98, 0.20, 0.14),
        roughness=0.18,
        emission=srgb_color(0.98, 0.16, 0.10),
        emission_strength=1.3,
    )

    bpy.ops.object.armature_add(enter_editmode=True, location=(0.0, 0.0, 0.0))
    arm = bpy.context.active_object
    arm.name = "ZombieRig"
    edit_bones = arm.data.edit_bones
    edit_bones.remove(edit_bones[0])

    def add_bone(b_name, head, tail, parent=None, align_z=(0.0, 1.0, 0.0)):
        bone = edit_bones.new(b_name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        bone.align_roll(Vector(align_z))
        if parent:
            bone.parent = parent
        return bone

    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.72), (0.0, 0.0, 0.86), align_z=(0.0, -1.0, 0.0))
    b_torso = add_bone("Torso", (0.0, 0.0, 0.86), (0.0, 0.0, 1.32), b_pelvis, align_z=(0.0, -1.0, 0.0))
    add_bone("Head", (0.0, 0.0, 1.32), (0.0, 0.0, 1.70), b_torso, align_z=(0.0, -1.0, 0.0))
    add_bone("Arm_L", (-0.25, 0.0, 1.24), (-0.29, 0.0, 0.76), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Arm_R", (0.25, 0.0, 1.24), (0.29, 0.0, 0.76), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Leg_L", (-0.12, 0.0, 0.74), (-0.12, 0.0, 0.04), b_pelvis, align_z=(0.0, 1.0, 0.0))
    add_bone("Leg_R", (0.12, 0.0, 0.74), (0.12, 0.0, 0.04), b_pelvis, align_z=(0.0, 1.0, 0.0))

    bpy.ops.object.mode_set(mode="OBJECT")

    # Sculpted hips + gaunt hunched torso + tattered jacket lapels
    hips = _build_loft_part(
        "ZPelvisMesh",
        [
            (0.68, 0.0, 0.0, 0.175, 0.112, 10, 1.0),
            (0.84, 0.0, 0.0, 0.170, 0.108, 10, 1.0),
        ],
        pants_mat,
    )
    _attach_to_bone(hips, arm, "Pelvis")

    torso = _build_loft_part(
        "ZTorsoMesh",
        [
            (0.82, 0.0, 0.0, 0.160, 0.105, 10, 1.0),
            (1.06, 0.0, 0.010, 0.205, 0.128, 10, 0.96),
            (1.26, 0.0, 0.015, 0.220, 0.132, 10, 0.94),
            (1.36, 0.0, 0.008, 0.092, 0.082, 10, 1.0),
        ],
        shirt_mat,
    )
    _attach_to_bone(torso, arm, "Torso")

    for side in (-1, 1):
        lapel = _add_box_part(
            f"ZLapel_{side}", (side * 0.115, 0.04, 1.12), (0.11, 0.22, 0.36),
            vest_mat, rot=(0.05, side * -0.08, 0.0), bevel=0.006
        )
        _attach_to_bone(lapel, arm, "Torso")

    # Asymmetric tattered zombie legs & heavy boots
    for side_label, side in (("L", -1), ("R", 1)):
        leg_bone = f"Leg_{side_label}"
        leg = _build_loft_part(
            f"ZLeg_{side_label}",
            [
                (0.16, side * 0.12, 0.0, 0.068, 0.072, 8, 1.0),
                (0.48, side * 0.12, 0.006, 0.082, 0.088, 8, 1.0),
                (0.75, side * 0.11, 0.0, 0.092, 0.098, 8, 1.0),
            ],
            pants_mat,
        )
        _attach_to_bone(leg, arm, leg_bone)

        boot = _add_box_part(
            f"ZFoot_{side_label}", (side * 0.12, 0.035, 0.10), (0.125, 0.24, 0.18),
            boot_mat, bevel=0.012
        )
        _attach_to_bone(boot, arm, leg_bone)

    # Clawed outstretched zombie arms + torn sleeves + gaunt fingers
    for side_label, side in (("L", -1), ("R", 1)):
        arm_bone = f"Arm_{side_label}"
        sleeve = _build_loft_part(
            f"ZSleeve_{side_label}",
            [
                (1.06, side * 0.27, 0.0, 0.072, 0.072, 8, 1.0),
                (1.24, side * 0.24, 0.0, 0.076, 0.076, 8, 1.0),
            ],
            shirt_mat,
        )
        _attach_to_bone(sleeve, arm, arm_bone)

        fore = _build_loft_part(
            f"ZArm_{side_label}",
            [
                (0.80, side * 0.29, 0.01, 0.044, 0.046, 8, 1.0),
                (1.06, side * 0.27, 0.0, 0.056, 0.058, 8, 1.0),
            ],
            skin_mat,
        )
        _attach_to_bone(fore, arm, arm_bone)

        claw = _add_box_part(
            f"ZClaw_{side_label}", (side * 0.29, 0.02, 0.74), (0.052, 0.076, 0.11),
            skin_dark, rot=(0.18, 0.0, 0.0), bevel=0.008
        )
        _attach_to_bone(claw, arm, arm_bone)

    # Angular Zombie Head, sunken cheeks, slack jaw, snaggleteeth & glowing red eyes
    zhead = _build_loft_part(
        "ZHead",
        [
            (1.36, 0.0, 0.018, 0.088, 0.098, 9, 0.85),
            (1.48, 0.0, 0.012, 0.125, 0.135, 9, 0.92),
            (1.62, 0.0, 0.004, 0.120, 0.130, 9, 0.98),
            (1.70, 0.0, -0.006, 0.085, 0.092, 9, 1.0),
        ],
        skin_mat,
    )
    _attach_to_bone(zhead, arm, "Head")

    jaw = _add_box_part("ZJaw", (0.0, 0.09, 1.385), (0.11, 0.09, 0.075), skin_dark, rot=(0.18, 0.0, 0.0), bevel=0.008)
    _attach_to_bone(jaw, arm, "Head")
    for tx in (-0.032, 0.0, 0.032):
        tooth = _add_box_part(f"ZTooth_{tx:.2f}", (tx, 0.125, 1.425), (0.016, 0.016, 0.024), tooth_mat)
        _attach_to_bone(tooth, arm, "Head")

    for side in (-1, 1):
        socket = _add_box_part(f"ZEyeSocket_{side}", (side * 0.052, 0.122, 1.535), (0.055, 0.025, 0.045), skin_dark)
        _attach_to_bone(socket, arm, "Head")
        eye = _add_box_part(f"ZEye_{side}", (side * 0.052, 0.132, 1.535), (0.034, 0.022, 0.028 if side < 0 else 0.034), eye_mat)
        _attach_to_bone(eye, arm, "Head")

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    arm.animation_data_create()

    # Idle (hunched forward, arms hanging/twitched forward)
    _author_action(arm, "Idle", [
        (1, {"Torso": {"rot": (-0.14, 0.0, 0.06)}, "Head": {"rot": (-0.08, 0.0, -0.14)}, "Arm_L": {"rot": (1.15, 0.0, 0.08)}, "Arm_R": {"rot": (1.02, 0.0, -0.08)}}),
        (24, {"Torso": {"rot": (-0.20, 0.0, -0.06)}, "Head": {"rot": (-0.14, 0.0, 0.12)}, "Arm_L": {"rot": (1.28, 0.0, 0.10)}, "Arm_R": {"rot": (1.16, 0.0, -0.10)}}),
        (48, {"Torso": {"rot": (-0.14, 0.0, 0.06)}, "Head": {"rot": (-0.08, 0.0, -0.14)}, "Arm_L": {"rot": (1.15, 0.0, 0.08)}, "Arm_R": {"rot": (1.02, 0.0, -0.08)}}),
    ])

    # Shambling Walk (hunched forward, arms stretched forward toward survivor!)
    _author_action(arm, "Walk", [
        (1, {"Pelvis": {"loc": (0.0, -0.03, 0.0)}, "Torso": {"rot": (-0.22, 0.0, 0.08)}, "Head": {"rot": (0.10, 0.0, -0.12)}, "Leg_L": {"rot": (0.54, 0.0, 0.0)}, "Leg_R": {"rot": (-0.54, 0.0, 0.0)}, "Arm_L": {"rot": (1.42, 0.0, 0.06)}, "Arm_R": {"rot": (1.22, 0.0, -0.06)}}),
        (14, {"Pelvis": {"loc": (0.0, 0.04, 0.0)}, "Torso": {"rot": (-0.24, 0.0, -0.08)}, "Head": {"rot": (0.06, 0.0, 0.12)}, "Leg_L": {"rot": (-0.54, 0.0, 0.0)}, "Leg_R": {"rot": (0.54, 0.0, 0.0)}, "Arm_L": {"rot": (1.22, 0.0, 0.06)}, "Arm_R": {"rot": (1.42, 0.0, -0.06)}}),
        (28, {"Pelvis": {"loc": (0.0, -0.03, 0.0)}, "Torso": {"rot": (-0.22, 0.0, 0.08)}, "Head": {"rot": (0.10, 0.0, -0.12)}, "Leg_L": {"rot": (0.54, 0.0, 0.0)}, "Leg_R": {"rot": (-0.54, 0.0, 0.0)}, "Arm_L": {"rot": (1.42, 0.0, 0.06)}, "Arm_R": {"rot": (1.22, 0.0, -0.06)}}),
    ])

    # Attack swipe lunge
    _author_action(arm, "Attack", [
        (1, {"Torso": {"rot": (0.18, 0.0, 0.0)}, "Arm_L": {"rot": (2.10, 0.0, 0.20)}, "Arm_R": {"rot": (2.10, 0.0, -0.20)}}),
        (8, {"Torso": {"rot": (-0.42, 0.0, 0.0)}, "Arm_L": {"rot": (0.72, 0.0, 0.08)}, "Arm_R": {"rot": (0.72, 0.0, -0.08)}}),
        (16, {"Torso": {"rot": (-0.18, 0.0, 0.0)}, "Arm_L": {"rot": (1.35, 0.0, 0.10)}, "Arm_R": {"rot": (1.35, 0.0, -0.10)}}),
    ])

    # Death collapse backward onto ground
    _author_action(arm, "Death", [
        (1, {"Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (1.20, 0.0, 0.20)}, "Arm_R": {"rot": (1.20, 0.0, -0.20)}}),
        (10, {"Pelvis": {"loc": (0.0, -0.25, -0.20), "rot": (0.78, 0.0, 0.10)}, "Arm_L": {"rot": (0.40, 0.0, 0.50)}, "Arm_R": {"rot": (0.40, 0.0, -0.50)}}),
        (20, {"Pelvis": {"loc": (0.0, -0.58, -0.45), "rot": (1.52, 0.0, 0.14)}, "Arm_L": {"rot": (-0.20, 0.0, 0.65)}, "Arm_R": {"rot": (-0.20, 0.0, -0.65)}}),
    ])

    _reset_pose(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    export_asset("zombie")


def build_axe():
    """Detailed low-poly woodcutter axe oriented +Y/+Z chop plane (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("AxeRoot")

    wood_mat = make_material("AxeWoodHickory", srgb_color(0.56, 0.34, 0.17), roughness=0.72)
    wrap_mat = make_material("AxeGripWrap", srgb_color(0.28, 0.16, 0.09), roughness=0.68)
    forged_mat = make_material("AxeForgedSteel", srgb_color(0.26, 0.28, 0.33), roughness=0.44, metallic=0.82)
    edge_mat = make_material("AxeSharpEdge", srgb_color(0.78, 0.82, 0.88), roughness=0.20, metallic=0.92)

    shaft_dir = Vector((0.0, 0.76, 0.65)).normalized()
    shaft_up = Vector((0.0, -0.65, 0.76)).normalized()

    def shaft_pt(s, curve_z=0.0):
        return shaft_dir * s + shaft_up * curve_z

    # Ergonomic S-curved hickory haft (palm swell -> leather grip -> tapered neck -> eye shoulder)
    _add_loft_along_axis(
        "AxeHickoryHaft",
        [
            (shaft_pt(-0.14, -0.015), 0.024, 0.036, shaft_dir, shaft_up),  # Flared pommel foot
            (shaft_pt(-0.08, -0.006), 0.019, 0.026, shaft_dir, shaft_up),  # Lower grip
            (shaft_pt(0.08, 0.008), 0.018, 0.024, shaft_dir, shaft_up),    # Mid grip
            (shaft_pt(0.28, 0.014), 0.017, 0.022, shaft_dir, shaft_up),    # Neck curve
            (shaft_pt(0.46, 0.002), 0.021, 0.028, shaft_dir, shaft_up),    # Shoulder swell
            (shaft_pt(0.60, 0.0), 0.022, 0.030, shaft_dir, shaft_up),      # Eye core
            (shaft_pt(0.635, 0.0), 0.018, 0.025, shaft_dir, shaft_up),     # Top wedge cap
        ],
        wood_mat,
        parent_obj=root,
    )

    # Dark leather palm wrap around grip zone (right at HandSocket_R origin)
    _add_loft_along_axis(
        "AxeLeatherWrap",
        [
            (shaft_pt(-0.06, -0.004), 0.022, 0.029, shaft_dir, shaft_up),
            (shaft_pt(0.08, 0.008), 0.021, 0.027, shaft_dir, shaft_up),
        ],
        wrap_mat,
        parent_obj=root,
    )

    # Forged steel eye collar & bearded axe cheek tapering down/forward into sharp edge
    blade_fwd = Vector((0.0, 0.65, -0.76)).normalized()  # Striking direction forward/down
    eye_center = shaft_pt(0.55, 0.0)
    _add_loft_along_axis(
        "AxeHeadBody",
        [
            (eye_center - blade_fwd * 0.055, 0.026, 0.044, blade_fwd, shaft_dir),  # Hammer poll back
            (eye_center + blade_fwd * 0.005, 0.030, 0.052, blade_fwd, shaft_dir),  # Eye collar
            (eye_center + blade_fwd * 0.085 - shaft_dir * 0.012, 0.016, 0.072, blade_fwd, shaft_dir),  # Taper cheek
            (eye_center + blade_fwd * 0.145 - shaft_dir * 0.022, 0.008, 0.092, blade_fwd, shaft_dir),  # Blade shoulder
        ],
        forged_mat,
        parent_obj=root,
    )

    # Honed silver cutting edge bevel
    _add_loft_along_axis(
        "AxeEdgeBevel",
        [
            (eye_center + blade_fwd * 0.138 - shaft_dir * 0.022, 0.009, 0.094, blade_fwd, shaft_dir),
            (eye_center + blade_fwd * 0.185 - shaft_dir * 0.026, 0.002, 0.104, blade_fwd, shaft_dir),
        ],
        edge_mat,
        parent_obj=root,
    )

    export_asset("axe")


def build_pickaxe():
    """Detailed low-poly expedition mining pickaxe oriented +Y/+Z chop plane (-Z in glTF)."""
    clear_scene()
    root = create_collection_root("PickaxeRoot")

    wood_mat = make_material("PickWoodAsh", srgb_color(0.52, 0.31, 0.15), roughness=0.74)
    wrap_mat = make_material("PickLeatherWrap", srgb_color(0.26, 0.15, 0.08), roughness=0.66)
    iron_mat = make_material("PickIronCollar", srgb_color(0.25, 0.27, 0.32), roughness=0.46, metallic=0.82)
    tip_mat = make_material("PickTipSteel", srgb_color(0.72, 0.76, 0.84), roughness=0.22, metallic=0.90)

    shaft_dir = Vector((0.0, 0.76, 0.65)).normalized()
    shaft_up = Vector((0.0, -0.65, 0.76)).normalized()

    def shaft_pt(s):
        return shaft_dir * s

    # Tapered ash mining shaft with pommel knob & top iron cap
    _add_loft_along_axis(
        "PickAshShaft",
        [
            (shaft_pt(-0.14), 0.026, 0.032, shaft_dir, shaft_up),  # Flared butt knob
            (shaft_pt(-0.08), 0.020, 0.024, shaft_dir, shaft_up),
            (shaft_pt(0.20), 0.019, 0.023, shaft_dir, shaft_up),
            (shaft_pt(0.46), 0.022, 0.028, shaft_dir, shaft_up),
            (shaft_pt(0.60), 0.025, 0.034, shaft_dir, shaft_up),   # Head seat swell
            (shaft_pt(0.645), 0.020, 0.026, shaft_dir, shaft_up),  # Protruding top cap
        ],
        wood_mat,
        parent_obj=root,
    )

    _add_loft_along_axis(
        "PickLeatherGrip",
        [
            (shaft_pt(-0.06), 0.023, 0.027, shaft_dir, shaft_up),
            (shaft_pt(0.08), 0.022, 0.026, shaft_dir, shaft_up),
        ],
        wrap_mat,
        parent_obj=root,
    )

    # Forged central collar + arched dual-head pick (sharp forward mining spike + rear flat mattock adze)
    strike_fwd = Vector((0.0, 0.65, -0.76)).normalized()
    head_pos = shaft_pt(0.56)

    # Central iron collar socket
    _add_loft_along_axis(
        "PickSocketCollar",
        [
            (head_pos - strike_fwd * 0.050, 0.030, 0.038, strike_fwd, shaft_dir),
            (head_pos + strike_fwd * 0.050, 0.030, 0.038, strike_fwd, shaft_dir),
        ],
        iron_mat,
        parent_obj=root,
    )

    # Forward curved piercing spike (arches back/down toward rock impact!)
    _add_loft_along_axis(
        "PickSpikeArm",
        [
            (head_pos + strike_fwd * 0.045, 0.022, 0.028, strike_fwd, shaft_dir),
            (head_pos + strike_fwd * 0.140 - shaft_dir * 0.025, 0.016, 0.020, strike_fwd, shaft_dir),
            (head_pos + strike_fwd * 0.215 - shaft_dir * 0.068, 0.010, 0.013, strike_fwd, shaft_dir),
        ],
        iron_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "PickSpikeTip",
        [
            (head_pos + strike_fwd * 0.210 - shaft_dir * 0.065, 0.010, 0.013, strike_fwd, shaft_dir),
            (head_pos + strike_fwd * 0.275 - shaft_dir * 0.115, 0.002, 0.003, strike_fwd, shaft_dir),
        ],
        tip_mat,
        parent_obj=root,
    )

    # Rear curved mattock / chisel adze blade (wide flat wedge)
    _add_loft_along_axis(
        "PickAdzeArm",
        [
            (head_pos - strike_fwd * 0.045, 0.022, 0.028, -strike_fwd, shaft_dir),
            (head_pos - strike_fwd * 0.130 - shaft_dir * 0.022, 0.028, 0.016, -strike_fwd, shaft_dir),
        ],
        iron_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "PickAdzeBlade",
        [
            (head_pos - strike_fwd * 0.126 - shaft_dir * 0.021, 0.029, 0.015, -strike_fwd, shaft_dir),
            (head_pos - strike_fwd * 0.205 - shaft_dir * 0.060, 0.036, 0.003, -strike_fwd, shaft_dir),
        ],
        tip_mat,
        parent_obj=root,
    )

    export_asset("pickaxe")


def build_gold_rock():
    """Dark basalt cliff boulder embedded with faceted crystalline gold ore seams."""
    clear_scene()
    root = create_collection_root("GoldRockRoot")

    rock_mat = make_material("GoldBaseStone", srgb_color(0.24, 0.26, 0.30), roughness=0.90)
    slate_mat = make_material("GoldSlateDark", srgb_color(0.16, 0.18, 0.22), roughness=0.92)
    gold_mat = make_material(
        "GoldOreVein",
        srgb_color(1.0, 0.82, 0.18),
        roughness=0.18,
        metallic=0.90,
        emission=srgb_color(0.85, 0.58, 0.06),
        emission_strength=0.45,
    )

    def add_crag(name, loc, scale, rot, mat, seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.90, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        obj.rotation_euler = rot
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for i, v in enumerate(bm.verts):
            v.co.x += 0.10 * math.sin(i * 2.1 + seed)
            v.co.y += 0.10 * math.cos(i * 1.7 + seed)
            v.co.z += 0.06 * math.sin((v.co.x + v.co.y) * 4.0 + seed)
            if v.co.z + loc[2] < 0.0:
                v.co.z = -loc[2]
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    add_crag("GoldBoulder", (0.0, 0.0, 0.54), (1.14, 0.94, 0.74), (0.06, -0.10, 0.35), rock_mat, 1.8)
    add_crag("GoldShoulder", (-0.52, -0.28, 0.34), (0.64, 0.58, 0.46), (-0.15, 0.12, 1.1), slate_mat, 4.2)

    # Jagged hexagonal gold crystal clusters emerging along rock fissures
    veins = [
        ((0.46, 0.30, 0.68), Vector((0.7, 0.4, 0.5)).normalized()),
        ((-0.38, 0.44, 0.62), Vector((-0.6, 0.6, 0.5)).normalized()),
        ((0.14, -0.48, 0.74), Vector((0.2, -0.7, 0.6)).normalized()),
        ((-0.24, -0.20, 0.96), Vector((-0.2, -0.2, 0.95)).normalized()),
        ((0.58, -0.18, 0.42), Vector((0.8, -0.3, 0.3)).normalized()),
    ]
    for idx, (pos, axis) in enumerate(veins):
        up_ref = Vector((0.0, 0.0, 1.0)) if abs(axis.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        _add_loft_along_axis(
            f"GoldCrystal_{idx}",
            [
                (Vector(pos) - axis * 0.14, 0.14, 0.11, axis, up_ref),
                (Vector(pos) + axis * 0.04, 0.12, 0.09, axis, up_ref),
                (Vector(pos) + axis * 0.18, 0.02, 0.02, axis, up_ref),
            ],
            gold_mat,
            parent_obj=root,
        )

    export_asset("gold_rock")


def build_tractor():
    """Detailed low-poly vintage farm tractor (+Y forward -> -Z in glTF) preserving all rigged parts."""
    clear_scene()
    root = create_collection_root("TractorRoot")

    paint_red = make_material("TractorRed", srgb_color(0.76, 0.16, 0.14), roughness=0.42, metallic=0.18)
    paint_dark = make_material("TractorRedShade", srgb_color(0.54, 0.11, 0.10), roughness=0.48, metallic=0.16)
    chassis_dark = make_material("TractorIron", srgb_color(0.16, 0.18, 0.21), roughness=0.52, metallic=0.68)
    rim_cream = make_material("TractorRimCream", srgb_color(0.92, 0.86, 0.70), roughness=0.42)
    tire_black = make_material("TractorTire", srgb_color(0.08, 0.08, 0.09), roughness=0.90)
    seat_tan = make_material("TractorSeat", srgb_color(0.46, 0.28, 0.14), roughness=0.78)
    brass_mat = make_material("TractorBrass", srgb_color(0.86, 0.68, 0.24), roughness=0.28, metallic=0.84)
    light_mat = make_material(
        "TractorLight", srgb_color(1.0, 0.94, 0.70), roughness=0.14, emission=srgb_color(1.0, 0.9, 0.6), emission_strength=1.0
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Chassis rails, front axle beam, sculpted beveled EngineHood, radiator & slats
    add_box("Chassis", (0.0, -0.02, 0.54), (0.74, 2.28, 0.30), chassis_dark, bevel=0.02)
    add_box("FrontAxle", (0.0, 0.92, 0.36), (1.18, 0.14, 0.12), chassis_dark, bevel=0.015)
    add_box("FrontWeight", (0.0, 1.20, 0.56), (0.56, 0.18, 0.24), paint_dark, bevel=0.02)

    hood = _build_loft_part(
        "EngineHood",
        [
            (0.72, 0.0, 0.40, 0.34, 0.68, 10, 0.96),
            (1.12, 0.0, 0.42, 0.34, 0.68, 10, 0.96),
            (1.26, 0.0, 0.42, 0.26, 0.64, 10, 0.95),
        ],
        paint_red,
    )
    parent_to(hood, root)
    add_box("HoodSpineStrip", (0.0, 0.42, 1.27), (0.08, 1.26, 0.03), rim_cream, bevel=0.005)
    add_box("RadiatorGrille", (0.0, 1.13, 0.96), (0.58, 0.08, 0.46), rim_cream, bevel=0.015)
    for g_idx in range(4):
        gz = 0.80 + g_idx * 0.10
        add_box(f"GrilleLouver_{g_idx}", (0.0, 1.17, gz), (0.46, 0.03, 0.04), chassis_dark)

    # Cab console, footrests, ribbed floorplate & padded spring seat + gear lever
    add_box("Footrest", (0.0, -0.46, 0.64), (1.08, 0.58, 0.08), chassis_dark, bevel=0.01)
    add_box("DashConsole", (0.0, -0.24, 1.06), (0.54, 0.22, 0.34), paint_dark, rot=(-0.22, 0.0, 0.0), bevel=0.02)
    add_box("SeatPedestal", (0.0, -0.78, 0.86), (0.24, 0.24, 0.28), chassis_dark)
    add_box("SeatBase", (0.0, -0.78, 1.06), (0.54, 0.46, 0.14), seat_tan, bevel=0.03)
    add_box("SeatBack", (0.0, -1.00, 1.26), (0.50, 0.12, 0.34), seat_tan, bevel=0.03)
    add_box("GearStick", (0.14, -0.34, 0.90), (0.03, 0.03, 0.36), chassis_dark, rot=(-0.2, 0.15, 0.0))

    # Steering column + SteeringWheel + SteeringSpoke_0/1 (exact names preserved!)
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
    set_flat_shading(wheel)
    parent_to(wheel, root)

    for s_idx, s_rot in enumerate(((-0.45, 0.0, 0.0), (-0.45, 0.0, math.pi / 2))):
        spoke = _add_box_part(f"SteeringSpoke_{s_idx}", (0.0, -0.48, 1.40), (0.40, 0.035, 0.025), chassis_dark, rot=s_rot)
        parent_to(spoke, root)

    # Vertical Exhaust Stack with Muffler Can & Flapper Cap + Air Cleaner
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.042, depth=0.84, location=(0.24, 0.68, 1.56))
    stack = bpy.context.active_object
    stack.name = "ExhaustPipe"
    assign_material(stack, chassis_dark)
    set_flat_shading(stack)
    parent_to(stack, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.072, depth=0.34, location=(0.24, 0.68, 1.50))
    muffler = bpy.context.active_object
    muffler.name = "ExhaustMuffler"
    assign_material(muffler, brass_mat)
    set_flat_shading(muffler)
    parent_to(muffler, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.06, depth=0.08, location=(0.0, 0.96, 1.29))
    cap = bpy.context.active_object
    cap.name = "RadiatorCap"
    assign_material(cap, brass_mat)
    set_flat_shading(cap)
    parent_to(cap, root)

    # Arched Rear Mudguard Fenders + Headlights
    for side in (-1, 1):
        add_box(f"FenderTop_{side}", (side * 0.68, -0.68, 1.22), (0.38, 0.72, 0.09), paint_red, bevel=0.015)
        add_box(f"FenderFrontSlope_{side}", (side * 0.68, -0.24, 1.06), (0.38, 0.36, 0.08), paint_red, rot=(0.68, 0.0, 0.0))
        add_box(f"FenderBackSlope_{side}", (side * 0.68, -1.10, 1.04), (0.38, 0.38, 0.08), paint_red, rot=(-0.68, 0.0, 0.0))
        add_box(f"Headlight_{side}", (side * 0.42, 1.06, 1.02), (0.14, 0.11, 0.14), light_mat, bevel=0.02)

    # Deep-lug rear tractor tires & ribbed front tires (preserving exact Tire_*/Rim_* names!)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.58, depth=0.34, location=(side * 0.72, -0.68, 0.58), rotation=(0.0, math.pi / 2, 0.0)
        )
        rt = bpy.context.active_object
        rt.name = f"RearTire_{side}"
        assign_material(rt, tire_black)
        set_flat_shading(rt)
        parent_to(rt, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.34, depth=0.36, location=(side * 0.72, -0.68, 0.58), rotation=(0.0, math.pi / 2, 0.0)
        )
        rr = bpy.context.active_object
        rr.name = f"RearRim_{side}"
        assign_material(rr, rim_cream)
        set_flat_shading(rr)
        parent_to(rr, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.34, depth=0.22, location=(side * 0.62, 0.92, 0.34), rotation=(0.0, math.pi / 2, 0.0)
        )
        ft = bpy.context.active_object
        ft.name = f"FrontTire_{side}"
        assign_material(ft, tire_black)
        set_flat_shading(ft)
        parent_to(ft, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.19, depth=0.24, location=(side * 0.62, 0.92, 0.34), rotation=(0.0, math.pi / 2, 0.0)
        )
        fr = bpy.context.active_object
        fr.name = f"FrontRim_{side}"
        assign_material(fr, rim_cream)
        set_flat_shading(fr)
        parent_to(fr, root)

    add_box("TowBar", (0.0, -1.28, 0.42), (0.30, 0.44, 0.08), chassis_dark, bevel=0.01)
    hitch = bpy.data.objects.new("TractorHitch", None)
    hitch.location = (0.0, -1.52, 0.42)
    bpy.context.scene.collection.objects.link(hitch)
    hitch.parent = root

    export_asset("tractor")


def build_tractor_plow():
    """Detailed low-poly 3-share farming moldboard plow preserving PlowWheel_*."""
    clear_scene()
    root = create_collection_root("PlowRoot")

    frame_red = make_material("PlowRed", srgb_color(0.74, 0.22, 0.16), roughness=0.52)
    iron_dark = make_material("PlowIron", srgb_color(0.18, 0.20, 0.23), roughness=0.50, metallic=0.65)
    blade_steel = make_material("PlowSteel", srgb_color(0.72, 0.76, 0.80), roughness=0.24, metallic=0.88)
    wheel_mat = make_material("PlowWheel", srgb_color(0.09, 0.09, 0.11), roughness=0.90)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.08), frame_red, bevel=0.01)
    add_box("HitchClevis", (0.0, -0.04, 0.42), (0.18, 0.10, 0.14), iron_dark, bevel=0.01)
    add_box("CrossBeam", (0.0, -0.70, 0.42), (1.06, 0.14, 0.10), frame_red, bevel=0.01)
    add_box("AFrameL", (-0.18, -0.68, 0.62), (0.06, 0.08, 0.42), frame_red, rot=(0.0, 0.35, 0.0))
    add_box("AFrameR", (0.18, -0.68, 0.62), (0.06, 0.08, 0.42), frame_red, rot=(0.0, -0.35, 0.0))
    add_box("DepthBrace", (0.0, -0.52, 0.56), (0.52, 0.07, 0.07), iron_dark)

    for idx, bx in enumerate((-0.34, 0.0, 0.34)):
        add_box(f"PlowShank_{idx}", (bx, -0.82, 0.24), (0.06, 0.16, 0.34), iron_dark, bevel=0.01)
        add_box(f"PlowShare_{idx}", (bx, -0.92, 0.11), (0.20, 0.30, 0.12), blade_steel, rot=(0.24, 0.0, 0.34), bevel=0.015)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.11, depth=0.025, location=(bx, -0.56, 0.16), rotation=(0.0, math.pi / 2, 0.0)
        )
        coulter = bpy.context.active_object
        coulter.name = f"CoulterDisc_{idx}"
        assign_material(coulter, blade_steel)
        set_flat_shading(coulter)
        parent_to(coulter, root)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.15, depth=0.10, location=(side * 0.58, -0.70, 0.15), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PlowWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

    export_asset("tractor_plow")


def build_tractor_seeder():
    """Detailed low-poly seed drill hopper trailer preserving SeederWheel_*."""
    clear_scene()
    root = create_collection_root("SeederRoot")

    green_mat = make_material("SeederGreen", srgb_color(0.18, 0.54, 0.24), roughness=0.50)
    iron_mat = make_material("SeederIron", srgb_color(0.20, 0.22, 0.25), roughness=0.52, metallic=0.65)
    wood_mat = make_material("SeederBox", srgb_color(0.62, 0.45, 0.24), roughness=0.78)
    steel_mat = make_material("SeederSteel", srgb_color(0.66, 0.70, 0.75), roughness=0.28, metallic=0.86)
    wheel_mat = make_material("SeederTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.08), iron_mat, bevel=0.01)
    add_box("HopperFrame", (0.0, -0.86, 0.39), (1.06, 0.54, 0.08), iron_mat, bevel=0.01)
    add_box("HopperBody", (0.0, -0.86, 0.65), (1.04, 0.50, 0.44), green_mat, bevel=0.025)
    add_box("HopperLid", (0.0, -0.86, 0.90), (1.10, 0.56, 0.07), wood_mat, bevel=0.015)
    add_box("LidHandle", (0.0, -0.86, 0.95), (0.28, 0.08, 0.04), steel_mat, bevel=0.005)
    add_box("FootBoard", (0.0, -1.20, 0.34), (0.94, 0.18, 0.05), wood_mat)

    for idx, sx in enumerate((-0.34, 0.0, 0.34)):
        add_box(f"SeedBox_{idx}", (sx, -0.88, 0.40), (0.14, 0.16, 0.10), iron_mat)
        add_box(f"SeedTube_{idx}", (sx, -0.90, 0.24), (0.07, 0.09, 0.30), iron_mat, rot=(0.18, 0.0, 0.0))
        add_box(f"FurrowShoe_{idx}", (sx, -0.95, 0.10), (0.08, 0.18, 0.09), steel_mat, rot=(0.25, 0.0, 0.0))

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.22, depth=0.13, location=(side * 0.60, -0.86, 0.22), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"SeederWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

    export_asset("tractor_seeder")


def build_tractor_pump():
    """Detailed low-poly water bowser & spray boom preserving PumpWheel_*."""
    clear_scene()
    root = create_collection_root("PumpRoot")

    tank_blue = make_material("WaterTankBlue", srgb_color(0.14, 0.56, 0.84), roughness=0.34, metallic=0.18)
    iron_mat = make_material("PumpFrame", srgb_color(0.20, 0.22, 0.25), roughness=0.52, metallic=0.68)
    brass_mat = make_material("PumpNozzle", srgb_color(0.86, 0.68, 0.22), roughness=0.30, metallic=0.84)
    wheel_mat = make_material("PumpTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)

    def add_box(name, loc, scale, mat, bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.08), iron_mat, bevel=0.01)
    add_box("TrailerBed", (0.0, -0.86, 0.34), (0.94, 0.88, 0.10), iron_mat, bevel=0.015)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14, radius=0.33, depth=0.76, location=(0.0, -0.85, 0.72), rotation=(math.pi / 2, 0.0, 0.0)
    )
    wt = bpy.context.active_object
    wt.name = "WaterTank"
    assign_material(wt, tank_blue)
    set_flat_shading(wt)
    parent_to(wt, root)

    for sy in (-0.62, -1.08):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.345, depth=0.04, location=(0.0, sy, 0.72), rotation=(math.pi / 2, 0.0, 0.0)
        )
        strap = bpy.context.active_object
        strap.name = f"TankStrap_{sy:.2f}"
        assign_material(strap, iron_mat)
        set_flat_shading(strap)
        parent_to(strap, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.11, depth=0.10, location=(0.0, -0.85, 1.07))
    hatch = bpy.context.active_object
    hatch.name = "TankFillHatch"
    assign_material(hatch, iron_mat)
    set_flat_shading(hatch)
    parent_to(hatch, root)

    add_box("PumpMotor", (0.0, -1.26, 0.52), (0.30, 0.24, 0.28), brass_mat, bevel=0.02)
    add_box("SprayBoom", (0.0, -1.42, 0.48), (1.32, 0.07, 0.07), iron_mat, bevel=0.01)
    for idx, nx in enumerate((-0.56, -0.28, 0.0, 0.28, 0.56)):
        add_box(f"SprayNozzle_{idx}", (nx, -1.42, 0.39), (0.05, 0.05, 0.12), brass_mat, bevel=0.005)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.22, depth=0.14, location=(side * 0.56, -0.86, 0.22), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PumpWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

    export_asset("tractor_pump")


def build_sand_collector():
    """Detailed low-poly coastal sand dredger preserving CollectorDrum & CollectorBeacon."""
    clear_scene()
    root = create_collection_root("SandCollectorRoot")

    steel_mat = make_material("DredgerSteel", srgb_color(0.22, 0.26, 0.30), roughness=0.48, metallic=0.68)
    yellow_mat = make_material("DredgerYellow", srgb_color(0.92, 0.68, 0.14), roughness=0.40, metallic=0.22)
    pipe_mat = make_material("DredgerPipe", srgb_color(0.38, 0.44, 0.48), roughness=0.34, metallic=0.78)
    sand_pile_mat = make_material("DredgerSandPile", srgb_color(0.90, 0.83, 0.64), roughness=0.92)
    beacon_mat = make_material(
        "DredgerBeacon", srgb_color(0.14, 0.88, 0.62), roughness=0.18, emission=srgb_color(0.12, 0.85, 0.58), emission_strength=1.1
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("SkidLeft", (-0.86, 0.0, 0.14), (0.30, 2.58, 0.24), steel_mat, bevel=0.02)
    add_box("SkidRight", (0.86, 0.0, 0.14), (0.30, 2.58, 0.24), steel_mat, bevel=0.02)
    add_box("Deck", (0.0, 0.0, 0.32), (2.02, 2.26, 0.14), steel_mat, bevel=0.02)
    add_box("EngineCab", (0.0, -0.35, 0.92), (1.48, 1.18, 1.06), yellow_mat, bevel=0.04)
    add_box("CabRoofCap", (0.0, -0.35, 1.48), (1.56, 1.24, 0.08), steel_mat, bevel=0.015)
    for l_idx in range(3):
        lz = 0.68 + l_idx * 0.20
        add_box(f"CabVentL_{l_idx}", (-0.75, -0.35, lz), (0.04, 0.68, 0.07), steel_mat)
        add_box(f"CabVentR_{l_idx}", (0.75, -0.35, lz), (0.04, 0.68, 0.07), steel_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.06, depth=0.68, location=(0.48, -0.68, 1.62))
    exhaust = bpy.context.active_object
    exhaust.name = "DredgerExhaust"
    assign_material(exhaust, pipe_mat)
    set_flat_shading(exhaust)
    parent_to(exhaust, root)

    # Ribbed rotating sand drum (exact name CollectorDrum)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.48, depth=1.14, location=(0.0, 0.54, 0.84), rotation=(0.0, math.pi / 2, 0.0)
    )
    drum = bpy.context.active_object
    drum.name = "CollectorDrum"
    assign_material(drum, steel_mat)
    set_flat_shading(drum)
    parent_to(drum, root)

    # Flanged suction boom + strainer cage
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.14, depth=2.12, location=(0.0, 1.56, 0.24), rotation=(1.05, 0.0, 0.0)
    )
    intake = bpy.context.active_object
    intake.name = "IntakePipe"
    assign_material(intake, pipe_mat)
    set_flat_shading(intake)
    parent_to(intake, root)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8, radius=0.22, depth=0.32, location=(0.0, 2.48, -0.26), rotation=(1.05, 0.0, 0.0)
    )
    strainer = bpy.context.active_object
    strainer.name = "IntakeStrainer"
    assign_material(strainer, yellow_mat)
    set_flat_shading(strainer)
    parent_to(strainer, root)

    # Conveyor chute + stepped faceted sand heap
    add_box("SandChute", (0.0, -1.26, 0.56), (0.74, 1.28, 0.14), steel_mat, rot=(0.28, 0.0, 0.0), bevel=0.015)
    add_box("ChuteSideL", (-0.36, -1.26, 0.65), (0.06, 1.24, 0.14), yellow_mat, rot=(0.28, 0.0, 0.0))
    add_box("ChuteSideR", (0.36, -1.26, 0.65), (0.06, 1.24, 0.14), yellow_mat, rot=(0.28, 0.0, 0.0))
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.68, radius2=0.14, depth=0.46, location=(0.0, -1.86, 0.23))
    pile = bpy.context.active_object
    pile.name = "SandHeap"
    assign_material(pile, sand_pile_mat)
    set_flat_shading(pile)
    parent_to(pile, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.14, depth=0.22, location=(0.0, -0.35, 1.60))
    beacon = bpy.context.active_object
    beacon.name = "CollectorBeacon"
    assign_material(beacon, beacon_mat)
    set_flat_shading(beacon)
    parent_to(beacon, root)

    export_asset("sand_collector")


def build_wooden_fence():
    """Rugged fortified survivor wooden barricade (2.4m wide along X, 1.4m tall)."""
    clear_scene()
    root = create_collection_root("WoodenFenceRoot")

    timber_mat = make_material("FenceTimber", srgb_color(0.46, 0.29, 0.15), roughness=0.88)
    plank_mat = make_material("FencePlank", srgb_color(0.58, 0.40, 0.22), roughness=0.84)
    iron_mat = make_material("FenceBracket", srgb_color(0.20, 0.22, 0.25), roughness=0.48, metallic=0.74)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    for idx, px in enumerate((-1.06, 0.0, 1.06)):
        add_box(f"FencePost_{idx}", (px, 0.0, 0.68), (0.19, 0.19, 1.36), timber_mat, bevel=0.015)
        bpy.ops.mesh.primitive_cone_add(
            vertices=4, radius1=0.14, radius2=0.02, depth=0.24, location=(px, 0.0, 1.47), rotation=(0.0, 0.0, math.pi * 0.25)
        )
        cap = bpy.context.active_object
        cap.name = f"PostCap_{idx}"
        assign_material(cap, timber_mat)
        set_flat_shading(cap)
        parent_to(cap, root)

    add_box("TopRail", (0.0, 0.09, 1.04), (2.40, 0.08, 0.15), plank_mat, bevel=0.01)
    add_box("MidRail", (0.0, 0.09, 0.56), (2.40, 0.08, 0.15), plank_mat, bevel=0.01)
    add_box("BaseBeam", (0.0, -0.06, 0.16), (2.34, 0.13, 0.20), timber_mat, bevel=0.01)

    for idx, (sx, tilt) in enumerate(((-0.76, 0.03), (-0.42, -0.02), (0.42, 0.02), (0.76, -0.03))):
        add_box(f"FenceSlat_{idx}", (sx, -0.06, 0.72), (0.17, 0.065, 1.24), plank_mat, rot=(0.0, tilt, 0.0), bevel=0.008)

    for side in (-1, 1):
        add_box(f"IronStrap_{side}", (side * 0.54, 0.14, 0.80), (0.09, 0.03, 0.72), iron_mat, rot=(0.0, 0.65 * side, 0.0))
        add_box(f"DefenseSpike_{side}", (side * 0.52, 0.28, 0.82), (0.09, 0.09, 0.78), timber_mat, rot=(0.68, 0.0, 0.0), bevel=0.008)

    export_asset("wooden_fence")


def build_tractor_trailer():
    """Detailed farm tipping trailer preserving TrailerCropHeap & TrailerWheel_*."""
    clear_scene()
    root = create_collection_root("TrailerRoot")

    frame_iron = make_material("TrailerIron", srgb_color(0.18, 0.20, 0.23), roughness=0.52, metallic=0.65)
    bed_red = make_material("TrailerRed", srgb_color(0.74, 0.18, 0.15), roughness=0.46)
    wood_mat = make_material("TrailerWood", srgb_color(0.62, 0.42, 0.22), roughness=0.80)
    wheat_mat = make_material("TrailerWheat", srgb_color(0.94, 0.78, 0.18), roughness=0.70)
    wheel_mat = make_material("TrailerTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)

    def add_box(name, loc, scale, mat, bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.34, 0.42), (0.12, 0.68, 0.08), frame_iron, bevel=0.01)
    add_box("TrailerChassis", (0.0, -1.08, 0.34), (1.02, 1.30, 0.10), frame_iron, bevel=0.015)
    add_box("TrailerAxle", (0.0, -1.08, 0.24), (1.16, 0.10, 0.10), frame_iron)
    add_box("TrailerFloor", (0.0, -1.08, 0.42), (0.96, 1.24, 0.06), wood_mat)

    for side in (-1, 1):
        add_box(f"TrailerWall_{side}", (side * 0.46, -1.08, 0.66), (0.06, 1.24, 0.44), bed_red, bevel=0.01)
        add_box(f"TrailerTopRail_{side}", (side * 0.46, -1.08, 0.90), (0.08, 1.26, 0.06), wood_mat, bevel=0.01)
        for sy in (-0.54, -1.08, -1.62):
            add_box(f"StakePocket_{side}_{sy:.2f}", (side * 0.50, sy, 0.66), (0.04, 0.06, 0.46), frame_iron)
    add_box("TrailerFrontWall", (0.0, -0.49, 0.66), (0.98, 0.06, 0.44), bed_red, bevel=0.01)
    add_box("TrailerBackWall", (0.0, -1.68, 0.65), (0.98, 0.06, 0.40), wood_mat, bevel=0.01)

    # Faceted mounded golden wheat heap (exact name TrailerCropHeap)
    heap = _build_loft_part(
        "TrailerCropHeap",
        [
            (0.45, 0.0, -1.08, 0.41, 0.54, 10, 1.0),
            (0.68, 0.0, -1.08, 0.36, 0.46, 10, 1.0),
            (0.84, 0.0, -1.08, 0.18, 0.22, 10, 1.0),
        ],
        wheat_mat,
    )
    parent_to(heap, root)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.24, depth=0.16, location=(side * 0.60, -1.08, 0.24), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"TrailerWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

    export_asset("tractor_trailer")


def build_storage_silo():
    """Detailed low-poly Galvanized Grain Silo & Timber Harvest Barn (+Y forward -> -Z in glTF)."""
    clear_scene()
    root = create_collection_root("StorageSiloRoot")

    metal_mat = make_material("SiloMetal", srgb_color(0.74, 0.78, 0.82), roughness=0.34, metallic=0.62)
    metal_rib = make_material("SiloRibSteel", srgb_color(0.56, 0.60, 0.65), roughness=0.40, metallic=0.70)
    roof_mat = make_material("SiloRoof", srgb_color(0.68, 0.18, 0.16), roughness=0.45)
    wood_mat = make_material("SiloWood", srgb_color(0.54, 0.34, 0.17), roughness=0.84)
    base_mat = make_material("SiloConcrete", srgb_color(0.48, 0.50, 0.52), roughness=0.92)
    gold_mat = make_material("SiloGrainSign", srgb_color(0.96, 0.78, 0.16), roughness=0.38)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Stepped concrete plinth + silo tower with corrugated bands + access ladder + roof hatch
    add_box("SiloPad", (0.0, 0.0, 0.11), (3.48, 2.88, 0.22), base_mat, bevel=0.02)

    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=1.06, depth=2.92, location=(-0.35, 0.0, 1.66))
    tower = bpy.context.active_object
    tower.name = "SiloTower"
    assign_material(tower, metal_mat)
    set_flat_shading(tower)
    parent_to(tower, root)

    for bz in (0.65, 1.28, 1.92, 2.56):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=1.09, depth=0.06, location=(-0.35, 0.0, bz))
        band = bpy.context.active_object
        band.name = f"SiloBand_{bz:.2f}"
        assign_material(band, metal_rib)
        set_flat_shading(band)
        parent_to(band, root)

    # Vertical steel ladder up front-left side of tower
    for lx in (-0.82, -0.58):
        add_box(f"LadderRail_{lx:.2f}", (lx, 0.96, 1.72), (0.04, 0.05, 2.65), metal_rib)
    for rz_idx in range(8):
        rz = 0.55 + rz_idx * 0.34
        add_box(f"LadderRung_{rz_idx}", (-0.70, 0.96, rz), (0.24, 0.03, 0.03), metal_rib)

    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=1.20, radius2=0.18, depth=0.96, location=(-0.35, 0.0, 3.58))
    dome = bpy.context.active_object
    dome.name = "SiloDome"
    assign_material(dome, roof_mat)
    set_flat_shading(dome)
    parent_to(dome, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.22, depth=0.24, location=(-0.35, 0.0, 4.14))
    vent = bpy.context.active_object
    vent.name = "SiloRoofVent"
    assign_material(vent, metal_rib)
    set_flat_shading(vent)
    parent_to(vent, root)

    # Timber barn shed + double X-braced barn door + gable trim + golden sign
    add_box("SiloShed", (0.76, 0.15, 1.06), (1.46, 1.66, 1.72), roof_mat, bevel=0.02)
    add_box("SiloShedRoof", (0.76, 0.15, 2.04), (1.72, 1.92, 0.24), wood_mat, bevel=0.02)
    add_box("SiloDoor", (0.76, 1.00, 0.86), (0.86, 0.08, 1.32), wood_mat, bevel=0.01)
    add_box("SiloDoorX1", (0.76, 1.05, 0.86), (0.07, 0.03, 1.24), roof_mat, rot=(0.0, 0.52, 0.0))
    add_box("SiloDoorX2", (0.76, 1.05, 0.86), (0.07, 0.03, 1.24), roof_mat, rot=(0.0, -0.52, 0.0))
    add_box("SiloSign", (0.0, 1.04, 2.28), (0.74, 0.08, 0.38), gold_mat, bevel=0.015)

    export_asset("storage_silo")


def main():
    extra = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    builders = {
        "player": build_player,
        "pine_tree": build_pine_tree,
        "rock": build_rock,
        "orb": build_orb,
        "rifle": build_rifle,
        "pistol": build_pistol,
        "store_house": build_store_house,
        "vehicle": build_vehicle,
        "tank": build_tank,
        "water_pool": build_water_pool,
        "zombie": build_zombie,
        "axe": build_axe,
        "pickaxe": build_pickaxe,
        "gold_rock": build_gold_rock,
        "tractor": build_tractor,
        "tractor_plow": build_tractor_plow,
        "tractor_seeder": build_tractor_seeder,
        "tractor_pump": build_tractor_pump,
        "sand_collector": build_sand_collector,
        "wooden_fence": build_wooden_fence,
        "tractor_trailer": build_tractor_trailer,
        "storage_silo": build_storage_silo,
    }
    if extra:
        for target in extra:
            if target in builders:
                builders[target]()
        return

    for fn in builders.values():
        fn()


if __name__ == "__main__":
    main()
