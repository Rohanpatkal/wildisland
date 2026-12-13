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

    # 6. Swim (25 frames, horizontal freestyle swimming stroke + flutter kick)
    _author_action(arm, "Swim", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.42, 0.0, 0.55)},
            "Forearm_L": {"rot": (0.85, 0.0, 0.0)},
            "Arm_R": {"rot": (0.65, 0.0, -0.45)},
            "Forearm_R": {"rot": (0.65, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.28, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.38, 0.0, 0.0)},
            "Leg_R": {"rot": (0.16, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.22, 0.0, 0.0)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, -0.12, 0.0)},
            "Torso": {"rot": (-0.16, 0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.75, 0.0, 0.35)},
            "Forearm_L": {"rot": (0.55, 0.0, 0.0)},
            "Arm_R": {"rot": (1.85, 0.0, -0.24)},
            "Forearm_R": {"rot": (0.28, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.34, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.42, 0.0, 0.0)},
            "Leg_R": {"rot": (0.18, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.28, 0.0, 0.0)},
        }),
        (19, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.65, 0.0, 0.45)},
            "Forearm_L": {"rot": (0.65, 0.0, 0.0)},
            "Arm_R": {"rot": (0.42, 0.0, -0.55)},
            "Forearm_R": {"rot": (0.85, 0.0, 0.0)},
            "Leg_L": {"rot": (0.16, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.22, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.28, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.38, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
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

    # 6. Swim (25 frames, horizontal freestyle swimming stroke + flutter kick)
    _author_action(arm, "Swim", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.42, 0.0, 0.55)},
            "Forearm_L": {"rot": (0.85, 0.0, 0.0)},
            "Arm_R": {"rot": (0.65, 0.0, -0.45)},
            "Forearm_R": {"rot": (0.65, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.28, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.38, 0.0, 0.0)},
            "Leg_R": {"rot": (0.16, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.22, 0.0, 0.0)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, -0.12, 0.0)},
            "Torso": {"rot": (-0.16, 0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.75, 0.0, 0.35)},
            "Forearm_L": {"rot": (0.55, 0.0, 0.0)},
            "Arm_R": {"rot": (1.85, 0.0, -0.24)},
            "Forearm_R": {"rot": (0.28, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.34, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.42, 0.0, 0.0)},
            "Leg_R": {"rot": (0.18, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.28, 0.0, 0.0)},
        }),
        (19, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.65, 0.0, 0.45)},
            "Forearm_L": {"rot": (0.65, 0.0, 0.0)},
            "Arm_R": {"rot": (0.42, 0.0, -0.55)},
            "Forearm_R": {"rot": (0.85, 0.0, 0.0)},
            "Leg_L": {"rot": (0.16, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.22, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.28, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.38, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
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

    rock_light = make_material("StoneGrey", srgb_color(0.55, 0.56, 0.60), roughness=0.88)
    rock_mid = make_material("StoneMid", srgb_color(0.42, 0.43, 0.48), roughness=0.90)
    rock_dark = make_material("StoneSlate", srgb_color(0.28, 0.29, 0.34), roughness=0.92)
    rock_warm = make_material("StoneWarm", srgb_color(0.49, 0.45, 0.40), roughness=0.90)
    moss_mat = make_material("MossAccent", srgb_color(0.30, 0.54, 0.20), roughness=0.86)

    def add_crag(name, loc, scale, rot, mat, seed, subdivisions=1, sharp=0.14):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=0.92, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        obj.rotation_euler = rot
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for v in bm.verts:
            # Quantize by position so coincident corners move cleanly without gaps or spikes
            h1 = math.sin(round(v.co.x * 11) * 1.9 + round(v.co.y * 13) * 2.7 + seed * 5.3)
            h2 = math.cos(round(v.co.z * 11) * 2.3 + round(v.co.x * 9) * 3.1 + seed * 2.1)
            # Subtle angular chisel planes
            v.co.x += h1 * sharp * 0.72
            v.co.y += h2 * sharp * 0.72
            v.co.z += (h1 - h2) * sharp * 0.45
            if v.co.z + loc[2] < 0.0:
                v.co.z = -loc[2]
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    # Hero multifaceted granite/basalt boulder with companion side stones & pebbles
    add_crag("BoulderMain", (0.0, 0.0, 0.52), (1.14, 0.94, 0.82), (0.08, -0.14, 0.28), rock_light, 1.3, subdivisions=2, sharp=0.10)
    add_crag("BoulderFlank", (-0.64, -0.28, 0.34), (0.68, 0.60, 0.52), (-0.16, 0.18, -0.45), rock_dark, 3.9, subdivisions=1, sharp=0.09)
    add_crag("BoulderStep", (0.62, 0.24, 0.30), (0.58, 0.50, 0.42), (0.12, 0.22, 0.85), rock_mid, 5.1, subdivisions=1, sharp=0.08)
    add_crag("BoulderChipA", (0.28, -0.58, 0.16), (0.34, 0.30, 0.22), (0.05, -0.08, 1.2), rock_warm, 7.2, subdivisions=1, sharp=0.05)
    add_crag("BoulderChipB", (-0.42, 0.56, 0.14), (0.28, 0.26, 0.19), (-0.08, 0.12, 0.4), rock_dark, 8.6, subdivisions=1, sharp=0.05)
    add_crag("MossCap", (-0.10, 0.22, 0.96), (0.48, 0.38, 0.13), (0.14, -0.09, 0.3), moss_mat, 2.4, subdivisions=1, sharp=0.04)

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


def build_hoe():
    """Low-poly steel farming hoe for tilling grass into crop plots."""
    clear_scene()
    root = create_collection_root("HoeRoot")

    wood_mat = make_material("HoeWoodAsh", srgb_color(0.58, 0.36, 0.18), roughness=0.72)
    wrap_mat = make_material("HoeLeatherWrap", srgb_color(0.27, 0.16, 0.09), roughness=0.66)
    iron_mat = make_material("HoeIronNeck", srgb_color(0.24, 0.27, 0.31), roughness=0.45, metallic=0.82)
    blade_mat = make_material("HoeSteelBlade", srgb_color(0.74, 0.78, 0.85), roughness=0.22, metallic=0.90)

    shaft_dir = Vector((0.0, 0.76, 0.65)).normalized()
    shaft_up = Vector((0.0, -0.65, 0.76)).normalized()

    def shaft_pt(s):
        return shaft_dir * s

    _add_loft_along_axis(
        "HoeAshShaft",
        [
            (shaft_pt(-0.14), 0.022, 0.028, shaft_dir, shaft_up),
            (shaft_pt(-0.08), 0.018, 0.022, shaft_dir, shaft_up),
            (shaft_pt(0.24), 0.017, 0.021, shaft_dir, shaft_up),
            (shaft_pt(0.54), 0.019, 0.024, shaft_dir, shaft_up),
            (shaft_pt(0.68), 0.021, 0.026, shaft_dir, shaft_up),
        ],
        wood_mat,
        parent_obj=root,
    )

    _add_loft_along_axis(
        "HoeLeatherGrip",
        [
            (shaft_pt(-0.05), 0.021, 0.025, shaft_dir, shaft_up),
            (shaft_pt(0.10), 0.020, 0.024, shaft_dir, shaft_up),
        ],
        wrap_mat,
        parent_obj=root,
    )

    # Forged gooseneck tang projecting downward/forward into wide flat tilling blade
    neck_fwd = Vector((0.0, 0.62, -0.78)).normalized()
    head_pos = shaft_pt(0.65)
    _add_loft_along_axis(
        "HoeFerruleCollar",
        [
            (shaft_pt(0.62), 0.023, 0.028, shaft_dir, shaft_up),
            (shaft_pt(0.69), 0.020, 0.025, shaft_dir, shaft_up),
        ],
        iron_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "HoeGooseNeck",
        [
            (head_pos, 0.018, 0.016, neck_fwd, shaft_dir),
            (head_pos + neck_fwd * 0.085, 0.022, 0.012, neck_fwd, shaft_dir),
        ],
        iron_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "HoeWideBlade",
        [
            (head_pos + neck_fwd * 0.078, 0.072, 0.011, neck_fwd, shaft_dir),
            (head_pos + neck_fwd * 0.165, 0.092, 0.004, neck_fwd, shaft_dir),
        ],
        blade_mat,
        parent_obj=root,
    )

    export_asset("hoe")


def build_watering_can():
    """Low-poly garden watering can held by top handle with angled pouring spout."""
    clear_scene()
    root = create_collection_root("WateringCanRoot")

    can_mat = make_material("WaterCanPaint", srgb_color(0.16, 0.56, 0.44), roughness=0.42, metallic=0.35)
    trim_mat = make_material("WaterCanSteelTrim", srgb_color(0.68, 0.72, 0.76), roughness=0.30, metallic=0.80)
    brass_mat = make_material("WaterCanBrassRose", srgb_color(0.84, 0.66, 0.24), roughness=0.28, metallic=0.86)
    water_mat = make_material("WaterCanWater", srgb_color(0.18, 0.64, 0.90), roughness=0.14)

    # Top carrying handle centered near hand socket (0, 0, 0)
    h_fwd = Vector((0.0, 1.0, 0.0))
    h_up = Vector((0.0, 0.0, 1.0))
    _add_loft_along_axis(
        "CanTopHandle",
        [
            (Vector((0.0, -0.05, -0.10)), 0.014, 0.014, h_up, h_fwd),
            (Vector((0.0, -0.04, 0.01)), 0.014, 0.014, h_fwd, h_up),
            (Vector((0.0, 0.11, 0.01)), 0.014, 0.014, h_fwd, h_up),
            (Vector((0.0, 0.14, -0.08)), 0.014, 0.014, -h_up, h_fwd),
        ],
        trim_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "CanRearHandle",
        [
            (Vector((0.0, -0.05, -0.10)), 0.013, 0.013, h_fwd, h_up),
            (Vector((0.0, -0.06, -0.22)), 0.013, 0.013, -h_up, h_fwd),
            (Vector((0.0, 0.03, -0.27)), 0.013, 0.013, h_fwd, h_up),
        ],
        trim_mat,
        parent_obj=root,
    )

    # Main tank slung below and forward of grip
    tank = _build_loft_part(
        "CanTankBody",
        [
            (-0.34, 0.13, 0.0, 0.135, 0.135, 10, None),
            (-0.14, 0.13, 0.0, 0.128, 0.128, 10, None),
            (-0.08, 0.13, 0.0, 0.105, 0.105, 10, None),
        ],
        can_mat,
        cap_bottom=True,
    )
    parent_to(tank, root)

    water_surface = _build_loft_part(
        "CanWaterFill",
        [
            (-0.13, 0.13, 0.0, 0.095, 0.095, 10, None),
            (-0.11, 0.13, 0.0, 0.095, 0.095, 10, None),
        ],
        water_mat,
        cap_bottom=False,
    )
    parent_to(water_surface, root)

    # Angled spout + brass sprinkler rose pointing forward (+Y glTF -> -Z)
    spout_dir = Vector((0.0, 0.78, 0.62)).normalized()
    spout_up = Vector((0.0, -0.62, 0.78)).normalized()
    _add_loft_along_axis(
        "CanSpout",
        [
            (Vector((0.0, 0.22, -0.30)), 0.032, 0.036, spout_dir, spout_up),
            (Vector((0.0, 0.42, -0.14)), 0.020, 0.022, spout_dir, spout_up),
        ],
        can_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "CanSprinklerRose",
        [
            (Vector((0.0, 0.42, -0.14)), 0.024, 0.024, spout_dir, spout_up),
            (Vector((0.0, 0.49, -0.08)), 0.056, 0.056, spout_dir, spout_up),
        ],
        brass_mat,
        parent_obj=root,
    )

    export_asset("watering_can")


def build_sickle():
    """Low-poly crop harvesting sickle matching the reference image (octagonal wood grip + iron collars + curved crescent silver/slate blade)."""
    clear_scene()
    root = create_collection_root("SickleRoot")

    wood_mat = make_material("SickleWoodOrange", srgb_color(0.72, 0.34, 0.08), roughness=0.68)
    collar_mat = make_material("SickleIronCollar", srgb_color(0.24, 0.27, 0.34), roughness=0.44, metallic=0.84)
    spine_mat = make_material("SickleBladeSpine", srgb_color(0.30, 0.34, 0.42), roughness=0.38, metallic=0.86)
    edge_mat = make_material("SickleSilverEdge", srgb_color(0.86, 0.89, 0.94), roughness=0.18, metallic=0.94)

    # Grip centered at origin extending slightly back/forward (+Y -> -Z in glTF)
    shaft_dir = Vector((0.0, 0.78, 0.62)).normalized()
    shaft_up = Vector((0.0, -0.62, 0.78)).normalized()

    def g_pt(s):
        return shaft_dir * s

    _add_loft_along_axis(
        "SickleWoodHandle",
        [
            (g_pt(-0.12), 0.025, 0.028, shaft_dir, shaft_up),
            (g_pt(-0.08), 0.027, 0.030, shaft_dir, shaft_up),
            (g_pt(0.02), 0.024, 0.027, shaft_dir, shaft_up),
            (g_pt(0.14), 0.028, 0.031, shaft_dir, shaft_up),
        ],
        wood_mat,
        parent_obj=root,
    )
    # Dark slate pommel band near butt
    _add_loft_along_axis(
        "SicklePommelBand",
        [
            (g_pt(-0.102), 0.030, 0.033, shaft_dir, shaft_up),
            (g_pt(-0.072), 0.030, 0.033, shaft_dir, shaft_up),
        ],
        collar_mat,
        parent_obj=root,
    )
    # Stepped iron ferrule collar at blade mount
    _add_loft_along_axis(
        "SickleFerruleCollar",
        [
            (g_pt(0.135), 0.033, 0.037, shaft_dir, shaft_up),
            (g_pt(0.195), 0.035, 0.039, shaft_dir, shaft_up),
        ],
        collar_mat,
        parent_obj=root,
    )

    # Crescent blade sweeping forward & hooking inward in the Y/Z plane
    arc_origin = g_pt(0.195) + Vector((0.0, 0.145, -0.115))
    arc_radius = 0.195
    side_vec = Vector((1.0, 0.0, 0.0))

    spine_rings = []
    edge_rings = []
    # Sweep from base junction (~138 deg) around top of arc (90 deg) down into inward hook (-28 deg)
    arc_samples = [
        (math.radians(138), 0.032, 0.028, 0.008),
        (math.radians(114), 0.034, 0.034, 0.009),
        (math.radians(88), 0.032, 0.038, 0.009),
        (math.radians(58), 0.028, 0.036, 0.008),
        (math.radians(28), 0.024, 0.032, 0.007),
        (math.radians(-2), 0.018, 0.026, 0.006),
        (math.radians(-28), 0.011, 0.017, 0.004),
        (math.radians(-46), 0.002, 0.004, 0.002),
    ]
    for theta, r_spine, r_edge, thick in arc_samples:
        radial = Vector((0.0, -math.cos(theta), math.sin(theta))).normalized()
        tangent = Vector((0.0, math.sin(theta), math.cos(theta))).normalized()
        outer_pt = arc_origin + radial * (arc_radius + r_spine * 0.45)
        inner_pt = arc_origin + radial * (arc_radius - r_edge * 0.72)
        spine_rings.append((outer_pt, thick, r_spine * 0.55, tangent, side_vec))
        edge_rings.append((inner_pt, max(0.0018, thick * 0.42), r_edge * 0.55, tangent, side_vec))

    _add_loft_along_axis("SickleBladeSpine", spine_rings, spine_mat, parent_obj=root)
    _add_loft_along_axis("SickleBladeEdge", edge_rings, edge_mat, parent_obj=root)

    export_asset("sickle")


def build_hammer():
    """Low-poly Builder & Upgrade Hammer (oak grip, brass collar, forged mallet head)."""
    clear_scene()
    root = create_collection_root("HammerRoot")

    wood_mat = make_material("HammerWood", srgb_color(0.55, 0.34, 0.16), roughness=0.72)
    wrap_mat = make_material("HammerGripWrap", srgb_color(0.24, 0.14, 0.08), roughness=0.68)
    brass_mat = make_material("HammerBrassCollar", srgb_color(0.84, 0.62, 0.22), roughness=0.32, metallic=0.86)
    iron_mat = make_material("HammerIronHead", srgb_color(0.24, 0.27, 0.31), roughness=0.38, metallic=0.86)
    face_mat = make_material("HammerSteelFace", srgb_color(0.68, 0.72, 0.78), roughness=0.22, metallic=0.92)

    shaft_dir = Vector((0.0, 0.76, 0.65)).normalized()
    shaft_up = Vector((0.0, -0.65, 0.76)).normalized()

    def shaft_pt(s):
        return shaft_dir * s

    _add_loft_along_axis(
        "HammerOakHandle",
        [
            (shaft_pt(-0.12), 0.023, 0.029, shaft_dir, shaft_up),
            (shaft_pt(-0.06), 0.019, 0.024, shaft_dir, shaft_up),
            (shaft_pt(0.20), 0.018, 0.022, shaft_dir, shaft_up),
            (shaft_pt(0.42), 0.022, 0.027, shaft_dir, shaft_up),
        ],
        wood_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "HammerLeatherGrip",
        [
            (shaft_pt(-0.04), 0.022, 0.027, shaft_dir, shaft_up),
            (shaft_pt(0.11), 0.021, 0.026, shaft_dir, shaft_up),
        ],
        wrap_mat,
        parent_obj=root,
    )
    _add_loft_along_axis(
        "HammerBrassCollar",
        [
            (shaft_pt(0.36), 0.025, 0.030, shaft_dir, shaft_up),
            (shaft_pt(0.41), 0.024, 0.029, shaft_dir, shaft_up),
        ],
        brass_mat,
        parent_obj=root,
    )

    head_center = shaft_pt(0.43)
    head_fwd = Vector((0.0, 0.65, -0.76)).normalized()
    head_rot = (0.72, 0.0, 0.0)
    core = _add_box_part("HammerHeadCore", head_center, (0.095, 0.105, 0.21), iron_mat, rot=head_rot, bevel=0.014)
    parent_to(core, root)
    front_face = _add_box_part(
        "HammerFaceFront",
        head_center + head_fwd * 0.115,
        (0.105, 0.115, 0.045),
        face_mat,
        rot=head_rot,
        bevel=0.008,
    )
    parent_to(front_face, root)
    back_peen = _add_box_part(
        "HammerBackPeen",
        head_center - head_fwd * 0.115,
        (0.088, 0.095, 0.055),
        brass_mat,
        rot=head_rot,
        bevel=0.008,
    )
    parent_to(back_peen, root)

    export_asset("hammer")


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


def _build_tractor_base_parts(root, *, paint_main, paint_accent, trim_mat, chassis_dark, tire_black, seat_mat, light_mat, scale_body=1.0, rear_r=0.60, front_r=0.36):
    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("Chassis", (0.0, -0.02, 0.56), (0.82 * scale_body, 2.42 * scale_body, 0.34), chassis_dark, bevel=0.02)
    add_box("FrontAxle", (0.0, 0.98 * scale_body, 0.38), (1.28 * scale_body, 0.16, 0.14), chassis_dark, bevel=0.015)
    add_box("FrontWeight", (0.0, 1.32 * scale_body, 0.60), (0.68 * scale_body, 0.24, 0.30), trim_mat, bevel=0.02)

    hood = _build_loft_part(
        "EngineHood",
        [
            (0.76, 0.0, 0.42, 0.38 * scale_body, 0.74, 12, 0.95),
            (1.16, 0.0, 0.46, 0.38 * scale_body, 0.74, 12, 0.95),
            (1.34, 0.0, 0.46, 0.30 * scale_body, 0.68, 12, 0.94),
        ],
        paint_main,
    )
    parent_to(hood, root)
    add_box("HoodSpineStrip", (0.0, 0.46, 1.33), (0.12, 1.36, 0.035), paint_accent, bevel=0.008)
    add_box("RadiatorGrille", (0.0, 1.22, 0.98), (0.64 * scale_body, 0.09, 0.48), chassis_dark, bevel=0.015)
    for g_idx in range(4):
        add_box(f"GrilleLouver_{g_idx}", (0.0, 1.26, 0.82 + g_idx * 0.10), (0.52 * scale_body, 0.03, 0.04), paint_accent)

    add_box("Footrest", (0.0, -0.48, 0.66), (1.22 * scale_body, 0.66, 0.09), chassis_dark, bevel=0.01)
    add_box("DashConsole", (0.0, -0.22, 1.08), (0.60, 0.24, 0.36), trim_mat, rot=(-0.22, 0.0, 0.0), bevel=0.02)
    add_box("SeatPedestal", (0.0, -0.80, 0.88), (0.28, 0.28, 0.30), chassis_dark)
    add_box("SeatBase", (0.0, -0.80, 1.08), (0.56, 0.48, 0.14), seat_mat, bevel=0.03)
    add_box("SeatBack", (0.0, -1.02, 1.30), (0.52, 0.12, 0.38), seat_mat, bevel=0.03)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.042, depth=0.64, location=(0.0, -0.34, 1.18), rotation=(-0.45, 0.0, 0.0))
    col = bpy.context.active_object
    col.name = "SteeringColumn"
    assign_material(col, chassis_dark)
    parent_to(col, root)

    bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=8, major_radius=0.22, minor_radius=0.03, location=(0.0, -0.47, 1.42), rotation=(-0.45, 0.0, 0.0))
    wheel = bpy.context.active_object
    wheel.name = "SteeringWheel"
    assign_material(wheel, tire_black)
    set_flat_shading(wheel)
    parent_to(wheel, root)

    for s_idx, s_rot in enumerate(((-0.45, 0.0, 0.0), (-0.45, 0.0, math.pi / 2))):
        spoke = _add_box_part(f"SteeringSpoke_{s_idx}", (0.0, -0.47, 1.42), (0.40, 0.035, 0.025), chassis_dark, rot=s_rot)
        parent_to(spoke, root)

    for side in (-1, 1):
        add_box(f"FenderTop_{side}", (side * 0.76 * scale_body, -0.70, 1.28), (0.44, 0.78, 0.10), paint_main, bevel=0.015)
        add_box(f"FenderFrontSlope_{side}", (side * 0.76 * scale_body, -0.22, 1.12), (0.44, 0.38, 0.09), paint_main, rot=(0.68, 0.0, 0.0))
        add_box(f"FenderBackSlope_{side}", (side * 0.76 * scale_body, -1.16, 1.10), (0.44, 0.40, 0.09), paint_main, rot=(-0.68, 0.0, 0.0))
        add_box(f"Headlight_{side}", (side * 0.44, 1.16, 1.04), (0.16, 0.12, 0.15), light_mat, bevel=0.02)

        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=rear_r, depth=0.40, location=(side * 0.78 * scale_body, -0.72, rear_r), rotation=(0.0, math.pi / 2, 0.0))
        rt = bpy.context.active_object
        rt.name = f"RearTire_{side}"
        assign_material(rt, tire_black)
        set_flat_shading(rt)
        parent_to(rt, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=rear_r * 0.58, depth=0.42, location=(side * 0.78 * scale_body, -0.72, rear_r), rotation=(0.0, math.pi / 2, 0.0))
        rr = bpy.context.active_object
        rr.name = f"RearRim_{side}"
        assign_material(rr, paint_accent)
        set_flat_shading(rr)
        parent_to(rr, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=front_r, depth=0.25, location=(side * 0.66 * scale_body, 0.98 * scale_body, front_r), rotation=(0.0, math.pi / 2, 0.0))
        ft = bpy.context.active_object
        ft.name = f"FrontTire_{side}"
        assign_material(ft, tire_black)
        set_flat_shading(ft)
        parent_to(ft, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=front_r * 0.56, depth=0.27, location=(side * 0.66 * scale_body, 0.98 * scale_body, front_r), rotation=(0.0, math.pi / 2, 0.0))
        fr = bpy.context.active_object
        fr.name = f"FrontRim_{side}"
        assign_material(fr, paint_accent)
        set_flat_shading(fr)
        parent_to(fr, root)

    add_box("TowBar", (0.0, -1.34, 0.42), (0.34, 0.48, 0.09), chassis_dark, bevel=0.015)
    hitch = bpy.data.objects.new("TractorHitch", None)
    hitch.location = (0.0, -1.58, 0.42)
    bpy.context.scene.collection.objects.link(hitch)
    hitch.parent = root
    return add_box


def build_tractor_pro():
    """Second tier Pro Utility Tractor (green/yellow livery, ROPS canopy, wide tires, work lights)."""
    clear_scene()
    root = create_collection_root("TractorProRoot")

    paint_green = make_material("ProGreen", srgb_color(0.11, 0.48, 0.21), roughness=0.38, metallic=0.22)
    paint_yellow = make_material("ProYellow", srgb_color(0.95, 0.76, 0.12), roughness=0.36, metallic=0.14)
    chassis_dark = make_material("ProIron", srgb_color(0.14, 0.16, 0.19), roughness=0.50, metallic=0.70)
    tire_black = make_material("ProTire", srgb_color(0.08, 0.08, 0.09), roughness=0.90)
    seat_charcoal = make_material("ProSeat", srgb_color(0.18, 0.20, 0.23), roughness=0.72)
    light_mat = make_material("ProLight", srgb_color(1.0, 0.96, 0.78), roughness=0.12, emission=srgb_color(1.0, 0.92, 0.65), emission_strength=1.2)
    amber_mat = make_material("ProBeacon", srgb_color(1.0, 0.56, 0.08), roughness=0.15, emission=srgb_color(1.0, 0.52, 0.05), emission_strength=1.4)

    add_box = _build_tractor_base_parts(
        root,
        paint_main=paint_green,
        paint_accent=paint_yellow,
        trim_mat=chassis_dark,
        chassis_dark=chassis_dark,
        tire_black=tire_black,
        seat_mat=seat_charcoal,
        light_mat=light_mat,
        scale_body=1.04,
        rear_r=0.61,
        front_r=0.36,
    )

    # ROPS Roll-Bar & Sun Canopy Roof + Beacon
    for side in (-1, 1):
        add_box(f"ROPSPost_{side}", (side * 0.56, -1.04, 1.66), (0.08, 0.08, 0.92), chassis_dark)
    add_box("CanopyRoof", (0.0, -0.78, 2.14), (1.32, 1.06, 0.10), paint_green, bevel=0.02)
    add_box("CanopyStripe", (0.0, -0.78, 2.19), (1.26, 0.22, 0.03), paint_yellow)
    add_box("RoofBeacon", (0.0, -1.16, 2.25), (0.14, 0.14, 0.14), amber_mat, bevel=0.02)
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.048, depth=0.92, location=(0.30, 0.74, 1.62))
    st = bpy.context.active_object
    st.name = "ExhaustPipe"
    assign_material(st, chassis_dark)
    parent_to(st, root)

    export_asset("tractor_pro")


def build_tractor_turbo():
    """Third tier Heavy Turbo Titan Tractor (sapphire blue, enclosed glass cab, dual stacks, heavy bumper)."""
    clear_scene()
    root = create_collection_root("TractorTurboRoot")

    paint_blue = make_material("TurboBlue", srgb_color(0.09, 0.32, 0.72), roughness=0.32, metallic=0.36)
    paint_silver = make_material("TurboSilver", srgb_color(0.76, 0.80, 0.86), roughness=0.28, metallic=0.62)
    chassis_dark = make_material("TurboSteel", srgb_color(0.12, 0.14, 0.18), roughness=0.45, metallic=0.76)
    tire_black = make_material("TurboTire", srgb_color(0.07, 0.07, 0.08), roughness=0.90)
    seat_mat = make_material("TurboSeat", srgb_color(0.22, 0.24, 0.28), roughness=0.70)
    glass_mat = make_material("TurboGlass", srgb_color(0.45, 0.74, 0.92), roughness=0.14, metallic=0.25)
    light_mat = make_material("TurboLED", srgb_color(0.92, 0.98, 1.0), roughness=0.10, emission=srgb_color(0.85, 0.96, 1.0), emission_strength=1.5)
    amber_mat = make_material("TurboBeacon", srgb_color(1.0, 0.62, 0.10), roughness=0.12, emission=srgb_color(1.0, 0.58, 0.06), emission_strength=1.6)

    add_box = _build_tractor_base_parts(
        root,
        paint_main=paint_blue,
        paint_accent=paint_silver,
        trim_mat=paint_silver,
        chassis_dark=chassis_dark,
        tire_black=tire_black,
        seat_mat=seat_mat,
        light_mat=light_mat,
        scale_body=1.09,
        rear_r=0.64,
        front_r=0.39,
    )

    # Heavy Front Bull-Bar Bumper & Enclosed Cab Frame with Tinted Glass
    add_box("TurboBullBar", (0.0, 1.48, 0.68), (0.98, 0.14, 0.34), paint_silver, bevel=0.02)
    for sx in (-1, 1):
        for sy in (-1.08, -0.32):
            add_box(f"CabPillar_{sx}_{sy}", (sx * 0.58, sy, 1.66), (0.08, 0.08, 0.96), chassis_dark)
        add_box(f"ExhaustStack_{sx}", (sx * 0.38, 0.58, 1.68), (0.09, 0.09, 0.96), paint_silver, bevel=0.01)
    add_box("CabWindshield", (0.0, -0.32, 1.70), (1.06, 0.04, 0.76), glass_mat)
    add_box("CabRearGlass", (0.0, -1.08, 1.72), (1.06, 0.04, 0.72), glass_mat)
    add_box("CabRoof", (0.0, -0.70, 2.18), (1.34, 0.98, 0.14), paint_blue, bevel=0.025)
    add_box("CabRoofLightBar", (0.0, -0.22, 2.20), (0.86, 0.08, 0.08), light_mat)
    add_box("CabRoofBeacon", (0.0, -0.96, 2.28), (0.34, 0.12, 0.10), amber_mat, bevel=0.015)

    export_asset("tractor_turbo")


def _build_combine_harvester(asset_name, *, body_color, accent_color, wide_mode=False):
    """Low-poly drivable Combine Harvester (+Y forward -> -Z in glTF) with front HeaderReel."""
    clear_scene()
    root = create_collection_root("HarvesterRoot")

    paint_main = make_material("HarvMain", body_color, roughness=0.38, metallic=0.22)
    paint_accent = make_material("HarvAccent", accent_color, roughness=0.40, metallic=0.28)
    chassis_dark = make_material("HarvChassis", srgb_color(0.14, 0.16, 0.19), roughness=0.52, metallic=0.68)
    tire_black = make_material("HarvTire", srgb_color(0.08, 0.08, 0.09), roughness=0.90)
    seat_mat = make_material("HarvSeat", srgb_color(0.22, 0.24, 0.28), roughness=0.72)
    glass_mat = make_material("HarvGlass", srgb_color(0.42, 0.72, 0.90), roughness=0.14, metallic=0.24)
    steel_mat = make_material("HarvSteel", srgb_color(0.68, 0.72, 0.78), roughness=0.32, metallic=0.72)
    light_mat = make_material("HarvLight", srgb_color(1.0, 0.95, 0.72), roughness=0.12, emission=srgb_color(1.0, 0.90, 0.60), emission_strength=1.3)
    amber_mat = make_material("HarvBeacon", srgb_color(1.0, 0.56, 0.08), roughness=0.14, emission=srgb_color(1.0, 0.52, 0.05), emission_strength=1.5)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    bw = 1.64 if wide_mode else 1.42
    hw = 3.20 if wide_mode else 2.28
    # Main combine body & grain hopper
    add_box("Chassis", (0.0, -0.18, 0.62), (bw * 0.85, 2.55, 0.42), chassis_dark, bevel=0.02)
    add_box("EngineHood", (0.0, -0.45, 1.38), (bw, 1.85, 1.12), paint_main, bevel=0.03)
    add_box("HopperTop", (0.0, -0.35, 2.08), (bw * 1.06, 1.42, 0.40 if wide_mode else 0.28), paint_accent, bevel=0.025)
    add_box("RearRadiator", (0.0, -1.40, 1.36), (bw * 0.92, 0.14, 0.98), chassis_dark, bevel=0.02)
    add_box("SideStripe", (0.0, -0.45, 1.46), (bw + 0.04, 1.72, 0.16), paint_accent)

    # Elevated Front Glass Operator Cab + SeatBase + SteeringWheel
    add_box("CabFloor", (0.0, 0.72, 1.26), (1.12, 0.92, 0.10), chassis_dark, bevel=0.015)
    add_box("SeatBase", (0.0, 0.66, 1.40), (0.48, 0.44, 0.12), seat_mat, bevel=0.02)
    add_box("SeatBack", (0.0, 0.44, 1.62), (0.46, 0.12, 0.36), seat_mat, bevel=0.02)
    for sx in (-1, 1):
        add_box(f"CabFrontPillar_{sx}", (sx * 0.52, 1.14, 1.76), (0.07, 0.07, 0.96), chassis_dark)
        add_box(f"CabRearPillar_{sx}", (sx * 0.52, 0.32, 1.76), (0.07, 0.07, 0.96), chassis_dark)
        add_box(f"Headlight_{sx}", (sx * 0.48, 1.16, 1.42), (0.14, 0.08, 0.12), light_mat)
    add_box("CabGlassFront", (0.0, 1.14, 1.76), (0.96, 0.04, 0.76), glass_mat, rot=(-0.10, 0.0, 0.0))
    add_box("CabRoof", (0.0, 0.72, 2.26), (1.22, 0.98, 0.12), paint_main, bevel=0.02)
    add_box("BeaconLight", (0.0, 0.56, 2.36), (0.18, 0.18, 0.14), amber_mat, bevel=0.02)

    bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=8, major_radius=0.18, minor_radius=0.025, location=(0.0, 0.88, 1.66), rotation=(-0.42, 0.0, 0.0))
    sw = bpy.context.active_object
    sw.name = "SteeringWheel"
    assign_material(sw, tire_black)
    set_flat_shading(sw)
    parent_to(sw, root)
    for s_idx, s_rot in enumerate(((-0.42, 0.0, 0.0), (-0.42, 0.0, math.pi / 2))):
        parent_to(_add_box_part(f"SteeringSpoke_{s_idx}", (0.0, 0.88, 1.66), (0.34, 0.03, 0.02), chassis_dark, rot=s_rot), root)

    # Unloading Auger Pipe (folded along left side)
    add_box("AugerPipe", (-bw * 0.56, -0.58, 1.98), (0.20, 2.25 if wide_mode else 1.85, 0.20), steel_mat, rot=(0.08, 0.0, 0.18), bevel=0.02)

    # Exhaust Stack(s)
    stacks = (-0.36, 0.36) if wide_mode else (0.34,)
    for idx, sx in enumerate(stacks):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.055, depth=0.72, location=(sx, -1.02, 2.18))
        st = bpy.context.active_object
        st.name = f"ExhaustPipe_{idx}"
        assign_material(st, chassis_dark)
        parent_to(st, root)

    # Front Cutter Header Deck & Spinning Reel (HeaderReel)
    add_box("FeederHouse", (0.0, 1.28, 0.64), (0.86, 0.72, 0.42), chassis_dark, rot=(0.35, 0.0, 0.0), bevel=0.02)
    add_box("HeaderDeck", (0.0, 1.84, 0.34), (hw, 0.62, 0.34), paint_main, bevel=0.02)
    for sx in (-1, 1):
        add_box(f"HeaderDivider_{sx}", (sx * (hw * 0.50), 2.16, 0.32), (0.12, 0.56, 0.22), paint_accent, bevel=0.01)

    reel_root = bpy.data.objects.new("HeaderReel", None)
    reel_root.location = (0.0, 2.02, 0.58)
    bpy.context.scene.collection.objects.link(reel_root)
    reel_root.parent = root

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.065, depth=hw * 0.94, location=(0.0, 0.0, 0.0), rotation=(0.0, math.pi / 2, 0.0))
    axle = bpy.context.active_object
    axle.name = "HeaderReelAxle"
    assign_material(axle, steel_mat)
    parent_to(axle, reel_root)

    bar_count = 6
    reel_r = 0.25 if wide_mode else 0.21
    for b_idx in range(bar_count):
        ang = (b_idx / bar_count) * math.pi * 2
        by = math.cos(ang) * reel_r
        bz = math.sin(ang) * reel_r
        bar = _add_box_part(f"HeaderReelBar_{b_idx}", (0.0, by, bz), (hw * 0.92, 0.04, 0.04), paint_accent, rot=(ang, 0.0, 0.0))
        parent_to(bar, reel_root)

    # Heavy Front Drive Tires + Smaller Rear Steering Tires
    front_x = bw * 0.58
    rear_x = bw * 0.48
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.56, depth=0.44 if wide_mode else 0.36, location=(side * front_x, 0.62, 0.56), rotation=(0.0, math.pi / 2, 0.0))
        ft = bpy.context.active_object
        ft.name = f"FrontTire_{side}"
        assign_material(ft, tire_black)
        set_flat_shading(ft)
        parent_to(ft, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.31, depth=0.46 if wide_mode else 0.38, location=(side * front_x, 0.62, 0.56), rotation=(0.0, math.pi / 2, 0.0))
        fr = bpy.context.active_object
        fr.name = f"FrontRim_{side}"
        assign_material(fr, paint_accent)
        set_flat_shading(fr)
        parent_to(fr, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.36, depth=0.24, location=(side * rear_x, -1.06, 0.36), rotation=(0.0, math.pi / 2, 0.0))
        rt = bpy.context.active_object
        rt.name = f"RearTire_{side}"
        assign_material(rt, tire_black)
        set_flat_shading(rt)
        parent_to(rt, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.20, depth=0.26, location=(side * rear_x, -1.06, 0.36), rotation=(0.0, math.pi / 2, 0.0))
        rr = bpy.context.active_object
        rr.name = f"RearRim_{side}"
        assign_material(rr, paint_accent)
        set_flat_shading(rr)
        parent_to(rr, root)

    export_asset(asset_name)


def build_harvester_compact():
    _build_combine_harvester(
        "harvester_compact",
        body_color=srgb_color(0.92, 0.64, 0.10),
        accent_color=srgb_color(0.18, 0.22, 0.26),
        wide_mode=False,
    )


def build_harvester_mega():
    _build_combine_harvester(
        "harvester_mega",
        body_color=srgb_color(0.76, 0.14, 0.16),
        accent_color=srgb_color(0.95, 0.78, 0.18),
        wide_mode=True,
    )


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


def build_tractor_plow_medium():
    """Detailed low-poly Heavy 5-Share Wide Disc Plow preserving PlowWheel_*."""
    clear_scene()
    root = create_collection_root("PlowMediumRoot")

    frame_red = make_material("PlowMedRed", srgb_color(0.76, 0.18, 0.14), roughness=0.46)
    iron_dark = make_material("PlowMedIron", srgb_color(0.16, 0.18, 0.22), roughness=0.48, metallic=0.72)
    blade_steel = make_material("PlowMedSteel", srgb_color(0.76, 0.80, 0.86), roughness=0.22, metallic=0.90)
    brass_mat = make_material("PlowMedBrass", srgb_color(0.84, 0.65, 0.20), roughness=0.30, metallic=0.84)
    amber_mat = make_material("PlowMedBeacon", srgb_color(0.96, 0.62, 0.12), roughness=0.28, emission=srgb_color(0.8, 0.45, 0.05), emission_strength=0.35)
    wheel_mat = make_material("PlowMedTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("PlowMedRim", srgb_color(0.86, 0.72, 0.24), roughness=0.34, metallic=0.65)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Heavy reinforced A-frame hitch & hydraulic lift cylinder
    add_box("HitchTongue", (0.0, -0.36, 0.42), (0.16, 0.74, 0.10), iron_dark, bevel=0.01)
    add_box("HitchClevis", (0.0, -0.04, 0.42), (0.22, 0.12, 0.16), iron_dark, bevel=0.01)
    add_box("HitchBraceL", (-0.18, -0.44, 0.42), (0.08, 0.62, 0.07), frame_red, rot=(0.0, 0.0, -0.38))
    add_box("HitchBraceR", (0.18, -0.44, 0.42), (0.08, 0.62, 0.07), frame_red, rot=(0.0, 0.0, 0.38))
    add_box("HydraulicCylinder", (0.0, -0.46, 0.54), (0.08, 0.46, 0.08), brass_mat, rot=(0.24, 0.0, 0.0))

    # Wide twin-beam tool bar (1.86 m) + A-tower + beacon
    add_box("FrontBeam", (0.0, -0.72, 0.44), (1.86, 0.14, 0.12), frame_red, bevel=0.015)
    add_box("RearBeam", (0.0, -1.06, 0.42), (1.86, 0.12, 0.10), iron_dark, bevel=0.01)
    for sx in (-0.72, 0.0, 0.72):
        add_box(f"BeamTie_{sx:.2f}", (sx, -0.89, 0.43), (0.10, 0.42, 0.10), frame_red, bevel=0.01)
    add_box("ATowerL", (-0.22, -0.72, 0.68), (0.07, 0.09, 0.48), frame_red, rot=(0.0, 0.36, 0.0))
    add_box("ATowerR", (0.22, -0.72, 0.68), (0.07, 0.09, 0.48), frame_red, rot=(0.0, -0.36, 0.0))
    add_box("ATowerCap", (0.0, -0.72, 0.89), (0.22, 0.12, 0.07), iron_dark, bevel=0.01)
    add_box("WarningLamp", (0.0, -0.72, 0.96), (0.10, 0.10, 0.09), amber_mat, bevel=0.01)

    # 5 staggered heavy moldboard shares + coulter discs
    for idx, bx in enumerate((-0.74, -0.37, 0.0, 0.37, 0.74)):
        y_off = -0.80 - (idx % 2) * 0.14
        add_box(f"PlowShank_{idx}", (bx, y_off, 0.25), (0.07, 0.17, 0.36), iron_dark, bevel=0.01)
        add_box(
            f"PlowShare_{idx}",
            (bx, y_off - 0.11, 0.11),
            (0.24, 0.34, 0.13),
            blade_steel,
            rot=(0.24, 0.0, 0.36),
            bevel=0.015,
        )
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.13, depth=0.03, location=(bx, y_off + 0.24, 0.17), rotation=(0.0, math.pi / 2, 0.0)
        )
        coulter = bpy.context.active_object
        coulter.name = f"CoulterDisc_{idx}"
        assign_material(coulter, blade_steel)
        set_flat_shading(coulter)
        parent_to(coulter, root)

    # Rear crumbler roller bar
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=10, radius=0.09, depth=1.66, location=(0.0, -1.26, 0.12), rotation=(0.0, math.pi / 2, 0.0)
    )
    roller = bpy.context.active_object
    roller.name = "CrumblerRoller"
    assign_material(roller, iron_dark)
    set_flat_shading(roller)
    parent_to(roller, root)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.17, depth=0.13, location=(side * 0.98, -0.82, 0.17), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PlowWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.095, depth=0.145, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
        )
        hub = bpy.context.active_object
        hub.name = f"PlowHub_{side}"
        assign_material(hub, rim_mat)
        set_flat_shading(hub)
        parent_to(hub, w)

    export_asset("tractor_plow_medium")


def build_tractor_seeder_medium():
    """Detailed low-poly Twin-Hopper Wide 5-Row Seed Drill preserving SeederWheel_*."""
    clear_scene()
    root = create_collection_root("SeederMediumRoot")

    green_mat = make_material("SeederMedGreen", srgb_color(0.14, 0.52, 0.22), roughness=0.46)
    dark_green = make_material("SeederMedDark", srgb_color(0.10, 0.36, 0.16), roughness=0.52)
    iron_mat = make_material("SeederMedIron", srgb_color(0.18, 0.20, 0.24), roughness=0.50, metallic=0.70)
    wood_mat = make_material("SeederMedBox", srgb_color(0.60, 0.42, 0.22), roughness=0.74)
    steel_mat = make_material("SeederMedSteel", srgb_color(0.72, 0.76, 0.82), roughness=0.26, metallic=0.88)
    brass_mat = make_material("SeederMedBrass", srgb_color(0.86, 0.68, 0.22), roughness=0.30, metallic=0.84)
    wheel_mat = make_material("SeederMedTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("SeederMedRim", srgb_color(0.88, 0.74, 0.24), roughness=0.34, metallic=0.62)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.36, 0.42), (0.14, 0.72, 0.10), iron_mat, bevel=0.01)
    add_box("HitchBraceL", (-0.18, -0.45, 0.42), (0.07, 0.56, 0.07), iron_mat, rot=(0.0, 0.0, -0.36))
    add_box("HitchBraceR", (0.18, -0.45, 0.42), (0.07, 0.56, 0.07), iron_mat, rot=(0.0, 0.0, 0.36))
    add_box("HopperFrame", (0.0, -0.92, 0.39), (1.88, 0.70, 0.09), iron_mat, bevel=0.015)

    # Twin high-capacity hoppers (front & rear bays)
    add_box("HopperMain", (0.0, -0.82, 0.70), (1.84, 0.48, 0.54), green_mat, bevel=0.025)
    add_box("HopperAux", (0.0, -1.12, 0.64), (1.76, 0.26, 0.42), dark_green, bevel=0.02)
    add_box("HopperLid", (0.0, -0.82, 1.00), (1.90, 0.54, 0.08), wood_mat, bevel=0.015)
    add_box("HopperAuxLid", (0.0, -1.12, 0.88), (1.82, 0.30, 0.06), steel_mat, bevel=0.01)
    for lx in (-0.52, 0.52):
        add_box(f"LidLatch_{lx:.2f}", (lx, -0.56, 0.96), (0.08, 0.06, 0.10), brass_mat, bevel=0.005)
    add_box("LidHandle", (0.0, -0.82, 1.06), (0.44, 0.08, 0.05), steel_mat, bevel=0.008)

    # Rear steel catwalk deck + handrail
    add_box("CatwalkDeck", (0.0, -1.36, 0.36), (1.76, 0.24, 0.05), iron_mat, bevel=0.008)
    add_box("RailPostL", (-0.84, -1.44, 0.58), (0.05, 0.05, 0.44), iron_mat)
    add_box("RailPostR", (0.84, -1.44, 0.58), (0.05, 0.05, 0.44), iron_mat)
    add_box("RailTop", (0.0, -1.44, 0.78), (1.72, 0.05, 0.05), steel_mat)

    # 5 seed metering boxes + furrow shoes
    for idx, sx in enumerate((-0.74, -0.37, 0.0, 0.37, 0.74)):
        add_box(f"SeedBox_{idx}", (sx, -0.94, 0.40), (0.14, 0.18, 0.11), iron_mat)
        add_box(f"SeedTube_{idx}", (sx, -0.98, 0.24), (0.07, 0.09, 0.32), iron_mat, rot=(0.18, 0.0, 0.0))
        add_box(f"FurrowShoe_{idx}", (sx, -1.04, 0.10), (0.09, 0.20, 0.10), steel_mat, rot=(0.25, 0.0, 0.0))

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.25, depth=0.16, location=(side * 1.00, -0.92, 0.25), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"SeederWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.14, depth=0.175, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
        )
        hub = bpy.context.active_object
        hub.name = f"SeederHub_{side}"
        assign_material(hub, rim_mat)
        set_flat_shading(hub)
        parent_to(hub, w)

    export_asset("tractor_seeder_medium")


def build_tractor_pump_medium():
    """Detailed low-poly Twin-Tank Boom Water Sprayer preserving PumpWheel_*."""
    clear_scene()
    root = create_collection_root("PumpMediumRoot")

    tank_blue = make_material("PumpMedBlue", srgb_color(0.12, 0.54, 0.86), roughness=0.32, metallic=0.22)
    iron_mat = make_material("PumpMedIron", srgb_color(0.18, 0.20, 0.24), roughness=0.50, metallic=0.70)
    brass_mat = make_material("PumpMedBrass", srgb_color(0.86, 0.68, 0.22), roughness=0.28, metallic=0.86)
    gauge_mat = make_material("PumpMedGauge", srgb_color(0.92, 0.96, 0.98), roughness=0.20)
    wheel_mat = make_material("PumpMedTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("PumpMedRim", srgb_color(0.84, 0.86, 0.90), roughness=0.34, metallic=0.70)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.36, 0.42), (0.14, 0.72, 0.10), iron_mat, bevel=0.01)
    add_box("PTOSchaft", (0.0, -0.26, 0.34), (0.06, 0.56, 0.06), brass_mat)
    add_box("TrailerBed", (0.0, -0.94, 0.34), (1.42, 1.06, 0.11), iron_mat, bevel=0.015)

    # Twin side-by-side pressurized water tanks
    for tx in (-0.34, 0.34):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.30, depth=0.94, location=(tx, -0.92, 0.70), rotation=(math.pi / 2, 0.0, 0.0)
        )
        wt = bpy.context.active_object
        wt.name = f"WaterTank_{tx:.2f}"
        assign_material(wt, tank_blue)
        set_flat_shading(wt)
        parent_to(wt, root)

        for sy in (-0.64, -1.20):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=14, radius=0.315, depth=0.045, location=(tx, sy, 0.70), rotation=(math.pi / 2, 0.0, 0.0)
            )
            strap = bpy.context.active_object
            strap.name = f"TankStrap_{tx:.2f}_{sy:.2f}"
            assign_material(strap, iron_mat)
            set_flat_shading(strap)
            parent_to(strap, root)

        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.10, depth=0.09, location=(tx, -0.92, 1.02))
        hatch = bpy.context.active_object
        hatch.name = f"TankHatch_{tx:.2f}"
        assign_material(hatch, brass_mat)
        set_flat_shading(hatch)
        parent_to(hatch, root)

    # Central brass pump manifold & pressure gauge
    add_box("PumpManifold", (0.0, -1.42, 0.56), (0.44, 0.24, 0.30), brass_mat, bevel=0.02)
    add_box("PressureDial", (0.0, -1.38, 0.76), (0.12, 0.06, 0.12), gauge_mat, bevel=0.01)

    # Wide 2.35 m articulated spray boom with 7 brass nozzles
    add_box("SprayBoomCenter", (0.0, -1.60, 0.50), (1.36, 0.08, 0.08), iron_mat, bevel=0.01)
    add_box("SprayBoomWingL", (-0.94, -1.60, 0.50), (0.56, 0.07, 0.07), iron_mat, bevel=0.01)
    add_box("SprayBoomWingR", (0.94, -1.60, 0.50), (0.56, 0.07, 0.07), iron_mat, bevel=0.01)
    for idx, nx in enumerate((-1.08, -0.72, -0.36, 0.0, 0.36, 0.72, 1.08)):
        add_box(f"SprayNozzle_{idx}", (nx, -1.60, 0.40), (0.055, 0.055, 0.13), brass_mat, bevel=0.005)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.25, depth=0.16, location=(side * 0.80, -0.94, 0.25), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PumpWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.14, depth=0.175, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
        )
        hub = bpy.context.active_object
        hub.name = f"PumpHub_{side}"
        assign_material(hub, rim_mat)
        set_flat_shading(hub)
        parent_to(hub, w)

    export_asset("tractor_pump_medium")


def build_tractor_plow_high():
    """Detailed low-poly Titan 7-Share Hydraulic Disc Plow preserving PlowWheel_*."""
    clear_scene()
    root = create_collection_root("PlowHighRoot")

    frame_gold = make_material("PlowHighGold", srgb_color(0.88, 0.56, 0.12), roughness=0.40, metallic=0.25)
    iron_dark = make_material("PlowHighIron", srgb_color(0.14, 0.16, 0.20), roughness=0.46, metallic=0.76)
    blade_steel = make_material("PlowHighSteel", srgb_color(0.80, 0.84, 0.90), roughness=0.20, metallic=0.92)
    brass_mat = make_material("PlowHighBrass", srgb_color(0.86, 0.68, 0.22), roughness=0.28, metallic=0.86)
    amber_mat = make_material("PlowHighBeacon", srgb_color(0.98, 0.64, 0.12), roughness=0.22, emission=srgb_color(0.85, 0.48, 0.06), emission_strength=0.45)
    wheel_mat = make_material("PlowHighTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("PlowHighRim", srgb_color(0.90, 0.74, 0.24), roughness=0.32, metallic=0.70)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    # Heavy hitch drawbar, clevis, and twin hydraulic lift rams
    add_box("HitchTongue", (0.0, -0.38, 0.42), (0.18, 0.78, 0.11), iron_dark, bevel=0.01)
    add_box("HitchClevis", (0.0, -0.04, 0.42), (0.24, 0.12, 0.17), iron_dark, bevel=0.01)
    add_box("HitchBraceL", (-0.22, -0.46, 0.42), (0.09, 0.66, 0.08), frame_gold, rot=(0.0, 0.0, -0.40))
    add_box("HitchBraceR", (0.22, -0.46, 0.42), (0.09, 0.66, 0.08), frame_gold, rot=(0.0, 0.0, 0.40))
    for rx in (-0.18, 0.18):
        add_box(f"HydraulicRam_{rx:.2f}", (rx, -0.48, 0.56), (0.07, 0.48, 0.07), brass_mat, rot=(0.24, 0.0, 0.0))

    # Wide folding wing toolbar (2.85 m) + heavy center tower + twin beacons
    add_box("CenterBeamF", (0.0, -0.74, 0.45), (1.46, 0.15, 0.13), frame_gold, bevel=0.015)
    add_box("CenterBeamR", (0.0, -1.10, 0.43), (1.46, 0.13, 0.11), iron_dark, bevel=0.01)
    for side in (-1, 1):
        add_box(f"WingHinge_{side}", (side * 0.76, -0.92, 0.46), (0.12, 0.42, 0.14), iron_dark, bevel=0.01)
        add_box(f"WingBeamF_{side}", (side * 1.12, -0.78, 0.44), (0.72, 0.13, 0.11), frame_gold, bevel=0.012)
        add_box(f"WingBeamR_{side}", (side * 1.12, -1.12, 0.42), (0.72, 0.11, 0.10), iron_dark, bevel=0.01)
        add_box(f"WingRam_{side}", (side * 0.62, -0.78, 0.60), (0.44, 0.06, 0.06), brass_mat, rot=(0.0, side * 0.32, 0.0))
        add_box(f"WingBeacon_{side}", (side * 1.44, -0.78, 0.54), (0.09, 0.09, 0.08), amber_mat, bevel=0.01)

    add_box("ATowerL", (-0.24, -0.74, 0.70), (0.08, 0.10, 0.52), frame_gold, rot=(0.0, 0.36, 0.0))
    add_box("ATowerR", (0.24, -0.74, 0.70), (0.08, 0.10, 0.52), frame_gold, rot=(0.0, -0.36, 0.0))
    add_box("ATowerCap", (0.0, -0.74, 0.92), (0.26, 0.14, 0.08), iron_dark, bevel=0.01)

    # 7 staggered heavy moldboard shares + coulter discs
    for idx, bx in enumerate((-1.26, -0.84, -0.42, 0.0, 0.42, 0.84, 1.26)):
        y_off = -0.84 - (idx % 2) * 0.16
        add_box(f"PlowShank_{idx}", (bx, y_off, 0.25), (0.075, 0.18, 0.38), iron_dark, bevel=0.01)
        add_box(
            f"PlowShare_{idx}",
            (bx, y_off - 0.12, 0.11),
            (0.26, 0.36, 0.14),
            blade_steel,
            rot=(0.24, 0.0, 0.36),
            bevel=0.015,
        )
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.14, depth=0.032, location=(bx, y_off + 0.24, 0.18), rotation=(0.0, math.pi / 2, 0.0)
        )
        coulter = bpy.context.active_object
        coulter.name = f"CoulterDisc_{idx}"
        assign_material(coulter, blade_steel)
        set_flat_shading(coulter)
        parent_to(coulter, root)

    # Wide spiked crumbler roller
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.10, depth=2.66, location=(0.0, -1.32, 0.13), rotation=(0.0, math.pi / 2, 0.0)
    )
    roller = bpy.context.active_object
    roller.name = "CrumblerRoller"
    assign_material(roller, iron_dark)
    set_flat_shading(roller)
    parent_to(roller, root)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.19, depth=0.15, location=(side * 1.48, -0.92, 0.19), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"PlowWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.105, depth=0.165, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
        )
        hub = bpy.context.active_object
        hub.name = f"PlowHub_{side}"
        assign_material(hub, rim_mat)
        set_flat_shading(hub)
        parent_to(hub, w)

    export_asset("tractor_plow_high")


def build_tractor_seeder_high():
    """Detailed low-poly Titan Pneumatic Air Seed Drill preserving SeederWheel_*."""
    clear_scene()
    root = create_collection_root("SeederHighRoot")

    emerald_mat = make_material("SeederHighEmerald", srgb_color(0.10, 0.48, 0.24), roughness=0.42, metallic=0.18)
    gold_mat = make_material("SeederHighGold", srgb_color(0.88, 0.62, 0.16), roughness=0.38, metallic=0.30)
    iron_mat = make_material("SeederHighIron", srgb_color(0.16, 0.18, 0.22), roughness=0.48, metallic=0.72)
    steel_mat = make_material("SeederHighSteel", srgb_color(0.76, 0.80, 0.86), roughness=0.24, metallic=0.90)
    hose_mat = make_material("SeederHighHose", srgb_color(0.24, 0.28, 0.32), roughness=0.72)
    wheel_mat = make_material("SeederHighTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("SeederHighRim", srgb_color(0.88, 0.72, 0.24), roughness=0.32, metallic=0.68)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.38, 0.42), (0.16, 0.76, 0.10), iron_mat, bevel=0.01)
    add_box("HitchBraceL", (-0.22, -0.48, 0.42), (0.08, 0.62, 0.07), gold_mat, rot=(0.0, 0.0, -0.38))
    add_box("HitchBraceR", (0.22, -0.48, 0.42), (0.08, 0.62, 0.07), gold_mat, rot=(0.0, 0.0, 0.38))
    add_box("SeederChassis", (0.0, -0.96, 0.40), (2.78, 0.78, 0.10), iron_mat, bevel=0.015)

    # Large pressurized central pneumatic air-cart hopper + cyclone dome
    add_box("MainAirTank", (0.0, -0.88, 0.78), (1.72, 0.64, 0.68), emerald_mat, bevel=0.04)
    add_box("TankCrown", (0.0, -0.88, 1.16), (1.52, 0.52, 0.10), gold_mat, bevel=0.02)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.22, depth=0.24, location=(0.0, -0.88, 1.30))
    dome = bpy.context.active_object
    dome.name = "AirCycloneDome"
    assign_material(dome, steel_mat)
    set_flat_shading(dome)
    parent_to(dome, root)

    # Side wing hoppers + rear safety platform
    for side in (-1, 1):
        add_box(f"WingHopper_{side}", (side * 1.12, -0.92, 0.64), (0.52, 0.46, 0.42), emerald_mat, bevel=0.025)
        add_box(f"WingLid_{side}", (side * 1.12, -0.92, 0.87), (0.56, 0.50, 0.06), gold_mat, bevel=0.01)

    add_box("RearCatwalk", (0.0, -1.44, 0.37), (2.56, 0.26, 0.05), iron_mat, bevel=0.008)
    for rx in (-1.22, 0.0, 1.22):
        add_box(f"CatwalkPost_{rx:.2f}", (rx, -1.54, 0.62), (0.05, 0.05, 0.48), iron_mat)
    add_box("CatwalkRail", (0.0, -1.54, 0.84), (2.50, 0.05, 0.05), steel_mat)

    # 7 pneumatic seed hoses + furrow shoes
    for idx, sx in enumerate((-1.26, -0.84, -0.42, 0.0, 0.42, 0.84, 1.26)):
        add_box(f"SeedBox_{idx}", (sx, -1.00, 0.39), (0.14, 0.18, 0.11), iron_mat)
        add_box(f"AirHose_{idx}", (sx * 0.5, -1.00, 0.92), (0.045, 0.045, 0.42), hose_mat, rot=(0.0, sx * 0.42, 0.0))
        add_box(f"SeedTube_{idx}", (sx, -1.04, 0.24), (0.07, 0.09, 0.32), iron_mat, rot=(0.18, 0.0, 0.0))
        add_box(f"FurrowShoe_{idx}", (sx, -1.10, 0.10), (0.09, 0.20, 0.10), steel_mat, rot=(0.25, 0.0, 0.0))

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.27, depth=0.18, location=(side * 1.48, -0.96, 0.27), rotation=(0.0, math.pi / 2, 0.0)
        )
        w = bpy.context.active_object
        w.name = f"SeederWheel_{side}"
        assign_material(w, wheel_mat)
        set_flat_shading(w)
        parent_to(w, root)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=10, radius=0.15, depth=0.195, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
        )
        hub = bpy.context.active_object
        hub.name = f"SeederHub_{side}"
        assign_material(hub, rim_mat)
        set_flat_shading(hub)
        parent_to(hub, w)

    export_asset("tractor_seeder_high")


def build_tractor_pump_high():
    """Detailed low-poly Titan Wide-Boom Irrigation Tanker preserving PumpWheel_*."""
    clear_scene()
    root = create_collection_root("PumpHighRoot")

    tank_blue = make_material("PumpHighBlue", srgb_color(0.10, 0.52, 0.88), roughness=0.28, metallic=0.28)
    chrome_mat = make_material("PumpHighChrome", srgb_color(0.82, 0.86, 0.92), roughness=0.22, metallic=0.88)
    iron_mat = make_material("PumpHighIron", srgb_color(0.16, 0.18, 0.22), roughness=0.48, metallic=0.72)
    brass_mat = make_material("PumpHighBrass", srgb_color(0.88, 0.68, 0.22), roughness=0.26, metallic=0.88)
    amber_mat = make_material("PumpHighBeacon", srgb_color(0.98, 0.64, 0.12), roughness=0.22, emission=srgb_color(0.85, 0.48, 0.06), emission_strength=0.45)
    wheel_mat = make_material("PumpHighTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.38, 0.42), (0.16, 0.78, 0.11), iron_mat, bevel=0.01)
    add_box("PTOShaft", (0.0, -0.28, 0.34), (0.07, 0.62, 0.07), brass_mat)
    add_box("TankerChassis", (0.0, -1.16, 0.36), (1.44, 1.48, 0.12), iron_mat, bevel=0.015)

    # Large high-capacity main pressurized tanker cylinder
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.48, depth=1.34, location=(0.0, -1.14, 0.88), rotation=(math.pi / 2, 0.0, 0.0)
    )
    wt = bpy.context.active_object
    wt.name = "MainIrrigationTank"
    assign_material(wt, tank_blue)
    set_flat_shading(wt)
    parent_to(wt, root)

    for sy in (-0.64, -1.14, -1.64):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.50, depth=0.055, location=(0.0, sy, 0.88), rotation=(math.pi / 2, 0.0, 0.0)
        )
        strap = bpy.context.active_object
        strap.name = f"TankStrap_{sy:.2f}"
        assign_material(strap, chrome_mat)
        set_flat_shading(strap)
        parent_to(strap, root)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.14, depth=0.12, location=(0.0, -1.14, 1.39))
    turret = bpy.context.active_object
    turret.name = "TankTopTurret"
    assign_material(turret, brass_mat)
    set_flat_shading(turret)
    parent_to(turret, root)

    # High-pressure pump housing & wide 3.3 m truss spray boom with 9 nozzles
    add_box("PumpTurbine", (0.0, -1.90, 0.58), (0.52, 0.30, 0.34), brass_mat, bevel=0.02)
    add_box("BoomCenter", (0.0, -2.08, 0.52), (1.46, 0.09, 0.09), iron_mat, bevel=0.01)
    for side in (-1, 1):
        add_box(f"BoomWing_{side}", (side * 1.18, -2.08, 0.52), (0.94, 0.075, 0.075), chrome_mat, bevel=0.01)
        add_box(f"BoomStrut_{side}", (side * 0.88, -1.94, 0.62), (0.64, 0.05, 0.05), iron_mat, rot=(0.0, side * -0.22, 0.0))
        add_box(f"BoomTipLamp_{side}", (side * 1.66, -2.08, 0.58), (0.08, 0.08, 0.08), amber_mat)

    for idx, nx in enumerate((-1.52, -1.14, -0.76, -0.38, 0.0, 0.38, 0.76, 1.14, 1.52)):
        add_box(f"SprayNozzle_{idx}", (nx, -2.08, 0.41), (0.055, 0.055, 0.14), brass_mat, bevel=0.005)

    for prefix, py in (("PumpWheel", -0.92), ("PumpWheel2", -1.42)):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=14, radius=0.25, depth=0.16, location=(side * 0.82, py, 0.25), rotation=(0.0, math.pi / 2, 0.0)
            )
            w = bpy.context.active_object
            w.name = f"{prefix}_{side}"
            assign_material(w, wheel_mat)
            set_flat_shading(w)
            parent_to(w, root)

            bpy.ops.mesh.primitive_cylinder_add(
                vertices=10, radius=0.14, depth=0.175, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
            )
            hub = bpy.context.active_object
            hub.name = f"{prefix}Hub_{side}"
            assign_material(hub, chrome_mat)
            set_flat_shading(hub)
            parent_to(hub, w)

    export_asset("tractor_pump_high")


def build_sand_collector():
    """Detailed low-poly steam/wood coastal sand dredger matching reference with armature animations."""
    clear_scene()
    root = create_collection_root("SandCollectorRoot")

    timber_mat = make_material("CollectorTimber", srgb_color(0.46, 0.27, 0.13), roughness=0.86)
    plank_mat = make_material("CollectorPlank", srgb_color(0.56, 0.35, 0.17), roughness=0.84)
    bark_mat = make_material("CollectorLogBark", srgb_color(0.32, 0.19, 0.09), roughness=0.90)
    iron_mat = make_material("CollectorIron", srgb_color(0.18, 0.21, 0.25), roughness=0.45, metallic=0.78)
    copper_mat = make_material("CollectorCopper", srgb_color(0.74, 0.44, 0.20), roughness=0.36, metallic=0.80)
    stone_mat = make_material("CollectorStone", srgb_color(0.42, 0.45, 0.49), roughness=0.92)
    belt_mat = make_material("CollectorBelt", srgb_color(0.13, 0.14, 0.16), roughness=0.88)
    sand_mat = make_material("CollectorSand", srgb_color(0.92, 0.80, 0.48), roughness=0.92)
    fire_mat = make_material(
        "CollectorFire",
        srgb_color(1.0, 0.52, 0.10),
        roughness=0.25,
        emission=srgb_color(1.0, 0.46, 0.06),
        emission_strength=2.6,
    )
    lantern_mat = make_material(
        "CollectorLantern",
        srgb_color(1.0, 0.82, 0.30),
        roughness=0.22,
        emission=srgb_color(1.0, 0.74, 0.22),
        emission_strength=2.2,
    )
    beacon_mat = make_material(
        "DredgerBeacon",
        srgb_color(0.14, 0.88, 0.62),
        roughness=0.18,
        emission=srgb_color(0.12, 0.85, 0.58),
        emission_strength=1.2,
    )

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    def add_cyl(name, loc, radius, depth, mat, verts=10, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        assign_material(obj, mat)
        set_flat_shading(obj)
        parent_to(obj, root)
        return obj

    def build_cogwheel(name, center, radius, thickness, teeth=10, spokes=6):
        # Hub + rim + radial spokes + beveled teeth parented under center empty/group or joined via bmesh
        objs = []
        hub = add_cyl(f"{name}_Hub", center, radius * 0.28, thickness * 1.45, iron_mat, verts=10, rot=(0.0, math.pi / 2, 0.0))
        rim_outer = add_cyl(f"{name}_Rim", center, radius * 0.86, thickness, copper_mat if teeth > 9 else iron_mat, verts=max(12, teeth), rot=(0.0, math.pi / 2, 0.0))
        objs.extend([hub, rim_outer])
        for t in range(teeth):
            a = (2.0 * math.pi * t) / teeth
            ty = center[1] + math.cos(a) * radius * 0.92
            tz = center[2] + math.sin(a) * radius * 0.92
            tooth = _add_box_part(
                f"{name}_Tooth_{t}",
                (center[0], ty, tz),
                (thickness * 0.96, radius * 0.24, radius * 0.22),
                iron_mat,
                rot=(-a, 0.0, 0.0),
                bevel=0.008,
            )
            parent_to(tooth, root)
            objs.append(tooth)
        for s in range(spokes):
            a = (2.0 * math.pi * s) / spokes
            sy = center[1] + math.cos(a) * radius * 0.44
            sz = center[2] + math.sin(a) * radius * 0.44
            spoke = _add_box_part(
                f"{name}_Spoke_{s}",
                (center[0] + (0.015 if teeth > 9 else 0.0), sy, sz),
                (thickness * 0.55, radius * 0.72, radius * 0.10),
                timber_mat,
                rot=(-a, 0.0, 0.0),
            )
            parent_to(spoke, root)
            objs.append(spoke)
        # Join parts into one clean cogwheel mesh centered on axle
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = hub
        bpy.ops.object.join()
        hub.name = name
        set_flat_shading(hub)
        # Re-center origin to wheel axle center
        bpy.context.scene.cursor.location = center
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        return hub

    # 1. Stone foundation piers & timber deck platform (+Y = Ocean, -Y = Island)
    for sx in (-1, 1):
        for sy_idx, sy in enumerate((-0.92, 0.78)):
            pier = add_box(f"StonePier_{sx}_{sy_idx}", (sx * 0.86, sy, -0.02), (0.40, 0.40, 0.56), stone_mat, bevel=0.025)
            add_box(f"StoneCollar_{sx}_{sy_idx}", (sx * 0.86, sy, 0.26), (0.44, 0.44, 0.08), copper_mat)

    for px_i in range(6):
        py = -0.92 + px_i * 0.34
        add_box(f"DeckPlank_{px_i}", (0.0, py, 0.30), (1.96, 0.30, 0.09), plank_mat if px_i % 2 == 0 else timber_mat, bevel=0.01)
    add_box("DeckBeamL", (-0.86, -0.07, 0.24), (0.16, 2.04, 0.14), dark_wood_mat := bark_mat, bevel=0.01)
    add_box("DeckBeamR", (0.86, -0.07, 0.24), (0.16, 2.04, 0.14), dark_wood_mat, bevel=0.01)

    # Vertical gantry posts + diagonal A-frame timber braces
    for sx in (-1, 1):
        add_box(f"GantryPostFront_{sx}", (sx * 0.68, 0.68, 0.82), (0.16, 0.16, 1.12), timber_mat, bevel=0.015)
        add_box(f"GantryPostMid_{sx}", (sx * 0.68, 0.22, 1.08), (0.16, 0.16, 1.56), timber_mat, bevel=0.015)
        add_box(f"GantryBrace_{sx}", (sx * 0.68, 0.50, 0.88), (0.11, 0.92, 0.11), plank_mat, rot=(0.68, 0.0, 0.0))
        add_box(f"IronBracket_{sx}", (sx * 0.68, 0.22, 1.82), (0.20, 0.22, 0.16), iron_mat, bevel=0.01)
    add_box("GantryCrossBar", (0.0, 0.22, 1.82), (1.56, 0.18, 0.16), timber_mat, bevel=0.015)

    # 2. Cylindrical Boiler Furnace + Copper Rivet Rings + Firebox Window + Chimney
    add_cyl("BoilerBase", (0.0, -0.48, 0.50), 0.64, 0.32, stone_mat, verts=12)
    add_cyl("BoilerBody", (0.0, -0.48, 1.08), 0.58, 0.98, iron_mat, verts=12)
    add_cyl("BoilerBandLow", (0.0, -0.48, 0.72), 0.605, 0.08, copper_mat, verts=12)
    add_cyl("BoilerBandHigh", (0.0, -0.48, 1.44), 0.605, 0.08, copper_mat, verts=12)
    add_cyl("BoilerDome", (0.0, -0.48, 1.62), 0.63, 0.12, iron_mat, verts=12)

    # Glowing side firebox window (visible on both sides for dramatic glow)
    for sx in (-1, 1):
        add_box(f"FireboxFrame_{sx}", (sx * 0.54, -0.48, 0.96), (0.16, 0.50, 0.38), copper_mat, bevel=0.015)
        add_box(f"FurnaceFire_{sx}", (sx * 0.57, -0.48, 0.96), (0.08, 0.38, 0.26), fire_mat)
        for bi in (-1, 0, 1):
            add_box(f"FireGrate_{sx}_{bi}", (sx * 0.615, -0.48 + bi * 0.11, 0.96), (0.03, 0.035, 0.28), iron_mat)

    # Tall Chimney Stack + Status Beacon Crystal on Chimney Shoulder
    add_cyl("ChimneyPipe", (0.0, -0.48, 2.02), 0.18, 0.76, iron_mat, verts=10)
    add_cyl("ChimneyRim", (0.0, -0.48, 2.40), 0.23, 0.10, copper_mat, verts=10)
    chimney_mouth = bpy.data.objects.new("ChimneyMouth", None)
    chimney_mouth.location = (0.0, -0.48, 2.46)
    bpy.context.scene.collection.objects.link(chimney_mouth)
    parent_to(chimney_mouth, root)

    beacon = add_cyl("CollectorBeacon", (0.0, -0.05, 1.94), 0.11, 0.18, beacon_mat, verts=8)

    # 3. Stacked Wood Fuel + Storage Crate on Deck
    add_box("FuelCrate", (-0.64, -0.34, 0.52), (0.42, 0.42, 0.38), plank_mat, bevel=0.015)
    add_box("FuelCrateStrap", (-0.64, -0.34, 0.52), (0.44, 0.44, 0.08), iron_mat)
    for stack_x, stack_y in ((0.68, -0.78), (-0.64, -0.78)):
        for row, z_off in ((0, 0.39), (1, 0.48)):
            count = 3 - row
            for li in range(count):
                add_cyl(
                    f"Firewood_{stack_x:.1f}_{row}_{li}",
                    (stack_x + (li - (count - 1) * 0.5) * 0.11, stack_y, z_off),
                    0.048,
                    0.34,
                    bark_mat,
                    verts=7,
                    rot=(math.pi / 2, 0.0, 0.08 * li),
                )

    # 4. Hanging Lantern Post on Island Side
    add_box("LanternPost", (-0.48, -1.10, 1.38), (0.11, 0.11, 1.48), timber_mat, bevel=0.01)
    add_box("LanternArm", (-0.48, -1.26, 2.02), (0.10, 0.44, 0.10), timber_mat, bevel=0.01)
    lantern_pivot = bpy.data.objects.new("LanternPivot", None)
    lantern_pivot.location = (-0.48, -1.42, 1.98)
    bpy.context.scene.collection.objects.link(lantern_pivot)
    parent_to(lantern_pivot, root)
    lantern_chain = _add_box_part("LanternChain", (-0.48, -1.42, 1.88), (0.03, 0.03, 0.18), iron_mat)
    lantern_cap = _add_box_part("LanternCap", (-0.48, -1.42, 1.78), (0.20, 0.20, 0.06), iron_mat, bevel=0.01)
    lantern_lamp = _add_box_part("LanternLamp", (-0.48, -1.42, 1.67), (0.16, 0.16, 0.18), lantern_mat, bevel=0.01)
    for lp in (lantern_chain, lantern_cap, lantern_lamp):
        parent_to(lp, root)

    # 5. Inclined Wooden Conveyor Ramp dipping into the Ocean (+Y)
    ramp_pitch = 0.68  # Slopes down cleanly as Y increases toward ocean
    ramp_center = (0.0, 1.38, 0.78)
    ramp_len = 2.75
    add_box("ConveyorBed", ramp_center, (0.94, ramp_len, 0.10), belt_mat, rot=(ramp_pitch, 0.0, 0.0))
    for sx in (-1, 1):
        add_box(f"ConveyorRail_{sx}", (sx * 0.50, ramp_center[1], ramp_center[2] + 0.06), (0.11, ramp_len + 0.14, 0.24), timber_mat, rot=(ramp_pitch, 0.0, 0.0), bevel=0.012)
        add_box(f"ConveyorStrap_{sx}", (sx * 0.56, ramp_center[1], ramp_center[2] + 0.06), (0.03, ramp_len, 0.12), iron_mat, rot=(ramp_pitch, 0.0, 0.0))
    # Iron cross-bars bridging top of conveyor trough
    for bi in range(4):
        frac = -0.36 + bi * 0.24
        by = ramp_center[1] + math.cos(ramp_pitch) * (frac * ramp_len)
        bz = ramp_center[2] - math.sin(ramp_pitch) * (frac * ramp_len) + 0.18
        add_box(f"RampBridge_{bi}", (0.0, by, bz), (1.06, 0.08, 0.08), iron_mat, rot=(ramp_pitch, 0.0, 0.0))

    # 6. Island-side Output Chute + Dynamic Sand Pile
    add_box("OutputChuteBed", (0.0, -1.32, 0.92), (0.64, 0.98, 0.08), timber_mat, rot=(-0.22, 0.0, 0.0), bevel=0.01)
    for sx in (-1, 1):
        add_box(f"OutputChuteRail_{sx}", (sx * 0.34, -1.32, 1.00), (0.08, 0.98, 0.18), plank_mat, rot=(-0.22, 0.0, 0.0), bevel=0.01)
    chute_mouth = bpy.data.objects.new("SandChuteMouth", None)
    chute_mouth.location = (0.0, -1.78, 0.84)
    bpy.context.scene.collection.objects.link(chute_mouth)
    parent_to(chute_mouth, root)

    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.78, radius2=0.14, depth=0.62, location=(0.0, -2.02, 0.06))
    pile = bpy.context.active_object
    pile.name = "SandHeap"
    assign_material(pile, sand_mat)
    set_flat_shading(pile)
    parent_to(pile, root)

    # 7. Moving Mechanical Parts: Underwater Scoop Wheel, Toothed Cogwheels, & Conveyor Cleats
    scoop_center = (0.0, 2.52, -0.18)
    scoop_parts = []
    sc_hub = add_cyl("ScoopHub", scoop_center, 0.32, 0.92, iron_mat, verts=10, rot=(0.0, math.pi / 2, 0.0))
    scoop_parts.append(sc_hub)
    for sx in (-1, 1):
        end_ring = add_cyl(f"ScoopRing_{sx}", (sx * 0.44, scoop_center[1], scoop_center[2]), 0.48, 0.08, iron_mat, verts=10, rot=(0.0, math.pi / 2, 0.0))
        scoop_parts.append(end_ring)
    for p_i in range(6):
        pa = (2.0 * math.pi * p_i) / 6.0
        py = scoop_center[1] + math.cos(pa) * 0.42
        pz = scoop_center[2] + math.sin(pa) * 0.42
        paddle = _add_box_part(
            f"ScoopPaddle_{p_i}",
            (0.0, py, pz),
            (0.86, 0.24, 0.14),
            plank_mat,
            rot=(-pa, 0.0, 0.0),
            bevel=0.01,
        )
        lip = _add_box_part(
            f"ScoopLip_{p_i}",
            (0.0, scoop_center[1] + math.cos(pa) * 0.50, scoop_center[2] + math.sin(pa) * 0.50),
            (0.88, 0.08, 0.05),
            iron_mat,
            rot=(-pa, 0.0, 0.0),
        )
        parent_to(paddle, root)
        parent_to(lip, root)
        scoop_parts.extend([paddle, lip])
    bpy.ops.object.select_all(action="DESELECT")
    for o in scoop_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = sc_hub
    bpy.ops.object.join()
    sc_hub.name = "CollectorDrum"
    set_flat_shading(sc_hub)
    bpy.context.scene.cursor.location = scoop_center
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

    main_gear = build_cogwheel("DriveGearMain", (0.72, 0.12, 1.24), 0.52, 0.12, teeth=12, spokes=6)
    upper_gear = build_cogwheel("DriveGearUpper", (-0.64, 0.34, 1.78), 0.26, 0.10, teeth=8, spokes=4)
    chute_gear = build_cogwheel("DriveGearChute", (0.46, -1.04, 1.06), 0.24, 0.09, teeth=8, spokes=4)

    # Conveyor slats carrying sand mounds up the trough (animated smoothly along ramp)
    conveyor_carrier = bpy.data.objects.new("ConveyorCarrier", None)
    conveyor_carrier.location = ramp_center
    conveyor_carrier.rotation_euler = (ramp_pitch, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(conveyor_carrier)
    parent_to(conveyor_carrier, root)
    slats = []
    for s_i in range(6):
        local_y = -0.96 + s_i * 0.38
        wy = ramp_center[1] + math.cos(ramp_pitch) * local_y
        wz = ramp_center[2] - math.sin(ramp_pitch) * local_y + 0.08
        slat = _add_box_part(f"ConveyorSlat_{s_i}", (0.0, wy, wz), (0.86, 0.07, 0.10), timber_mat, rot=(ramp_pitch, 0.0, 0.0))
        sand_chunk = _add_box_part(
            f"ConveyorSand_{s_i}",
            (0.0, wy + math.cos(ramp_pitch) * 0.08, wz - math.sin(ramp_pitch) * 0.08 + 0.03),
            (0.62, 0.20, 0.10),
            sand_mat,
            rot=(ramp_pitch, 0.0, 0.0),
            bevel=0.02,
        )
        parent_to(slat, root)
        parent_to(sand_chunk, root)
        slats.extend([slat, sand_chunk])

    # 8. Armature + NLA Clips ("Idle" & "Operate") for real Blender GLB animations
    arm_data = bpy.data.armatures.new("CollectorArmature")
    arm = bpy.data.objects.new("CollectorRig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    parent_to(arm, root)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    bone_specs = [
        ("ScoopWheel", scoop_center, (scoop_center[0] + 0.4, scoop_center[1], scoop_center[2])),
        ("GearMain", (0.72, 0.12, 1.24), (1.12, 0.12, 1.24)),
        ("GearUpper", (-0.64, 0.34, 1.78), (-0.24, 0.34, 1.78)),
        ("GearChute", (0.46, -1.04, 1.06), (0.86, -1.04, 1.06)),
        ("ConveyorBelt", ramp_center, (ramp_center[0], ramp_center[1] - math.cos(ramp_pitch) * 0.4, ramp_center[2] + math.sin(ramp_pitch) * 0.4)),
        ("LanternHang", (-0.48, -1.42, 1.98), (-0.48, -1.42, 1.62)),
    ]
    for b_name, head, tail in bone_specs:
        eb = arm_data.edit_bones.new(b_name)
        eb.head = head
        eb.tail = tail
        eb.use_deform = False

    bpy.ops.object.mode_set(mode="OBJECT")
    _attach_to_bone(sc_hub, arm, "ScoopWheel")
    _attach_to_bone(main_gear, arm, "GearMain")
    _attach_to_bone(upper_gear, arm, "GearUpper")
    _attach_to_bone(chute_gear, arm, "GearChute")
    for sl in slats:
        _attach_to_bone(sl, arm, "ConveyorBelt")
    for lp in (lantern_chain, lantern_cap, lantern_lamp):
        _attach_to_bone(lp, arm, "LanternHang")

    arm.animation_data_create()
    _author_action(arm, "Idle", [
        (1, {"LanternHang": {"rot": (0.0, 0.0, -0.04)}}),
        (30, {"LanternHang": {"rot": (0.0, 0.0, 0.04)}}),
        (60, {"LanternHang": {"rot": (0.0, 0.0, -0.04)}}),
    ])

    q = math.pi * 0.5
    _author_action(arm, "Operate", [
        (1, {
            "ScoopWheel": {"rot": (0.0, 0.0, 0.0)},
            "GearMain": {"rot": (0.0, 0.0, 0.0)},
            "GearUpper": {"rot": (0.0, 0.0, 0.0)},
            "GearChute": {"rot": (0.0, 0.0, 0.0)},
            "ConveyorBelt": {"loc": (0.0, 0.0, 0.0)},
            "LanternHang": {"rot": (0.0, 0.0, -0.07)},
        }),
        (16, {
            "ScoopWheel": {"rot": (0.0, q, 0.0)},
            "GearMain": {"rot": (0.0, -q, 0.0)},
            "GearUpper": {"rot": (0.0, -q * 1.5, 0.0)},
            "GearChute": {"rot": (0.0, q * 1.5, 0.0)},
            "ConveyorBelt": {"loc": (0.0, 0.18, 0.0)},
            "LanternHang": {"rot": (0.0, 0.0, 0.07)},
        }),
        (31, {
            "ScoopWheel": {"rot": (0.0, q * 2.0, 0.0)},
            "GearMain": {"rot": (0.0, -q * 2.0, 0.0)},
            "GearUpper": {"rot": (0.0, -q * 3.0, 0.0)},
            "GearChute": {"rot": (0.0, q * 3.0, 0.0)},
            "ConveyorBelt": {"loc": (0.0, 0.0, 0.0)},
            "LanternHang": {"rot": (0.0, 0.0, -0.07)},
        }),
        (46, {
            "ScoopWheel": {"rot": (0.0, q * 3.0, 0.0)},
            "GearMain": {"rot": (0.0, -q * 3.0, 0.0)},
            "GearUpper": {"rot": (0.0, -q * 4.5, 0.0)},
            "GearChute": {"rot": (0.0, q * 4.5, 0.0)},
            "ConveyorBelt": {"loc": (0.0, 0.18, 0.0)},
            "LanternHang": {"rot": (0.0, 0.0, 0.07)},
        }),
        (61, {
            "ScoopWheel": {"rot": (0.0, q * 4.0, 0.0)},
            "GearMain": {"rot": (0.0, -q * 4.0, 0.0)},
            "GearUpper": {"rot": (0.0, -q * 6.0, 0.0)},
            "GearChute": {"rot": (0.0, q * 6.0, 0.0)},
            "ConveyorBelt": {"loc": (0.0, 0.0, 0.0)},
            "LanternHang": {"rot": (0.0, 0.0, -0.07)},
        }),
    ])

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


def build_tractor_trailer_medium():
    """Detailed low-poly Heavy Tandem Grain Wagon preserving TrailerCropHeap & TrailerWheel_*."""
    clear_scene()
    root = create_collection_root("TrailerMediumRoot")

    frame_iron = make_material("TrailerMedIron", srgb_color(0.16, 0.18, 0.22), roughness=0.50, metallic=0.70)
    bed_red = make_material("TrailerMedRed", srgb_color(0.72, 0.16, 0.14), roughness=0.44)
    wood_mat = make_material("TrailerMedWood", srgb_color(0.58, 0.38, 0.18), roughness=0.78)
    steel_mat = make_material("TrailerMedSteel", srgb_color(0.68, 0.72, 0.78), roughness=0.30, metallic=0.82)
    amber_mat = make_material("TrailerMedReflector", srgb_color(0.95, 0.65, 0.14), roughness=0.30)
    wheat_mat = make_material("TrailerMedWheat", srgb_color(0.95, 0.78, 0.18), roughness=0.70)
    wheel_mat = make_material("TrailerMedTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)
    rim_mat = make_material("TrailerMedRim", srgb_color(0.84, 0.68, 0.22), roughness=0.34, metallic=0.68)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.36, 0.42), (0.14, 0.74, 0.10), frame_iron, bevel=0.01)
    add_box("TrailerChassis", (0.0, -1.32, 0.36), (1.32, 1.84, 0.12), frame_iron, bevel=0.015)
    add_box("TippingRam", (0.0, -0.78, 0.50), (0.10, 0.10, 0.36), steel_mat, rot=(0.35, 0.0, 0.0))
    add_box("TrailerAxleF", (0.0, -1.04, 0.26), (1.48, 0.10, 0.10), frame_iron)
    add_box("TrailerAxleR", (0.0, -1.62, 0.26), (1.48, 0.10, 0.10), frame_iron)
    add_box("TrailerFloor", (0.0, -1.32, 0.45), (1.26, 1.78, 0.07), wood_mat)

    for side in (-1, 1):
        add_box(f"TrailerWall_{side}", (side * 0.61, -1.32, 0.78), (0.07, 1.78, 0.60), bed_red, bevel=0.01)
        add_box(f"TrailerTopRail_{side}", (side * 0.61, -1.32, 1.10), (0.09, 1.80, 0.07), wood_mat, bevel=0.01)
        for sy in (-0.54, -0.98, -1.42, -1.86):
            add_box(f"StakePocket_{side}_{sy:.2f}", (side * 0.65, sy, 0.78), (0.05, 0.07, 0.62), frame_iron)
    add_box("TrailerFrontWall", (0.0, -0.46, 0.78), (1.28, 0.07, 0.60), bed_red, bevel=0.01)
    add_box("TrailerBackWall", (0.0, -2.18, 0.76), (1.28, 0.07, 0.56), wood_mat, bevel=0.01)
    add_box("RearChuteLip", (0.0, -2.25, 0.48), (1.16, 0.12, 0.06), steel_mat, rot=(0.25, 0.0, 0.0))

    # Front inspection ladder
    add_box("LadderRailL", (-0.18, -0.40, 0.80), (0.04, 0.04, 0.62), steel_mat)
    add_box("LadderRailR", (0.18, -0.40, 0.80), (0.04, 0.04, 0.62), steel_mat)
    for rz in (0.60, 0.78, 0.96):
        add_box(f"LadderRung_{rz:.2f}", (0.0, -0.40, rz), (0.36, 0.03, 0.03), steel_mat)

    # Rear hazard reflectors
    for rx in (-0.48, 0.48):
        add_box(f"Reflector_{rx:.2f}", (rx, -2.23, 0.56), (0.12, 0.04, 0.08), amber_mat)

    # Large mounded golden wheat heap (exact name TrailerCropHeap)
    heap = _build_loft_part(
        "TrailerCropHeap",
        [
            (0.49, 0.0, -1.32, 0.56, 0.80, 12, 1.0),
            (0.84, 0.0, -1.32, 0.50, 0.70, 12, 1.0),
            (1.12, 0.0, -1.32, 0.28, 0.40, 12, 1.0),
        ],
        wheat_mat,
    )
    parent_to(heap, root)

    for axle_idx, (prefix, ay) in enumerate((("TrailerWheel", -1.04), ("TrailerWheel2", -1.62))):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=14, radius=0.26, depth=0.18, location=(side * 0.78, ay, 0.26), rotation=(0.0, math.pi / 2, 0.0)
            )
            w = bpy.context.active_object
            w.name = f"{prefix}_{side}"
            assign_material(w, wheel_mat)
            set_flat_shading(w)
            parent_to(w, root)

            bpy.ops.mesh.primitive_cylinder_add(
                vertices=10, radius=0.145, depth=0.195, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
            )
            hub = bpy.context.active_object
            hub.name = f"{prefix}Hub_{side}"
            assign_material(hub, rim_mat)
            set_flat_shading(hub)
            parent_to(hub, w)

    export_asset("tractor_trailer_medium")


def build_tractor_trailer_high():
    """Detailed low-poly Titan Tri-Axle Mega Grain Hopper preserving TrailerCropHeap & TrailerWheel_*."""
    clear_scene()
    root = create_collection_root("TrailerHighRoot")

    frame_iron = make_material("TrailerHighIron", srgb_color(0.14, 0.16, 0.20), roughness=0.48, metallic=0.74)
    bed_crimson = make_material("TrailerHighCrimson", srgb_color(0.68, 0.14, 0.14), roughness=0.40, metallic=0.18)
    gold_trim = make_material("TrailerHighGold", srgb_color(0.88, 0.66, 0.18), roughness=0.32, metallic=0.65)
    steel_mat = make_material("TrailerHighSteel", srgb_color(0.76, 0.80, 0.86), roughness=0.26, metallic=0.86)
    amber_mat = make_material("TrailerHighBeacon", srgb_color(0.98, 0.64, 0.12), roughness=0.24, emission=srgb_color(0.85, 0.48, 0.06), emission_strength=0.4)
    wheat_mat = make_material("TrailerHighWheat", srgb_color(0.96, 0.80, 0.18), roughness=0.68)
    wheel_mat = make_material("TrailerHighTire", srgb_color(0.08, 0.08, 0.10), roughness=0.90)

    def add_box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.0):
        obj = _add_box_part(name, loc, scale, mat, rot=rot, bevel=bevel)
        parent_to(obj, root)
        return obj

    add_box("HitchTongue", (0.0, -0.38, 0.42), (0.16, 0.78, 0.11), frame_iron, bevel=0.01)
    add_box("TrailerChassis", (0.0, -1.56, 0.36), (1.46, 2.34, 0.13), frame_iron, bevel=0.015)
    for rx in (-0.24, 0.24):
        add_box(f"TippingRam_{rx:.2f}", (rx, -0.84, 0.54), (0.09, 0.09, 0.44), steel_mat, rot=(0.32, 0.0, 0.0))
    for ay in (-1.02, -1.56, -2.10):
        add_box(f"TrailerAxle_{ay:.2f}", (0.0, ay, 0.27), (1.62, 0.10, 0.10), frame_iron)
    add_box("TrailerFloor", (0.0, -1.56, 0.46), (1.40, 2.28, 0.07), steel_mat)

    for side in (-1, 1):
        add_box(f"TrailerWall_{side}", (side * 0.68, -1.56, 0.88), (0.08, 2.28, 0.78), bed_crimson, bevel=0.012)
        add_box(f"TrailerTopRail_{side}", (side * 0.68, -1.56, 1.30), (0.10, 2.30, 0.07), gold_trim, bevel=0.01)
        for sy in (-0.54, -1.04, -1.56, -2.08, -2.58):
            add_box(f"StakePocket_{side}_{sy:.2f}", (side * 0.72, sy, 0.88), (0.05, 0.07, 0.80), frame_iron)
    add_box("TrailerFrontWall", (0.0, -0.45, 0.88), (1.42, 0.08, 0.78), bed_crimson, bevel=0.012)
    add_box("TrailerBackWall", (0.0, -2.67, 0.85), (1.42, 0.08, 0.72), bed_crimson, bevel=0.012)
    add_box("RearAugerChute", (0.0, -2.76, 0.50), (1.24, 0.16, 0.07), steel_mat, rot=(0.24, 0.0, 0.0))

    # Overhead tarp support ribs
    for ry in (-0.84, -1.56, -2.28):
        add_box(f"TarpBow_{ry:.2f}", (0.0, ry, 1.34), (1.36, 0.05, 0.05), steel_mat)

    # Front inspection ladder + rear hazard beacons
    add_box("LadderRailL", (-0.20, -0.39, 0.90), (0.04, 0.04, 0.78), steel_mat)
    add_box("LadderRailR", (0.20, -0.39, 0.90), (0.04, 0.04, 0.78), steel_mat)
    for rz in (0.62, 0.84, 1.06, 1.24):
        add_box(f"LadderRung_{rz:.2f}", (0.0, -0.39, rz), (0.40, 0.03, 0.03), steel_mat)
    for rx in (-0.54, 0.54):
        add_box(f"RearBeacon_{rx:.2f}", (rx, -2.72, 0.62), (0.12, 0.05, 0.09), amber_mat)

    # Huge mounded golden wheat heap (exact name TrailerCropHeap)
    heap = _build_loft_part(
        "TrailerCropHeap",
        [
            (0.50, 0.0, -1.56, 0.64, 1.04, 12, 1.0),
            (0.94, 0.0, -1.56, 0.58, 0.94, 12, 1.0),
            (1.32, 0.0, -1.56, 0.34, 0.56, 12, 1.0),
        ],
        wheat_mat,
    )
    parent_to(heap, root)

    for prefix, ay in (("TrailerWheel", -1.02), ("TrailerWheel2", -1.56), ("TrailerWheel3", -2.10)):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=14, radius=0.27, depth=0.18, location=(side * 0.86, ay, 0.27), rotation=(0.0, math.pi / 2, 0.0)
            )
            w = bpy.context.active_object
            w.name = f"{prefix}_{side}"
            assign_material(w, wheel_mat)
            set_flat_shading(w)
            parent_to(w, root)

            bpy.ops.mesh.primitive_cylinder_add(
                vertices=10, radius=0.15, depth=0.195, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)
            )
            hub = bpy.context.active_object
            hub.name = f"{prefix}Hub_{side}"
            assign_material(hub, gold_trim)
            set_flat_shading(hub)
            parent_to(hub, w)

    export_asset("tractor_trailer_high")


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


def _add_icosphere_part(name, loc, scale, mat, subdivisions=2, rot=(0.0, 0.0, 0.0), jitter=0.0, seed=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if jitter > 0.0:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        for v in bm.verts:
            key = round(v.co.x * 13.7) * 73856093 ^ round(v.co.y * 17.3) * 19349663 ^ round(v.co.z * 19.1) * 83492791
            n = math.sin(key * 0.0001 + seed * 12.7) * 43758.5453
            frac = n - math.floor(n)
            v.co *= 1.0 + (frac - 0.5) * 1.4 * jitter
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
    assign_material(obj, mat)
    set_flat_shading(obj)
    return obj


def _make_lava_channel_mesh(name, points, mat_crust, mat_edge, mat_core, segs=10):
    """Builds a crisp multi-zone low-poly molten river ribbon descending mountain flanks into ocean."""
    bm = bmesh.new()
    rows = []
    for i, (px, py, pz, half_w, thickness) in enumerate(points):
        if i == 0:
            nx, ny = points[1][0] - px, points[1][1] - py
        elif i == len(points) - 1:
            nx, ny = px - points[i - 1][0], py - points[i - 1][1]
        else:
            nx, ny = points[i + 1][0] - points[i - 1][0], points[i + 1][1] - points[i - 1][1]
        length = math.hypot(nx, ny) or 1.0
        rx, ry = -ny / length, nx / length
        row = []
        for s in range(segs):
            u = (s / (segs - 1)) * 2.0 - 1.0
            crown = (1.0 - u * u) * thickness
            ripple = math.sin(i * 1.15 + u * 2.8) * 0.055
            v = bm.verts.new((
                px + rx * half_w * u,
                py + ry * half_w * u,
                pz + crown + ripple,
            ))
            row.append(v)
        rows.append(row)

    for r in range(len(rows) - 1):
        for s in range(segs - 1):
            f = bm.faces.new((rows[r][s], rows[r][s + 1], rows[r + 1][s + 1], rows[r + 1][s]))
            center_dist = abs((s + 0.5) / (segs - 1) - 0.5)
            if center_dist < 0.19:
                f.material_index = 2  # molten yellow core
            elif center_dist < 0.37:
                f.material_index = 1  # bright liquid orange
            else:
                f.material_index = 0  # dark ember crust rim

    obj = _new_bmesh_obj(name, bm, mat=mat_crust, flat=True)
    obj.data.materials.append(mat_edge)
    obj.data.materials.append(mat_core)
    return obj


def _make_lava_delta_pool(name, cx, cy, z, rx, ry, mat_crust, mat_edge, mat_core, seed=1):
    """Creates a multi-ring faceted molten lava shoreline delta merging into ocean waves."""
    bm = bmesh.new()
    segs = 14
    rings = []
    for r_idx, (scale_f, dz) in enumerate([(0.34, 0.22), (0.68, 0.14), (1.0, 0.0)]):
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            wob = 1.0 + 0.18 * math.sin(ang * 3.0 + seed) + 0.10 * math.cos(ang * 5.0 - seed)
            vx = cx + math.cos(ang) * rx * scale_f * wob
            vy = cy + math.sin(ang) * ry * scale_f * wob
            ring.append(bm.verts.new((vx, vy, z + dz)))
        rings.append(ring)

    # Center blazing molten cap
    cap = bm.faces.new(rings[0])
    cap.material_index = 2
    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
            f.material_index = 1 if r_idx == 0 else 0

    obj = _new_bmesh_obj(name, bm, mat=mat_crust, flat=True)
    obj.data.materials.append(mat_edge)
    obj.data.materials.append(mat_core)
    return obj


def build_volcano_island():
    """Colorful, bold low-poly volcano mountain with forked flowing molten lava rivers, deltas, palms & crag rocks."""
    clear_scene()
    root = create_collection_root("VolcanoIslandRoot")

    basalt_dark = make_material("VolcanoBasaltDark", srgb_color(0.24, 0.22, 0.25), roughness=0.92)
    basalt_mid = make_material("VolcanoBasaltMid", srgb_color(0.35, 0.33, 0.38), roughness=0.88)
    basalt_warm = make_material("VolcanoBasaltWarm", srgb_color(0.41, 0.28, 0.24), roughness=0.88)
    basalt_scorched = make_material(
        "VolcanoScorchedRock",
        srgb_color(0.36, 0.16, 0.12),
        roughness=0.84,
        emission=srgb_color(0.62, 0.15, 0.02),
        emission_strength=0.30,
    )
    basalt_ledge = make_material("VolcanoMossLedge", srgb_color(0.40, 0.70, 0.19), roughness=0.82)
    basalt_sand = make_material("VolcanoSandApron", srgb_color(0.96, 0.80, 0.42), roughness=0.88)

    lava_crust_mat = make_material(
        "LavaCrustRed",
        srgb_color(0.84, 0.14, 0.02),
        roughness=0.35,
        emission=srgb_color(0.88, 0.12, 0.01),
        emission_strength=1.35,
    )
    lava_edge_mat = make_material(
        "LavaEdgeOrange",
        srgb_color(1.0, 0.38, 0.02),
        roughness=0.22,
        emission=srgb_color(1.0, 0.32, 0.02),
        emission_strength=2.15,
    )
    lava_core_mat = make_material(
        "LavaCoreYellow",
        srgb_color(1.0, 0.86, 0.12),
        roughness=0.14,
        emission=srgb_color(1.0, 0.78, 0.08),
        emission_strength=2.95,
    )
    pine_mat = make_material("VolcanoPineLeaf", srgb_color(0.18, 0.56, 0.20), roughness=0.76)
    palm_leaf_mat = make_material("VolcanoPalmLeaf", srgb_color(0.28, 0.72, 0.21), roughness=0.74)
    trunk_mat = make_material("VolcanoTrunkBrown", srgb_color(0.42, 0.26, 0.14), roughness=0.84)
    smoke_ember_mat = make_material(
        "VolcanoSmokeEmber",
        srgb_color(0.92, 0.54, 0.34),
        roughness=0.88,
        emission=srgb_color(1.0, 0.45, 0.10),
        emission_strength=1.2,
    )
    smoke_ash_mat = make_material("VolcanoSmokeAsh", srgb_color(0.72, 0.74, 0.80), roughness=0.94)
    steam_mat = make_material("OceanSteamWhite", srgb_color(0.96, 0.98, 1.0), roughness=0.90)

    # Channel directions in Blender XY (glTF Z = -Blender Y)
    # 0: WSW cove cascade (-132 deg), 1: SSE ocean river (-52 deg), 2: ENE sea cliff cascade (+26 deg)
    stream_angles = [math.radians(-132.0), math.radians(-52.0), math.radians(26.0)]

    def ang_dist(a, b):
        return abs((a - b + math.pi) % math.tau - math.pi)

    def radius_profile(z, ang):
        t = max(0.0, min(1.0, (z + 1.0) / 14.6))
        base_r = 11.4 * (1.0 - t) ** 0.76 + 2.45 * t
        east_shelf = 1.85 * max(0.0, math.cos(ang + 0.25)) * (1.0 - t) ** 1.35
        ridge = (
            0.78 * math.sin(ang * 5.0 + z * 0.22)
            + 0.46 * math.cos(ang * 8.0 - z * 0.34)
            + 0.24 * math.sin(ang * 12.0 + 0.9)
        ) * (0.28 + 0.72 * (1.0 - t * 0.62))
        gully = 0.0
        for sa in stream_angles:
            d = ang_dist(ang, sa)
            if d < 0.36:
                notch = math.cos((d / 0.36) * (math.pi * 0.5)) ** 2
                gully -= notch * (0.86 * (1.0 - t * 0.32))
        return max(1.45, base_r + east_shelf + ridge + gully)

    # Crisp 16-segment faceted low-poly mountain cone + hollow glowing caldera bowl
    bm = bmesh.new()
    segs = 16
    z_levels = [-1.05, -0.25, 0.55, 1.9, 3.6, 5.6, 7.8, 10.0, 12.1, 13.6]
    rings = []
    for z in z_levels:
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            r = radius_profile(z, ang)
            rim_dip = 0.0
            if z > 11.2:
                for sa in stream_angles:
                    d = ang_dist(ang, sa)
                    if d < 0.32:
                        rim_dip -= 0.95 * math.cos((d / 0.32) * (math.pi * 0.5)) ** 2
            vz = z + rim_dip + (0.34 * math.sin(ang * 6.0) if z > 12.8 else 0.0)
            ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, vz)))
        rings.append(ring)

    inner_rim = []
    for s in range(segs):
        ang = (s / segs) * math.tau
        r = max(1.35, radius_profile(13.6, ang) * 0.70)
        inner_rim.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, 12.1)))
    inner_bot = []
    for s in range(segs):
        ang = (s / segs) * math.tau
        r = max(0.95, radius_profile(13.6, ang) * 0.48)
        inner_bot.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, 10.9)))

    all_rings = rings + [inner_rim, inner_bot]
    for r_idx in range(len(all_rings) - 1):
        r0 = all_rings[r_idx]
        r1 = all_rings[r_idx + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
            ang = ((s + 0.5) / segs) * math.tau
            min_lava_d = min(ang_dist(ang, sa) for sa in stream_angles)
            if r_idx >= len(rings) - 1:
                f.material_index = 3  # glowing caldera bowl
            elif min_lava_d < 0.24 and r_idx >= 2:
                f.material_index = 3 if r_idx >= 6 else 2  # warm scorched channel walls
            elif r_idx in (1, 2) and min_lava_d > 0.46 and (s % 4 != 0):
                f.material_index = 4  # vibrant mossy foothill shelf wrapping mountain skirt
            elif (s // 2) % 2 == 0:
                f.material_index = 0 if r_idx < 6 else 1
            else:
                f.material_index = 1 if r_idx >= 3 else 0
    cap = bm.faces.new(all_rings[-1])
    cap.material_index = 3

    cone_obj = _new_bmesh_obj("VolcanoCone", bm, mat=basalt_dark, flat=True)
    cone_obj.data.materials.append(basalt_mid)
    cone_obj.data.materials.append(basalt_warm)
    cone_obj.data.materials.append(basalt_scorched)
    cone_obj.data.materials.append(basalt_ledge)
    parent_to(cone_obj, root)

    # Vibrant sandy + mossy foothill ledges placed cleanly outside the mountain skirt
    apron_spots = [
        (-9.6, -5.8, 0.32, (2.7, 2.2, 0.48), basalt_sand),
        (-3.8, -10.8, 0.22, (2.9, 2.0, 0.40), basalt_sand),
        (-10.8, 4.8, 0.55, (3.0, 2.4, 0.65), basalt_ledge),
        (4.2, 10.6, 0.62, (3.0, 2.3, 0.62), basalt_ledge),
        (10.8, 6.4, 0.48, (2.6, 2.1, 0.56), basalt_ledge),
    ]
    for idx, (ax, ay, az, ascale, amat) in enumerate(apron_spots):
        p = _add_icosphere_part(f"VolcanoLedge_{idx}", (ax, ay, az), ascale, amat, subdivisions=1, jitter=0.08, seed=idx + 11)
        parent_to(p, root)

    # Heroic faceted craggy basalt & warm stone buttress outcrops around base perimeter
    rock_spots = [
        (-10.2, -7.2, 0.65, (1.85, 1.55, 1.65), 21, basalt_mid),
        (-5.6, -11.4, 0.58, (1.95, 1.65, 1.75), 22, basalt_dark),
        (2.8, -11.2, 0.60, (1.75, 1.55, 1.55), 23, basalt_warm),
        (11.4, -6.8, 0.55, (2.10, 1.80, 1.90), 24, basalt_dark),
        (13.2, 0.8, 0.35, (1.85, 1.65, 1.60), 25, basalt_mid),
        (9.2, 9.4, 0.65, (1.75, 1.60, 1.65), 26, basalt_warm),
        (-2.2, 11.2, 0.72, (1.90, 1.65, 1.75), 27, basalt_mid),
        (-11.4, 0.8, 0.62, (1.80, 1.50, 1.60), 28, basalt_dark),
    ]
    for idx, (rx, ry, rz, rscale, rseed, rmat) in enumerate(rock_spots):
        rk = _add_icosphere_part(f"VolcanoCliffRock_{idx}", (rx, ry, rz), rscale, rmat, subdivisions=1, jitter=0.09, seed=rseed)
        parent_to(rk, root)

    # Stylized upper-foothill pines + coastal tropical palms standing cleanly outside the basalt skirt
    pine_spots = [
        (-9.6, 5.8, 1.05, 1.25),
        (-7.6, 8.6, 1.15, 1.05),
        (4.0, 10.6, 1.02, 1.18),
        (10.6, 6.8, 0.96, 1.08),
    ]
    for idx, (px, py, pz, ps) in enumerate(pine_spots):
        trunk = _build_loft_part(
            f"VolcanoPineTrunk_{idx}",
            [
                (pz - 0.35, px, py, 0.18 * ps, 0.18 * ps, 6, None),
                (pz + 1.20 * ps, px, py, 0.09 * ps, 0.09 * ps, 6, None),
            ],
            trunk_mat,
        )
        parent_to(trunk, root)
        for tier, (tz0, tr0, tz1) in enumerate([(0.70, 0.96, 1.85), (1.45, 0.76, 2.55), (2.15, 0.54, 3.15)]):
            cone = _build_loft_part(
                f"VolcanoPineCrown_{idx}_{tier}",
                [
                    (pz + tz0 * ps, px, py, tr0 * ps, tr0 * ps, 6, None),
                    (pz + tz1 * ps, px, py, 0.06 * ps, 0.06 * ps, 6, None),
                ],
                pine_mat,
            )
            parent_to(cone, root)

    palm_spots = [
        (-11.4, -3.2, 0.52, 1.20, -0.35),
        (-11.8, 2.6, 0.55, 1.12, -0.25),
    ]
    for idx, (px, py, pz, ps, lean) in enumerate(palm_spots):
        trunk = _build_loft_part(
            f"VolcanoPalmTrunk_{idx}",
            [
                (pz - 0.25, px, py, 0.16 * ps, 0.16 * ps, 6, None),
                (pz + 1.3 * ps, px + lean * 0.45, py + lean * 0.2, 0.12 * ps, 0.12 * ps, 6, None),
                (pz + 2.6 * ps, px + lean * 0.9, py + lean * 0.4, 0.08 * ps, 0.08 * ps, 6, None),
            ],
            trunk_mat,
        )
        parent_to(trunk, root)
        top_x, top_y, top_z = px + lean * 0.9, py + lean * 0.4, pz + 2.6 * ps
        for f_idx in range(6):
            fa = (f_idx / 6) * math.tau
            frond = _add_box_part(
                f"VolcanoPalmFrond_{idx}_{f_idx}",
                (top_x + math.cos(fa) * 0.72 * ps, top_y + math.sin(fa) * 0.72 * ps, top_z - 0.08),
                (1.45 * ps, 0.36 * ps, 0.07 * ps),
                palm_leaf_mat,
                rot=(0.0, 0.26, fa),
            )
            parent_to(frond, root)

    # Blazing sunken molten caldera pool inside crater (kept snugly inside crater bowl)
    crater_lava = _build_loft_part(
        "LavaCrater",
        [
            (11.1, 0.0, 0.0, 1.55, 1.55, 12, None),
            (12.15, 0.0, 0.0, 1.48, 1.48, 12, None),
            (12.40, 0.0, 0.0, 0.85, 0.85, 12, None),
        ],
        lava_core_mat,
        cap_bottom=False,
    )
    parent_to(crater_lava, root)

    # 3 primary wide liquid lava rivers + 1 forked cove tributary (LavaStream_0..3)
    for s_idx, sa in enumerate(stream_angles):
        pts = []
        steps = 18
        for k in range(steps):
            u = k / (steps - 1)
            z = 12.25 * (1.0 - u) + (-0.52) * u
            wiggle = math.sin(u * math.tau * 1.15 + s_idx * 1.8) * (0.16 * math.sin(u * math.pi))
            ang = sa + wiggle
            r = radius_profile(max(-0.5, z), ang) + 0.14 + 0.18 * u
            half_w = 0.56 + 1.05 * (u ** 1.15)
            thick = 0.28 - 0.08 * u
            pts.append((math.cos(ang) * r, math.sin(ang) * r, z, half_w, thick))
        stream = _make_lava_channel_mesh(f"LavaStream_{s_idx}", pts, lava_crust_mat, lava_edge_mat, lava_core_mat, segs=10)
        parent_to(stream, root)

        # Wide shoreline Lava Delta Pool where the river meets beach rock / sea level
        last_x, last_y, _, _, _ = pts[-1]
        delta = _make_lava_delta_pool(
            f"LavaDelta_{s_idx}",
            last_x * 1.03,
            last_y * 1.03,
            -0.22,
            2.15,
            1.75,
            lava_crust_mat,
            lava_edge_mat,
            lava_core_mat,
            seed=s_idx + 1,
        )
        parent_to(delta, root)

    # Forked tributary lava vein splitting cleanly from main WSW stream down to cove pool
    fork_pts = []
    for k in range(12):
        u = k / 11
        z = 7.4 * (1.0 - u) + (-0.32) * u
        u_main = (12.25 - 7.4) / (12.25 + 0.52)
        main_wiggle = math.sin(u_main * math.tau * 1.15) * (0.16 * math.sin(u_main * math.pi))
        base_sa = stream_angles[0] + main_wiggle
        ang = base_sa * (1.0 - u) + math.radians(-105.0) * u
        r = radius_profile(max(-0.3, z), ang) + 0.10 + 0.18 * u
        half_w = 0.34 + 0.60 * u
        fork_pts.append((math.cos(ang) * r, math.sin(ang) * r, z, half_w, 0.20))
    fork_stream = _make_lava_channel_mesh("LavaStream_3", fork_pts, lava_crust_mat, lava_edge_mat, lava_core_mat, segs=10)
    parent_to(fork_stream, root)

    # Tall stylized glowing-ember -> ash-grey eruption cloud column above crater
    smoke_puffs = [
        (0.0, 0.0, 14.2, (1.28, 1.24, 1.08), smoke_ember_mat),
        (0.42, -0.30, 15.6, (1.58, 1.48, 1.25), smoke_ember_mat),
        (-0.32, 0.36, 17.1, (1.88, 1.76, 1.45), smoke_ash_mat),
        (0.48, 0.20, 18.8, (2.22, 2.02, 1.62), smoke_ash_mat),
        (0.12, -0.24, 20.6, (2.52, 2.28, 1.78), smoke_ash_mat),
    ]
    for idx, (sx, sy, sz, sscale, smat) in enumerate(smoke_puffs):
        puff = _add_icosphere_part(f"CraterSmoke_{idx}", (sx, sy, sz), sscale, smat, subdivisions=2, jitter=0.06, seed=40 + idx)
        parent_to(puff, root)

    # Sea-entry steam billows around lava delta ocean mouths
    for s_idx in range(len(stream_angles)):
        sa = stream_angles[s_idx]
        r_sea = radius_profile(-0.25, sa) + 1.05
        cx, cy = math.cos(sa) * r_sea, math.sin(sa) * r_sea
        for sub_idx, (dx, dy, dz, sc) in enumerate([
            (0.0, 0.0, 0.42, 1.20),
            (0.72, -0.58, 1.05, 1.42),
            (-0.55, 0.65, 1.62, 1.10),
        ]):
            puff = _add_icosphere_part(
                f"OceanSteam_{s_idx}_{sub_idx}",
                (cx + dx, cy + dy, dz),
                (sc, sc * 0.92, sc * 0.78),
                steam_mat,
                subdivisions=1,
                jitter=0.07,
                seed=70 + s_idx * 10 + sub_idx,
            )
            parent_to(puff, root)

    export_asset("volcano_island")


def _add_skull_flag_assembly(name_prefix, mast_x, mast_y, z_bot, height, width, flag_bg_mat, flag_skull_mat, wood_mat, root):
    """Creates a tapered wooden mast pole with a wavy low-poly skull flag banner (two material slots for faction tinting)."""
    pole = _build_loft_part(
        f"{name_prefix}_Pole",
        [
            (z_bot, mast_x, mast_y, 0.055, 0.055, 6, None),
            (z_bot + height, mast_x, mast_y, 0.032, 0.032, 6, None),
        ],
        wood_mat,
    )
    parent_to(pole, root)

    # Billowing flag blowing backward (-Y in Blender = +Z in glTF)
    bm = bmesh.new()
    segs_y = 6
    segs_z = 3
    verts = []
    fz_top = z_bot + height - 0.06
    fz_bot = fz_top - width * 0.64
    for iz in range(segs_z):
        uz = iz / (segs_z - 1)
        z = fz_bot * (1.0 - uz) + fz_top * uz
        row = []
        for iy in range(segs_y):
            uy = iy / (segs_y - 1)
            y = mast_y - uy * width
            wave_x = math.sin(uy * math.pi * 1.45) * 0.14 * uy
            taper_z = (1.0 - abs(uz - 0.5) * 0.18 * uy)
            row.append(bm.verts.new((mast_x + wave_x, y, fz_bot + (z - fz_bot) * taper_z)))
        verts.append(row)

    for iz in range(segs_z - 1):
        for iy in range(segs_y - 1):
            bm.faces.new((verts[iz][iy], verts[iz][iy + 1], verts[iz + 1][iy + 1], verts[iz + 1][iy]))

    flag_obj = _new_bmesh_obj(f"{name_prefix}_Banner", bm, mat=flag_bg_mat, flat=True)
    parent_to(flag_obj, root)

    # Stylized white skull & crossbones emblem on both faces of banner
    cy = mast_y - width * 0.45
    cz = (fz_top + fz_bot) * 0.5
    cx = mast_x + 0.06
    skull = _add_box_part(f"{name_prefix}_Skull", (cx, cy, cz + 0.03), (0.09, width * 0.24, width * 0.20), flag_skull_mat, bevel=0.015)
    parent_to(skull, root)
    jaw = _add_box_part(f"{name_prefix}_Jaw", (cx, cy, cz - 0.08 * width), (0.085, width * 0.14, width * 0.08), flag_skull_mat)
    parent_to(jaw, root)
    for rot_x in (0.68, -0.68):
        bone = _add_box_part(
            f"{name_prefix}_Bone_{rot_x:.1f}",
            (cx, cy, cz - 0.04 * width),
            (0.08, width * 0.38, width * 0.065),
            flag_skull_mat,
            rot=(rot_x, 0.0, 0.0),
        )
        parent_to(bone, root)


def _add_ship_sail(name, mast_y, z_bot, z_top, width, bulge, sail_mat, spar_mat, root, skull_mat=None):
    """Builds a curved billowing low-poly square sail with horizontal yardarm spar."""
    bm = bmesh.new()
    segs_x = 6
    segs_z = 5
    grid = []
    for iz in range(segs_z):
        uz = iz / (segs_z - 1)
        z = z_bot * (1.0 - uz) + z_top * uz
        row = []
        for ix in range(segs_x):
            ux = (ix / (segs_x - 1)) * 2.0 - 1.0
            x = ux * (width * 0.5) * (1.0 - 0.08 * (1.0 - uz))
            bell = math.sin(uz * math.pi) * math.cos(ux * math.pi * 0.45) * bulge
            row.append(bm.verts.new((x, mast_y + 0.16 + bell, z)))
        grid.append(row)

    for iz in range(segs_z - 1):
        for ix in range(segs_x - 1):
            bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))

    sail = _new_bmesh_obj(name, bm, mat=sail_mat, flat=True)
    parent_to(sail, root)

    for tag, sz in (("Top", z_top), ("Bot", z_bot)):
        spar = _add_box_part(f"{name}_Spar_{tag}", (0.0, mast_y + 0.10, sz), (width * 1.12, 0.12, 0.12), spar_mat)
        parent_to(spar, root)

    if skull_mat is not None:
        cz = (z_bot + z_top) * 0.52
        cy = mast_y + 0.16 + bulge * 0.96
        cr = width * 0.18
        sk = _add_box_part(f"{name}_CrestSkull", (0.0, cy, cz + cr * 0.25), (cr * 1.15, 0.12, cr * 1.0), skull_mat, bevel=0.03)
        parent_to(sk, root)
        jw = _add_box_part(f"{name}_CrestJaw", (0.0, cy, cz - cr * 0.35), (cr * 0.70, 0.11, cr * 0.42), skull_mat)
        parent_to(jw, root)
        for ry in (0.65, -0.65):
            bn = _add_box_part(f"{name}_CrestBone_{ry:.1f}", (0.0, cy - 0.02, cz - cr * 0.18), (cr * 1.85, 0.09, cr * 0.32), skull_mat, rot=(0.0, ry, 0.0))
            parent_to(bn, root)


def build_pirate_boat_small():
    """Faction 1 Coastal Raiders landing rowboat with oars, cargo crates, barrels & skull flag (+Y bow)."""
    clear_scene()
    root = create_collection_root("PirateBoatSmallRoot")

    hull_wood = make_material("BoatWoodHull", srgb_color(0.46, 0.27, 0.13), roughness=0.80)
    trim_wood = make_material("BoatWoodDark", srgb_color(0.30, 0.17, 0.08), roughness=0.84)
    deck_wood = make_material("BoatDeckLight", srgb_color(0.58, 0.38, 0.20), roughness=0.78)
    iron_mat = make_material("BoatIron", srgb_color(0.24, 0.26, 0.30), roughness=0.45, metallic=0.82)
    crate_mat = make_material("BoatCrate", srgb_color(0.68, 0.46, 0.22), roughness=0.78)
    flag_bg = make_material("PirateFlagBg", srgb_color(0.82, 0.14, 0.14), roughness=0.72)
    flag_skull = make_material("PirateFlagSkull", srgb_color(0.96, 0.96, 0.96), roughness=0.60)

    # Multi-station boat hull (+Y forward bow, tapered stern, hollow deck recess)
    hull = _build_loft_part(
        "BoatHull",
        [
            (-0.32, 0.0, -0.10, 0.56, 1.55, 12, 0.28),
            (0.08, 0.0, -0.05, 0.82, 2.05, 12, 0.22),
            (0.56, 0.0, 0.0, 0.96, 2.35, 12, 0.18),
        ],
        hull_wood,
    )
    parent_to(hull, root)

    # Inner deck floor plank plate + gunwale rim rail
    deck = _add_box_part("BoatDeck", (0.0, -0.08, 0.22), (1.35, 3.25, 0.10), deck_wood)
    parent_to(deck, root)
    keel = _add_box_part("BoatKeel", (0.0, 0.10, -0.34), (0.16, 3.45, 0.16), trim_wood)
    parent_to(keel, root)

    for side in (-1, 1):
        rail = _add_box_part(f"BoatGunwale_{side}", (side * 0.84, -0.05, 0.62), (0.14, 3.25, 0.14), trim_wood, rot=(0.0, 0.0, side * -0.08))
        parent_to(rail, root)

    # 3 wooden bench seats across beam
    for idx, sy in enumerate((-1.05, 0.0, 1.05)):
        w = 1.48 if idx == 1 else 1.24
        seat = _add_box_part(f"BoatSeat_{idx}", (0.0, sy, 0.42), (w, 0.30, 0.09), trim_wood)
        parent_to(seat, root)

    # Paired wooden oars resting on starboard & port oarlocks
    for side in (-1, 1):
        for idx, oy in enumerate((-0.45, 0.55)):
            shaft = _add_box_part(
                f"BoatOar_{side}_{idx}",
                (side * 1.15, oy - 0.12, 0.32),
                (1.25, 0.07, 0.07),
                deck_wood,
                rot=(0.0, side * 0.34, side * -0.22),
            )
            parent_to(shaft, root)
            blade = _add_box_part(
                f"BoatPaddle_{side}_{idx}",
                (side * 1.72, oy - 0.22, 0.08),
                (0.46, 0.20, 0.04),
                crate_mat,
                rot=(0.0, side * 0.34, side * -0.22),
            )
            parent_to(blade, root)

    # Cargo crate + banded barrel aft
    crate = _add_box_part("BoatCrate", (-0.28, -1.42, 0.50), (0.56, 0.56, 0.52), crate_mat)
    parent_to(crate, root)
    barrel = _build_loft_part(
        "BoatBarrel",
        [
            (0.24, 0.32, -1.45, 0.22, 0.22, 8, None),
            (0.52, 0.32, -1.45, 0.26, 0.26, 8, None),
            (0.80, 0.32, -1.45, 0.22, 0.22, 8, None),
        ],
        trim_wood,
    )
    parent_to(barrel, root)
    hoop = _add_box_part("BoatBarrelHoop", (0.32, -1.45, 0.52), (0.54, 0.54, 0.08), iron_mat)
    parent_to(hoop, root)

    # Stern faction skull flag
    _add_skull_flag_assembly("BoatFlag", 0.0, -1.95, 0.45, 2.35, 1.15, flag_bg, flag_skull, trim_wood, root)

    export_asset("pirate_boat_small")


def build_pirate_ship_medium():
    """Faction 2 Black Tide Pirates two-masted brigantine sailing ship with cannons & faction sails."""
    clear_scene()
    root = create_collection_root("PirateShipMediumRoot")

    hull_wood = make_material("ShipMedWood", srgb_color(0.42, 0.24, 0.12), roughness=0.80)
    trim_wood = make_material("ShipMedTrim", srgb_color(0.25, 0.15, 0.08), roughness=0.84)
    deck_wood = make_material("ShipMedDeck", srgb_color(0.60, 0.42, 0.22), roughness=0.76)
    sail_main = make_material("PirateSailPrimary", srgb_color(0.14, 0.19, 0.30), roughness=0.78)
    sail_trim = make_material("PirateSailSecondary", srgb_color(0.92, 0.89, 0.80), roughness=0.80)
    iron_mat = make_material("ShipMedIron", srgb_color(0.22, 0.24, 0.28), roughness=0.42, metallic=0.84)
    gold_mat = make_material("ShipMedBrass", srgb_color(0.86, 0.66, 0.18), roughness=0.30, metallic=0.85)
    flag_bg = make_material("PirateFlagBg", srgb_color(0.12, 0.22, 0.44), roughness=0.72)
    flag_skull = make_material("PirateFlagSkull", srgb_color(0.96, 0.96, 0.96), roughness=0.60)

    # Swept 10.6m ship hull
    hull = _build_loft_part(
        "ShipMedHull",
        [
            (-0.65, 0.0, -0.20, 1.15, 3.85, 14, 0.28),
            (0.35, 0.0, -0.10, 1.72, 4.95, 14, 0.22),
            (1.45, 0.0, 0.0, 1.92, 5.45, 14, 0.18),
        ],
        hull_wood,
    )
    parent_to(hull, root)

    deck = _add_box_part("ShipMedDeck", (0.0, -0.15, 1.25), (3.15, 8.60, 0.20), deck_wood)
    parent_to(deck, root)
    aft_deck = _add_box_part("ShipMedQuarterdeck", (0.0, -3.55, 1.88), (2.95, 2.75, 1.10), hull_wood)
    parent_to(aft_deck, root)
    aft_trim = _add_box_part("ShipMedAftTrim", (0.0, -3.55, 2.50), (3.08, 2.82, 0.16), trim_wood)
    parent_to(aft_trim, root)

    # Bowsprit spar jutting cleanly forward (+Y)
    bowsprit = _add_box_part("ShipMedBowsprit", (0.0, 5.85, 2.05), (0.20, 3.20, 0.20), trim_wood, rot=(0.24, 0.0, 0.0))
    parent_to(bowsprit, root)

    # Side bulwark rails + 2 broadside cannons per side
    for side in (-1, 1):
        rail = _add_box_part(f"ShipMedRail_{side}", (side * 1.72, 0.0, 1.70), (0.18, 8.40, 0.45), trim_wood)
        parent_to(rail, root)
        for c_idx, cy in enumerate((-0.85, 1.35)):
            cannon = _add_box_part(
                f"ShipMedCannon_{side}_{c_idx}",
                (side * 1.78, cy, 1.48),
                (0.92, 0.26, 0.26),
                iron_mat,
                rot=(0.0, side * -0.06, 0.0),
            )
            parent_to(cannon, root)

    # Foremast + Taller Mainmast with billowing sails
    fore_mast = _build_loft_part("ShipMedForeMast", [(1.25, 0.0, 2.15, 0.16, 0.16, 8, None), (6.5, 0.0, 2.15, 0.10, 0.10, 8, None)], trim_wood)
    parent_to(fore_mast, root)
    _add_ship_sail("SailFore", 2.15, 2.35, 5.35, 3.15, 0.55, sail_trim, trim_wood, root)

    main_mast = _build_loft_part("ShipMedMainMast", [(1.25, 0.0, -0.55, 0.20, 0.20, 8, None), (8.4, 0.0, -0.55, 0.11, 0.11, 8, None)], trim_wood)
    parent_to(main_mast, root)
    _add_ship_sail("SailMain", -0.55, 2.45, 6.45, 4.15, 0.72, sail_main, trim_wood, root, skull_mat=flag_skull)

    # Helm wheel + masthead Pirate Flag
    helm = _add_box_part("ShipMedHelm", (0.0, -2.55, 2.75), (0.68, 0.12, 0.68), gold_mat)
    parent_to(helm, root)
    _add_skull_flag_assembly("ShipMedFlag", 0.0, -0.55, 7.2, 2.2, 1.65, flag_bg, flag_skull, trim_wood, root)

    export_asset("pirate_ship_medium")


def build_pirate_warship_large():
    """Faction 3 Blood Skull & Faction 4 Legendary 3-masted pirate galleon matching reference screenshot."""
    clear_scene()
    root = create_collection_root("PirateWarshipLargeRoot")

    hull_wood = make_material("GalleonWoodMain", srgb_color(0.45, 0.25, 0.12), roughness=0.78)
    hull_dark = make_material("GalleonWoodDark", srgb_color(0.24, 0.14, 0.08), roughness=0.84)
    deck_wood = make_material("GalleonDeckPlank", srgb_color(0.62, 0.43, 0.22), roughness=0.76)
    gold_trim = make_material("GalleonGoldTrim", srgb_color(0.88, 0.68, 0.20), roughness=0.28, metallic=0.86)
    cabin_glow = make_material(
        "GalleonWindowGlow",
        srgb_color(1.0, 0.80, 0.28),
        roughness=0.20,
        emission=srgb_color(1.0, 0.72, 0.18),
        emission_strength=1.4,
    )
    sail_black = make_material("PirateSailPrimary", srgb_color(0.11, 0.12, 0.16), roughness=0.76)
    sail_white = make_material("PirateSailSecondary", srgb_color(0.94, 0.91, 0.82), roughness=0.78)
    iron_mat = make_material("GalleonCannonIron", srgb_color(0.20, 0.22, 0.26), roughness=0.38, metallic=0.86)
    flag_bg = make_material("PirateFlagBg", srgb_color(0.76, 0.10, 0.12), roughness=0.70)
    flag_skull = make_material("PirateFlagSkull", srgb_color(0.97, 0.97, 0.97), roughness=0.58)

    # 16.0m Towering Galleon Hull
    hull = _build_loft_part(
        "GalleonHull",
        [
            (-0.95, 0.0, -0.25, 1.55, 5.45, 14, 0.28),
            (0.45, 0.0, -0.10, 2.38, 7.15, 14, 0.22),
            (2.15, 0.0, 0.0, 2.65, 8.05, 14, 0.18),
        ],
        hull_wood,
    )
    parent_to(hull, root)

    # Main deck + High Aft Stern Castle + Raised Bow Forecastle
    main_deck = _add_box_part("GalleonMainDeck", (0.0, -0.20, 1.92), (4.45, 12.6, 0.24), deck_wood)
    parent_to(main_deck, root)

    stern_castle = _add_box_part("GalleonSternCastle", (0.0, -5.25, 2.95), (4.15, 3.85, 2.05), hull_wood)
    parent_to(stern_castle, root)
    stern_roof = _add_box_part("GalleonSternTrim", (0.0, -5.25, 4.05), (4.35, 4.00, 0.20), gold_trim)
    parent_to(stern_roof, root)
    for wx in (-1.15, 0.0, 1.15):
        win = _add_box_part(f"GalleonCabinWin_{wx:.1f}", (wx, -7.20, 3.05), (0.62, 0.12, 0.72), cabin_glow)
        parent_to(win, root)

    forecastle = _add_box_part("GalleonForecastle", (0.0, 5.15, 2.48), (3.15, 2.75, 1.05), hull_dark)
    parent_to(forecastle, root)
    bowsprit = _add_box_part("GalleonBowsprit", (0.0, 8.25, 3.15), (0.28, 4.85, 0.28), hull_dark, rot=(0.24, 0.0, 0.0))
    parent_to(bowsprit, root)

    # Triangular White Fore-Jib Sail on Bowsprit
    bm_jib = bmesh.new()
    v0 = bm_jib.verts.new((0.0, 4.05, 6.9))
    v1 = bm_jib.verts.new((0.0, 4.05, 3.4))
    v2 = bm_jib.verts.new((0.28, 8.65, 3.3))
    bm_jib.faces.new((v0, v1, v2))
    jib_obj = _new_bmesh_obj("SailBowJib", bm_jib, mat=sail_black, flat=True)
    parent_to(jib_obj, root)

    # Bulwark timber rails + external hull ribs + 4 broadside cannons per side
    for side in (-1, 1):
        rail = _add_box_part(f"GalleonRail_{side}", (side * 2.48, -0.1, 2.42), (0.24, 12.2, 0.65), hull_dark)
        parent_to(rail, root)
        stripe = _add_box_part(f"GalleonStripe_{side}", (side * 2.62, -0.2, 1.98), (0.12, 13.8, 0.22), gold_trim)
        parent_to(stripe, root)
        for r_idx, ry in enumerate((-3.2, -1.1, 1.0, 3.1)):
            rib = _add_box_part(f"GalleonRib_{side}_{r_idx}", (side * 2.50, ry, 1.15), (0.16, 0.28, 1.85), hull_dark)
            parent_to(rib, root)
            cannon = _add_box_part(
                f"CannonPort_{'L' if side < 0 else 'R'}_{r_idx}",
                (side * 2.55, ry + 0.55, 1.55),
                (1.15, 0.34, 0.34),
                iron_mat,
                rot=(0.0, side * -0.05, 0.0),
            )
            parent_to(cannon, root)

    # 3 Masts: Fore (y=3.6), Tall Main with Crow's Nest (y=-0.3), Mizzen (y=-4.4)
    fore_m = _build_loft_part("GalleonForeMast", [(1.9, 0.0, 3.6, 0.22, 0.22, 8, None), (9.6, 0.0, 3.6, 0.13, 0.13, 8, None)], hull_dark)
    parent_to(fore_m, root)
    _add_ship_sail("SailGalleonFore", 3.6, 3.65, 7.65, 4.4, 0.72, sail_black, hull_dark, root)

    main_m = _build_loft_part("GalleonMainMast", [(1.9, 0.0, -0.3, 0.28, 0.28, 8, None), (12.4, 0.0, -0.3, 0.14, 0.14, 8, None)], hull_dark)
    parent_to(main_m, root)
    nest = _build_loft_part("GalleonCrowsNest", [(9.1, 0.0, -0.3, 0.58, 0.58, 8, None), (9.65, 0.0, -0.3, 0.72, 0.72, 8, None)], hull_dark)
    parent_to(nest, root)
    _add_ship_sail("SailGalleonMainLower", -0.3, 3.25, 8.45, 6.2, 1.05, sail_black, hull_dark, root, skull_mat=flag_skull)
    _add_ship_sail("SailGalleonMainTop", -0.3, 9.75, 11.65, 3.4, 0.48, sail_white, hull_dark, root)

    mizzen_m = _build_loft_part("GalleonMizzenMast", [(3.8, 0.0, -4.4, 0.20, 0.20, 8, None), (9.8, 0.0, -4.4, 0.12, 0.12, 8, None)], hull_dark)
    parent_to(mizzen_m, root)
    _add_ship_sail("SailGalleonMizzen", -4.4, 4.65, 8.25, 3.6, 0.55, sail_black, hull_dark, root)

    # Towering Mainmast Skull Pennant + Stern Faction Flag
    _add_skull_flag_assembly("GalleonPeakFlag", 0.0, -0.3, 11.2, 2.6, 2.2, flag_bg, flag_skull, hull_dark, root)
    _add_skull_flag_assembly("GalleonSternFlag", 0.0, -6.9, 4.0, 2.8, 1.65, flag_bg, flag_skull, hull_dark, root)

    export_asset("pirate_warship_large")


def build_cutlass():
    """Curved steel pirate saber with brass basket guard oriented +Y/+Z for HandSocket_R."""
    clear_scene()
    root = create_collection_root("CutlassRoot")

    grip_mat = make_material("CutlassLeather", srgb_color(0.24, 0.13, 0.08), roughness=0.72)
    brass_mat = make_material("CutlassBrass", srgb_color(0.88, 0.68, 0.22), roughness=0.26, metallic=0.88)
    blade_mat = make_material("CutlassSteel", srgb_color(0.76, 0.80, 0.86), roughness=0.22, metallic=0.92)
    spine_mat = make_material("CutlassSpine", srgb_color(0.36, 0.40, 0.46), roughness=0.36, metallic=0.84)

    # Leather grip at origin (HandSocket_R) + brass pommel + curved D-guard
    grip = _build_loft_part(
        "CutlassGrip",
        [
            (-0.08, 0.0, 0.0, 0.018, 0.022, 8, None),
            (0.08, 0.0, 0.0, 0.017, 0.021, 8, None),
        ],
        grip_mat,
    )
    parent_to(grip, root)
    pommel = _add_box_part("CutlassPommel", (0.0, 0.0, -0.095), (0.044, 0.048, 0.036), brass_mat, bevel=0.008)
    parent_to(pommel, root)
    guard_plate = _add_box_part("CutlassGuard", (0.0, 0.0, 0.095), (0.075, 0.095, 0.022), brass_mat, bevel=0.004)
    parent_to(guard_plate, root)
    knuckle_bow = _add_box_part("CutlassBow", (0.0, -0.052, 0.0), (0.018, 0.018, 0.18), brass_mat)
    parent_to(knuckle_bow, root)

    # Curved scimitar blade extending +Z/+Y from hilt
    blade_dir = Vector((0.0, 0.30, 0.95)).normalized()
    blade_fwd = Vector((0.0, 0.95, -0.30)).normalized()
    pts = [
        (blade_dir * 0.10 + blade_fwd * 0.0, 0.010, 0.046),
        (blade_dir * 0.28 + blade_fwd * 0.018, 0.009, 0.052),
        (blade_dir * 0.48 + blade_fwd * 0.055, 0.008, 0.058),
        (blade_dir * 0.66 + blade_fwd * 0.115, 0.006, 0.044),
        (blade_dir * 0.78 + blade_fwd * 0.165, 0.003, 0.014),
    ]
    _add_loft_along_axis(
        "CutlassBlade",
        [(p, rx, rz, blade_dir, blade_fwd) for p, rx, rz in pts],
        blade_mat,
        parent_obj=root,
    )
    spine = _add_box_part("CutlassSpineRib", (0.0, 0.16, 0.38), (0.014, 0.018, 0.45), spine_mat, rot=(-0.32, 0.0, 0.0))
    parent_to(spine, root)

    export_asset("cutlass")


def build_pirate():
    """Animated rigged 11-bone Pirate Raider (+Y forward -> -Z in glTF) with tintable faction bandana/vest & HandSocket_R."""
    clear_scene()
    bpy.context.scene.render.fps = 30

    skin_mat = make_material("PirateSkin", srgb_color(0.84, 0.59, 0.41), roughness=0.60)
    beard_mat = make_material("PirateBeard", srgb_color(0.20, 0.12, 0.08), roughness=0.80)
    shirt_mat = make_material("PirateShirt", srgb_color(0.92, 0.89, 0.82), roughness=0.72)
    vest_mat = make_material("PirateFactionCloth", srgb_color(0.78, 0.16, 0.16), roughness=0.74)
    sash_mat = make_material("PirateSash", srgb_color(0.68, 0.14, 0.18), roughness=0.72)
    pants_mat = make_material("PiratePants", srgb_color(0.20, 0.22, 0.28), roughness=0.82)
    boot_mat = make_material("PirateBoots", srgb_color(0.24, 0.15, 0.09), roughness=0.62)
    gold_mat = make_material("PirateGold", srgb_color(0.92, 0.72, 0.20), roughness=0.26, metallic=0.88)
    hat_mat = make_material("PirateTricorneHat", srgb_color(0.14, 0.14, 0.17), roughness=0.74)
    eye_mat = make_material("PirateEye", srgb_color(0.12, 0.10, 0.10), roughness=0.25)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0.0, 0.0, 0.0))
    arm = bpy.context.active_object
    arm.name = "PirateRig"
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

    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.82), (0.0, 0.0, 0.94), align_z=(0.0, -1.0, 0.0))
    b_torso = add_bone("Torso", (0.0, 0.0, 0.94), (0.0, 0.0, 1.40), b_pelvis, align_z=(0.0, -1.0, 0.0))
    add_bone("Head", (0.0, 0.0, 1.40), (0.0, 0.0, 1.76), b_torso, align_z=(0.0, -1.0, 0.0))

    b_arm_l = add_bone("Arm_L", (-0.23, 0.0, 1.34), (-0.29, 0.0, 1.08), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Forearm_L", (-0.29, 0.0, 1.08), (-0.33, 0.03, 0.78), b_arm_l, align_z=(0.0, 1.0, 0.0))

    b_arm_r = add_bone("Arm_R", (0.23, 0.0, 1.34), (0.29, 0.0, 1.08), b_torso, align_z=(0.0, 1.0, 0.0))
    add_bone("Forearm_R", (0.29, 0.0, 1.08), (0.33, 0.03, 0.78), b_arm_r, align_z=(0.0, 1.0, 0.0))

    b_leg_l = add_bone("Leg_L", (-0.11, 0.0, 0.84), (-0.12, 0.0, 0.44), b_pelvis, align_z=(0.0, 1.0, 0.0))
    add_bone("Shin_L", (-0.12, 0.0, 0.44), (-0.12, 0.0, 0.04), b_leg_l, align_z=(0.0, 1.0, 0.0))

    b_leg_r = add_bone("Leg_R", (0.11, 0.0, 0.84), (0.12, 0.0, 0.44), b_pelvis, align_z=(0.0, 1.0, 0.0))
    add_bone("Shin_R", (0.12, 0.0, 0.44), (0.12, 0.0, 0.04), b_leg_r, align_z=(0.0, 1.0, 0.0))

    bpy.ops.object.mode_set(mode="OBJECT")

    # Pelvis + Pirate Waist Sash + Gold Buckle
    pelvis_m = _build_loft_part(
        "PPelvisMesh",
        [(0.76, 0.0, 0.0, 0.18, 0.115, 10, 1.0), (0.92, 0.0, 0.0, 0.175, 0.112, 10, 1.0)],
        pants_mat,
    )
    _attach_to_bone(pelvis_m, arm, "Pelvis")
    sash_m = _build_loft_part(
        "PSashBelt",
        [(0.86, 0.0, 0.004, 0.188, 0.124, 10, 1.0), (0.95, 0.0, 0.004, 0.188, 0.124, 10, 1.0)],
        sash_mat,
    )
    _attach_to_bone(sash_m, arm, "Pelvis")
    buckle = _add_box_part("PBeltBuckle", (0.0, 0.128, 0.905), (0.072, 0.025, 0.072), gold_mat, bevel=0.005)
    _attach_to_bone(buckle, arm, "Pelvis")

    # Torso Shirt + Open Pirate Vest Panels
    torso_m = _build_loft_part(
        "PTorsoShirt",
        [
            (0.92, 0.0, 0.0, 0.168, 0.108, 10, 1.0),
            (1.16, 0.0, 0.006, 0.212, 0.132, 10, 0.96),
            (1.36, 0.0, 0.004, 0.228, 0.135, 10, 0.95),
            (1.42, 0.0, 0.0, 0.092, 0.084, 10, 1.0),
        ],
        shirt_mat,
    )
    _attach_to_bone(torso_m, arm, "Torso")
    for side in (-1, 1):
        vest = _add_box_part(
            f"PirateVest_{side}",
            (side * 0.125, 0.015, 1.15),
            (0.145, 0.245, 0.39),
            vest_mat,
            rot=(0.0, side * -0.05, 0.0),
            bevel=0.006,
        )
        _attach_to_bone(vest, arm, "Torso")
    vest_back = _add_box_part("PirateVestBack", (0.0, -0.095, 1.15), (0.34, 0.08, 0.39), vest_mat, bevel=0.006)
    _attach_to_bone(vest_back, arm, "Torso")

    # Arms + Rolled Linen Sleeves + Forearms + HandSocket_R
    for side_label, side in (("L", -1), ("R", 1)):
        sleeve = _build_loft_part(
            f"PSleeve_{side_label}",
            [(1.08, side * 0.27, 0.0, 0.072, 0.072, 8, 1.0), (1.34, side * 0.23, 0.0, 0.078, 0.078, 8, 1.0)],
            shirt_mat,
        )
        _attach_to_bone(sleeve, arm, f"Arm_{side_label}")
        forearm = _build_loft_part(
            f"PForearm_{side_label}",
            [(0.84, side * 0.32, 0.024, 0.048, 0.048, 8, 1.0), (1.09, side * 0.275, 0.0, 0.060, 0.060, 8, 1.0)],
            skin_mat,
        )
        _attach_to_bone(forearm, arm, f"Forearm_{side_label}")
        hand = _add_box_part(f"PHand_{side_label}", (side * 0.328, 0.032, 0.80), (0.054, 0.078, 0.092), skin_mat, bevel=0.008)
        _attach_to_bone(hand, arm, f"Forearm_{side_label}")

    hand_socket_r = bpy.data.objects.new("HandSocket_R", None)
    bpy.context.scene.collection.objects.link(hand_socket_r)
    hand_socket_r.location = (0.324, 0.042, 0.808)
    hand_socket_r.rotation_euler = (-math.pi / 2, 0.0, 0.0)
    _attach_to_bone(hand_socket_r, arm, "Forearm_R")

    # Trousers + Folded Cuff Pirate Boots
    for side_label, side in (("L", -1), ("R", 1)):
        thigh = _build_loft_part(
            f"PThigh_{side_label}",
            [(0.44, side * 0.114, 0.0, 0.082, 0.086, 8, 1.0), (0.84, side * 0.105, 0.0, 0.092, 0.096, 8, 1.0)],
            pants_mat,
        )
        _attach_to_bone(thigh, arm, f"Leg_{side_label}")
        shin = _build_loft_part(
            f"PShin_{side_label}",
            [(0.12, side * 0.118, 0.0, 0.072, 0.076, 8, 1.0), (0.44, side * 0.114, 0.0, 0.084, 0.088, 8, 1.0)],
            boot_mat,
        )
        _attach_to_bone(shin, arm, f"Shin_{side_label}")
        boot_cuff = _build_loft_part(
            f"PBootCuff_{side_label}",
            [(0.40, side * 0.114, 0.0, 0.092, 0.096, 8, 1.0), (0.47, side * 0.114, 0.0, 0.098, 0.102, 8, 1.0)],
            boot_mat,
        )
        _attach_to_bone(boot_cuff, arm, f"Shin_{side_label}")
        foot = _add_box_part(f"PFoot_{side_label}", (side * 0.118, 0.045, 0.07), (0.12, 0.23, 0.14), boot_mat, bevel=0.012)
        _attach_to_bone(foot, arm, f"Shin_{side_label}")

    # Head, Stern Beard, Eyes, Faction Bandana + Removable Captain Hat
    head_m = _build_loft_part(
        "PHeadMesh",
        [
            (1.40, 0.0, 0.01, 0.088, 0.096, 10, 1.0),
            (1.52, 0.0, 0.01, 0.128, 0.136, 10, 0.94),
            (1.66, 0.0, 0.0, 0.122, 0.130, 10, 0.98),
            (1.74, 0.0, 0.0, 0.086, 0.092, 10, 1.0),
        ],
        skin_mat,
    )
    _attach_to_bone(head_m, arm, "Head")
    beard = _add_box_part("PBeard", (0.0, 0.085, 1.445), (0.145, 0.105, 0.115), beard_mat, bevel=0.012)
    _attach_to_bone(beard, arm, "Head")
    for side in (-1, 1):
        eye = _add_box_part(f"PEye_{side}", (side * 0.048, 0.128, 1.565), (0.028, 0.020, 0.028), eye_mat)
        _attach_to_bone(eye, arm, "Head")

    bandana = _build_loft_part(
        "PirateBandana",
        [
            (1.61, 0.0, 0.0, 0.136, 0.142, 10, 1.0),
            (1.72, 0.0, -0.01, 0.122, 0.132, 10, 1.0),
            (1.77, 0.0, -0.02, 0.074, 0.086, 10, 1.0),
        ],
        vest_mat,
    )
    _attach_to_bone(bandana, arm, "Head")
    knot = _add_box_part("PirateBandanaTail", (-0.05, -0.145, 1.63), (0.07, 0.12, 0.05), vest_mat, rot=(-0.45, 0.25, 0.2))
    _attach_to_bone(knot, arm, "Head")

    # Captain Tricorne Hat (visible only on Captain role via Three.js)
    hat_brim = _build_loft_part(
        "CaptainHatBrim",
        [(1.68, 0.0, 0.01, 0.23, 0.21, 6, 0.8), (1.75, 0.0, 0.01, 0.25, 0.23, 6, 0.8)],
        hat_mat,
    )
    _attach_to_bone(hat_brim, arm, "Head")
    hat_crown = _build_loft_part(
        "CaptainHatCrown",
        [(1.74, 0.0, 0.0, 0.14, 0.14, 8, 1.0), (1.90, 0.0, 0.0, 0.11, 0.11, 8, 1.0)],
        hat_mat,
    )
    _attach_to_bone(hat_crown, arm, "Head")
    hat_trim = _add_box_part("CaptainHatEmblem", (0.0, 0.215, 1.75), (0.09, 0.025, 0.09), gold_mat)
    _attach_to_bone(hat_trim, arm, "Head")

    # Animations matching Pirate/Zombie expectations
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    arm.animation_data_create()

    _author_action(arm, "Idle", [
        (1, {"Torso": {"rot": (-0.04, 0.0, 0.03)}, "Arm_R": {"rot": (0.35, 0.0, -0.10)}, "Forearm_R": {"rot": (0.55, 0.0, 0.0)}}),
        (24, {"Torso": {"rot": (-0.08, 0.0, -0.03)}, "Arm_R": {"rot": (0.45, 0.0, -0.14)}, "Forearm_R": {"rot": (0.65, 0.0, 0.0)}}),
        (48, {"Torso": {"rot": (-0.04, 0.0, 0.03)}, "Arm_R": {"rot": (0.35, 0.0, -0.10)}, "Forearm_R": {"rot": (0.55, 0.0, 0.0)}}),
    ])

    _author_action(arm, "Walk", [
        (1, {"Pelvis": {"loc": (0.0, -0.02, 0.0)}, "Torso": {"rot": (-0.12, 0.0, 0.08)}, "Leg_L": {"rot": (0.56, 0.0, 0.0)}, "Shin_L": {"rot": (-0.18, 0.0, 0.0)}, "Leg_R": {"rot": (-0.52, 0.0, 0.0)}, "Shin_R": {"rot": (-0.36, 0.0, 0.0)}, "Arm_L": {"rot": (-0.42, 0.0, 0.12)}, "Arm_R": {"rot": (0.72, 0.0, -0.14)}, "Forearm_R": {"rot": (0.62, 0.0, 0.0)}}),
        (13, {"Pelvis": {"loc": (0.0, 0.04, 0.0)}, "Torso": {"rot": (-0.14, 0.0, -0.08)}, "Leg_L": {"rot": (-0.52, 0.0, 0.0)}, "Shin_L": {"rot": (-0.36, 0.0, 0.0)}, "Leg_R": {"rot": (0.56, 0.0, 0.0)}, "Shin_R": {"rot": (-0.18, 0.0, 0.0)}, "Arm_L": {"rot": (0.48, 0.0, 0.12)}, "Arm_R": {"rot": (0.38, 0.0, -0.14)}, "Forearm_R": {"rot": (0.78, 0.0, 0.0)}}),
        (25, {"Pelvis": {"loc": (0.0, -0.02, 0.0)}, "Torso": {"rot": (-0.12, 0.0, 0.08)}, "Leg_L": {"rot": (0.56, 0.0, 0.0)}, "Shin_L": {"rot": (-0.18, 0.0, 0.0)}, "Leg_R": {"rot": (-0.52, 0.0, 0.0)}, "Shin_R": {"rot": (-0.36, 0.0, 0.0)}, "Arm_L": {"rot": (-0.42, 0.0, 0.12)}, "Arm_R": {"rot": (0.72, 0.0, -0.14)}, "Forearm_R": {"rot": (0.62, 0.0, 0.0)}}),
    ])

    _author_action(arm, "Attack", [
        (1, {"Torso": {"rot": (0.14, 0.0, -0.22)}, "Arm_R": {"rot": (2.15, 0.0, -0.15)}, "Forearm_R": {"rot": (0.35, 0.0, 0.0)}}),
        (7, {"Torso": {"rot": (-0.34, 0.0, 0.28)}, "Arm_R": {"rot": (0.45, 0.0, 0.25)}, "Forearm_R": {"rot": (0.25, 0.0, 0.0)}}),
        (14, {"Torso": {"rot": (-0.08, 0.0, 0.0)}, "Arm_R": {"rot": (0.72, 0.0, -0.10)}, "Forearm_R": {"rot": (0.65, 0.0, 0.0)}}),
    ])

    _author_action(arm, "Celebrate", [
        (1, {"Arm_L": {"rot": (2.3, 0.0, 0.2)}, "Arm_R": {"rot": (2.4, 0.0, -0.2)}}),
        (10, {"Pelvis": {"loc": (0.0, 0.14, 0.0)}, "Arm_L": {"rot": (2.5, 0.0, 0.3)}, "Arm_R": {"rot": (2.6, 0.0, -0.3)}}),
        (20, {"Pelvis": {"loc": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (2.3, 0.0, 0.2)}, "Arm_R": {"rot": (2.4, 0.0, -0.2)}}),
    ])

    _author_action(arm, "Death", [
        (1, {"Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}}),
        (10, {"Pelvis": {"loc": (0.0, -0.24, -0.22), "rot": (0.80, 0.0, 0.10)}, "Arm_L": {"rot": (0.3, 0.0, 0.5)}, "Arm_R": {"rot": (0.3, 0.0, -0.5)}}),
        (20, {"Pelvis": {"loc": (0.0, -0.58, -0.45), "rot": (1.52, 0.0, 0.14)}, "Arm_L": {"rot": (-0.2, 0.0, 0.65)}, "Arm_R": {"rot": (-0.2, 0.0, -0.65)}}),
    ])

    _author_action(arm, "Swim", [
        (1, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
        }),
        (7, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.42, 0.0, 0.55)},
            "Forearm_L": {"rot": (0.85, 0.0, 0.0)},
            "Arm_R": {"rot": (0.65, 0.0, -0.45)},
            "Forearm_R": {"rot": (0.65, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.28, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.38, 0.0, 0.0)},
            "Leg_R": {"rot": (0.16, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.22, 0.0, 0.0)},
        }),
        (13, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, -0.12, 0.0)},
            "Torso": {"rot": (-0.16, 0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (-0.75, 0.0, 0.35)},
            "Forearm_L": {"rot": (0.55, 0.0, 0.0)},
            "Arm_R": {"rot": (1.85, 0.0, -0.24)},
            "Forearm_R": {"rot": (0.28, 0.0, 0.0)},
            "Leg_L": {"rot": (-0.34, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.42, 0.0, 0.0)},
            "Leg_R": {"rot": (0.18, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.28, 0.0, 0.0)},
        }),
        (19, {
            "Pelvis": {"loc": (0.0, -0.04, 0.0), "rot": (-1.16, 0.0, 0.0)},
            "Torso": {"rot": (-0.18, 0.0, 0.0)},
            "Head": {"rot": (0.90, 0.0, 0.0)},
            "Arm_L": {"rot": (0.65, 0.0, 0.45)},
            "Forearm_L": {"rot": (0.65, 0.0, 0.0)},
            "Arm_R": {"rot": (0.42, 0.0, -0.55)},
            "Forearm_R": {"rot": (0.85, 0.0, 0.0)},
            "Leg_L": {"rot": (0.16, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.22, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.28, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.38, 0.0, 0.0)},
        }),
        (25, {
            "Pelvis": {"loc": (0.0, -0.06, 0.0), "rot": (-1.12, 0.12, 0.0)},
            "Torso": {"rot": (-0.16, -0.18, 0.0)},
            "Head": {"rot": (0.88, 0.0, 0.0)},
            "Arm_L": {"rot": (1.85, 0.0, 0.24)},
            "Forearm_L": {"rot": (0.28, 0.0, 0.0)},
            "Arm_R": {"rot": (-0.75, 0.0, -0.35)},
            "Forearm_R": {"rot": (0.55, 0.0, 0.0)},
            "Leg_L": {"rot": (0.18, 0.0, 0.04)},
            "Shin_L": {"rot": (-0.28, 0.0, 0.0)},
            "Leg_R": {"rot": (-0.34, 0.0, -0.04)},
            "Shin_R": {"rot": (-0.42, 0.0, 0.0)},
        }),
    ])

    _reset_pose(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    export_asset("pirate")


def build_wooden_dock():
    """Coastal timber pier dock extending over water (+Y) with pilings, crates, barrels & fire braziers."""
    clear_scene()
    root = create_collection_root("WoodenDockRoot")

    wood_plank = make_material("DockPlank", srgb_color(0.58, 0.39, 0.21), roughness=0.82)
    wood_post = make_material("DockPostDark", srgb_color(0.36, 0.22, 0.12), roughness=0.86)
    crate_mat = make_material("DockCrate", srgb_color(0.70, 0.48, 0.24), roughness=0.78)
    iron_mat = make_material("DockIron", srgb_color(0.24, 0.26, 0.30), roughness=0.45, metallic=0.82)
    fire_mat = make_material(
        "DockFireGlow",
        srgb_color(1.0, 0.62, 0.10),
        roughness=0.2,
        emission=srgb_color(1.0, 0.45, 0.04),
        emission_strength=3.6,
    )

    # Underwater support pilings & crossbeams (deck height sits safely at z=+0.55 above ocean)
    for py in (-4.2, -1.4, 1.4, 4.2):
        for px in (-1.45, 1.45):
            post_h = 2.6 if py in (-4.2, 4.2) else 2.2
            post = _build_loft_part(
                f"DockPost_{px:.1f}_{py:.1f}",
                [(-1.85, px, py, 0.17, 0.17, 8, None), (post_h - 1.0, px, py, 0.15, 0.15, 8, None)],
                wood_post,
            )
            parent_to(post, root)
        cross = _add_box_part(f"DockBeam_{py:.1f}", (0.0, py, 0.42), (3.25, 0.24, 0.22), wood_post)
        parent_to(cross, root)

    # Side stringers & individual weathered deck planks
    for px in (-1.15, 0.0, 1.15):
        strg = _add_box_part(f"DockStringer_{px:.1f}", (px, 0.0, 0.48), (0.20, 9.6, 0.16), wood_post)
        parent_to(strg, root)
    for i in range(18):
        py = -4.6 + i * 0.54
        plank = _add_box_part(f"DockPlank_{i}", (0.0, py, 0.60), (3.35, 0.46, 0.10), wood_plank)
        parent_to(plank, root)

    # Shore approach ramp step + end T-head apron
    ramp = _add_box_part("DockShoreRamp", (0.0, -5.25, 0.36), (3.15, 1.45, 0.14), wood_plank, rot=(-0.22, 0.0, 0.0))
    parent_to(ramp, root)

    # Cargo crates, barrel & glowing iron fire braziers (from reference screenshot!)
    c1 = _add_box_part("DockCrateA", (-1.05, 1.2, 0.96), (0.72, 0.72, 0.62), crate_mat)
    parent_to(c1, root)
    c2 = _add_box_part("DockCrateB", (-0.98, 2.05, 0.92), (0.64, 0.64, 0.54), crate_mat, rot=(0.0, 0.0, 0.25))
    parent_to(c2, root)
    barrel = _build_loft_part(
        "DockBarrel",
        [(0.66, -1.12, 2.75, 0.24, 0.24, 8, None), (1.02, -1.12, 2.75, 0.29, 0.29, 8, None), (1.36, -1.12, 2.75, 0.24, 0.24, 8, None)],
        wood_post,
    )
    parent_to(barrel, root)

    flame_core_mat = make_material(
        "DockFireCore",
        srgb_color(1.0, 0.92, 0.45),
        roughness=0.15,
        emission=srgb_color(1.0, 0.85, 0.25),
        emission_strength=4.6,
    )
    flame_tip_mat = make_material(
        "DockFireTip",
        srgb_color(1.0, 0.36, 0.05),
        roughness=0.22,
        emission=srgb_color(1.0, 0.30, 0.04),
        emission_strength=3.2,
    )

    for side in (-1, 1):
        bx = side * 1.45
        by = 4.2
        bowl = _build_loft_part(
            f"DockBrazierBowl_{side}",
            [(1.52, bx, by, 0.20, 0.20, 8, None), (1.76, bx, by, 0.36, 0.36, 8, None)],
            iron_mat,
        )
        parent_to(bowl, root)
        core = _add_icosphere_part(
            f"DockBrazierCore_{side}",
            (0.0, 0.0, 0.0),
            (0.16, 0.16, 0.22),
            flame_core_mat,
            subdivisions=1,
            jitter=0.06,
            seed=2 + side,
        )
        parent_to(core, root)
        flame = _add_icosphere_part(
            f"DockBrazierFlame_{side}",
            (0.0, 0.0, 0.0),
            (0.24, 0.24, 0.42),
            fire_mat,
            subdivisions=1,
            jitter=0.12,
            seed=5 + side,
        )
        parent_to(flame, root)
        tip = _add_icosphere_part(
            f"DockBrazierFlameTip_{side}",
            (0.0, 0.0, 0.0),
            (0.12, 0.12, 0.28),
            flame_tip_mat,
            subdivisions=1,
            jitter=0.14,
            seed=9 + side,
        )
        parent_to(tip, root)

        # Author smooth GLTF NLA flicker loop with geometry centered at (0,0,0) and location at bowl top
        for part_obj, base_z, base_sx, base_sz, phase in (
            (core, 1.86, 1.0, 1.0, 1 if side < 0 else 5),
            (flame, 2.02, 1.0, 1.0, 0 if side < 0 else 4),
            (tip, 2.30, 1.0, 1.0, 2 if side < 0 else 6),
        ):
            part_obj.location = (bx, by, base_z)
            part_obj.animation_data_create()
            act = bpy.data.actions.new(name=f"{part_obj.name}_Flicker")
            part_obj.animation_data.action = act
            frames = [
                (1, base_z, base_sx, base_sz),
                (7 + (phase % 3), base_z + 0.04, 0.92, 1.16),
                (13, base_z - 0.015, 1.06, 0.92),
                (19 + (phase % 2), base_z + 0.05, 0.95, 1.22),
                (25, base_z, base_sx, base_sz),
            ]
            for fr, lz, sx, sz in frames:
                part_obj.location = (bx, by, lz)
                part_obj.scale = (sx, sx, sz)
                part_obj.keyframe_insert(data_path="location", frame=fr)
                part_obj.keyframe_insert(data_path="scale", frame=fr)
            part_obj.location = (bx, by, base_z)
            part_obj.scale = (base_sx, base_sx, base_sz)
            part_obj.animation_data.action = None
            tr = part_obj.animation_data.nla_tracks.new()
            tr.name = "TorchFlicker"
            strip = tr.strips.new(tr.name, 1, act)
            if hasattr(strip, "action_slot") and len(act.slots) > 0:
                strip.action_slot = act.slots[0]

    export_asset("wooden_dock")


def build_watchtower():
    """Elevated walkable 3.2m wooden defense watchtower with sloped ramp stairs & parapet deck."""
    clear_scene()
    root = create_collection_root("WatchtowerRoot")

    beam_mat = make_material("TowerWoodDark", srgb_color(0.42, 0.26, 0.13), roughness=0.84)
    plank_mat = make_material("TowerPlankLight", srgb_color(0.64, 0.43, 0.22), roughness=0.78)
    crate_mat = make_material("TowerCrate", srgb_color(0.72, 0.50, 0.26), roughness=0.76)

    # 4 corner timber legs descending cleanly into terrain (-0.4..4.35)
    for sx in (-1.38, 1.38):
        for sy in (-1.38, 1.38):
            leg = _add_box_part(f"TowerLeg_{sx:.1f}_{sy:.1f}", (sx, sy, 1.95), (0.24, 0.24, 4.75), beam_mat)
            parent_to(leg, root)

    # X-brace timber struts on 3 sides (leave +Y front clear for ladder/ramp)
    for brace_pos, rot_z in [
        ((0.0, -1.38, 1.55), (0.0, 0.72, 0.0)),
        ((0.0, -1.38, 1.55), (0.0, -0.72, 0.0)),
        ((-1.38, 0.0, 1.55), (0.72, 0.0, 0.0)),
        ((-1.38, 0.0, 1.55), (-0.72, 0.0, 0.0)),
        ((1.38, 0.0, 1.55), (0.72, 0.0, 0.0)),
        ((1.38, 0.0, 1.55), (-0.72, 0.0, 0.0)),
    ]:
        st = _add_box_part("TowerBrace", brace_pos, (0.14, 0.14, 3.65), beam_mat, rot=rot_z)
        parent_to(st, root)

    # Walkable Elevated Platform at z=3.15m (size 3.3m x 3.3m)
    deck = _add_box_part("TowerDeck", (0.0, 0.0, 3.12), (3.30, 3.30, 0.20), plank_mat)
    parent_to(deck, root)

    # Chest-high timber parapet railings (opening centered on +Y for stairs/ladder entry!)
    _add_box_part("TowerRailBack", (0.0, -1.48, 4.02), (3.10, 0.16, 0.18), beam_mat).parent = root
    _add_box_part("TowerRailLeft", (-1.48, 0.0, 4.02), (0.16, 3.10, 0.18), beam_mat).parent = root
    _add_box_part("TowerRailRight", (1.48, 0.0, 4.02), (0.16, 3.10, 0.18), beam_mat).parent = root
    _add_box_part("TowerRailMidBack", (0.0, -1.48, 3.58), (3.00, 0.12, 0.14), plank_mat).parent = root
    _add_box_part("TowerRailMidLeft", (-1.48, 0.0, 3.58), (0.12, 3.00, 0.14), plank_mat).parent = root
    _add_box_part("TowerRailMidRight", (1.48, 0.0, 3.58), (0.12, 3.00, 0.14), plank_mat).parent = root

    # Walkable sloped access ramp/stairs along +Y face from ground (y=4.8, z=0) up to deck (y=1.6, z=3.15)
    for side in (-0.52, 0.52):
        stringer = _add_box_part(f"TowerStairRail_{side:.1f}", (side, 3.15, 1.56), (0.14, 4.50, 0.22), beam_mat, rot=(-0.78, 0.0, 0.0))
        parent_to(stringer, root)
    for step in range(9):
        u = step / 8.0
        sy = 4.65 * (1.0 - u) + 1.65 * u
        sz = 0.22 + u * 2.90
        tread = _add_box_part(f"TowerStep_{step}", (0.0, sy, sz), (1.02, 0.42, 0.12), plank_mat)
        parent_to(tread, root)

    # Supply crate & barrel on deck (matching bottom-left of reference image!)
    _add_box_part("TowerCrate", (0.88, -0.82, 3.50), (0.58, 0.58, 0.56), crate_mat).parent = root
    _build_loft_part(
        "TowerBarrel",
        [(3.22, 0.92, -0.15, 0.22, 0.22, 8, None), (3.54, 0.92, -0.15, 0.26, 0.26, 8, None), (3.86, 0.92, -0.15, 0.22, 0.22, 8, None)],
        beam_mat,
    ).parent = root

    export_asset("watchtower")


def build_treasure_chest():
    """Pirate loot / reward chest bursting with gold coins."""
    clear_scene()
    root = create_collection_root("TreasureChestRoot")

    wood_mat = make_material("ChestWood", srgb_color(0.46, 0.26, 0.12), roughness=0.76)
    gold_mat = make_material("ChestGold", srgb_color(0.96, 0.78, 0.18), roughness=0.22, metallic=0.88)
    gem_mat = make_material("ChestGem", srgb_color(0.86, 0.18, 0.92), roughness=0.18, emission=srgb_color(0.65, 0.12, 0.80), emission_strength=0.6)

    _add_box_part("ChestBase", (0.0, 0.0, 0.22), (0.86, 0.56, 0.44), wood_mat, bevel=0.012).parent = root
    _add_box_part("ChestTrimBase", (0.0, 0.0, 0.43), (0.90, 0.60, 0.06), gold_mat).parent = root
    for sx in (-0.34, 0.34):
        _add_box_part(f"ChestStrap_{sx:.1f}", (sx, 0.0, 0.22), (0.08, 0.59, 0.46), gold_mat).parent = root
    _add_box_part("ChestLock", (0.0, 0.29, 0.40), (0.14, 0.05, 0.16), gold_mat).parent = root

    # Open tilted lid + golden coin mound inside
    _add_box_part("ChestLid", (0.0, -0.22, 0.58), (0.88, 0.54, 0.24), wood_mat, rot=(-0.62, 0.0, 0.0), bevel=0.015).parent = root
    coins = _add_icosphere_part("ChestGoldHoard", (0.0, 0.0, 0.42), (0.34, 0.20, 0.14), gold_mat, subdivisions=1, jitter=0.10, seed=9)
    parent_to(coins, root)
    gem = _add_icosphere_part("ChestRuby", (0.12, 0.06, 0.52), (0.08, 0.08, 0.08), gem_mat, subdivisions=1)
    parent_to(gem, root)

    export_asset("treasure_chest")


def build_alarm_bell():
    """Island village alarm bell post for sounding incoming pirate warnings."""
    clear_scene()
    root = create_collection_root("AlarmBellRoot")

    wood_mat = make_material("BellPostWood", srgb_color(0.45, 0.28, 0.14), roughness=0.82)
    brass_mat = make_material("BellBrass", srgb_color(0.92, 0.72, 0.20), roughness=0.26, metallic=0.88)
    iron_mat = make_material("BellIron", srgb_color(0.24, 0.25, 0.28), roughness=0.45, metallic=0.82)

    _add_box_part("BellPost", (0.0, 0.0, 1.35), (0.22, 0.22, 2.75), wood_mat).parent = root
    _add_box_part("BellArm", (0.28, 0.0, 2.55), (0.85, 0.18, 0.18), wood_mat).parent = root
    _add_box_part("BellBrace", (0.18, 0.0, 2.25), (0.55, 0.12, 0.12), wood_mat, rot=(0.0, 0.78, 0.0)).parent = root
    _add_box_part("BellChain", (0.54, 0.0, 2.38), (0.06, 0.06, 0.24), iron_mat).parent = root

    bell = _build_loft_part(
        "AlarmBellBody",
        [
            (1.92, 0.54, 0.0, 0.24, 0.24, 10, None),
            (2.04, 0.54, 0.0, 0.18, 0.18, 10, None),
            (2.26, 0.54, 0.0, 0.14, 0.14, 10, None),
            (2.32, 0.54, 0.0, 0.06, 0.06, 10, None),
        ],
        brass_mat,
        cap_bottom=False,
    )
    parent_to(bell, root)

    export_asset("alarm_bell")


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
        "hoe": build_hoe,
        "watering_can": build_watering_can,
        "sickle": build_sickle,
        "hammer": build_hammer,
        "gold_rock": build_gold_rock,
        "tractor": build_tractor,
        "tractor_pro": build_tractor_pro,
        "tractor_turbo": build_tractor_turbo,
        "harvester_compact": build_harvester_compact,
        "harvester_mega": build_harvester_mega,
        "tractor_plow": build_tractor_plow,
        "tractor_seeder": build_tractor_seeder,
        "tractor_pump": build_tractor_pump,
        "sand_collector": build_sand_collector,
        "wooden_fence": build_wooden_fence,
        "tractor_trailer": build_tractor_trailer,
        "tractor_plow_medium": build_tractor_plow_medium,
        "tractor_seeder_medium": build_tractor_seeder_medium,
        "tractor_pump_medium": build_tractor_pump_medium,
        "tractor_trailer_medium": build_tractor_trailer_medium,
        "tractor_plow_high": build_tractor_plow_high,
        "tractor_seeder_high": build_tractor_seeder_high,
        "tractor_pump_high": build_tractor_pump_high,
        "tractor_trailer_high": build_tractor_trailer_high,
        "storage_silo": build_storage_silo,
        "volcano_island": build_volcano_island,
        "pirate_boat_small": build_pirate_boat_small,
        "pirate_ship_medium": build_pirate_ship_medium,
        "pirate_warship_large": build_pirate_warship_large,
        "cutlass": build_cutlass,
        "pirate": build_pirate,
        "wooden_dock": build_wooden_dock,
        "watchtower": build_watchtower,
        "treasure_chest": build_treasure_chest,
        "alarm_bell": build_alarm_bell,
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
