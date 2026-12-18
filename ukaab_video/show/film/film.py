"""
THE HOLLOW HOUSE — Blender film pipeline (3D scene render)
=========================================================
Renders the Episode-01 story as a real 3D film:

  - moody dark teal/amber world, moon + warm fill + porch lamp
  - the Hollow House looming in fog, curtained door slit
  - Eira the cartographer walks toward the door, lantern swinging
  - Bram the Keeper looms in the doorway
  - slow push-in camera with title/end cards baked in post

Usage:
    .venv/bin/python ukaab_video/show/film/film.py \
        --frames-dir ukaab_video/show/film/_frames --start 1 --end 288 \
        --width 640 --height 360 --samples 4 --fps 16

The full render is long (~5-9 s/frame on CPU). Run it in the background
with start_process and check _frames/ progress.
"""
import math
import sys
import time
import argparse
from pathlib import Path

import bpy
import mathutils

REPO = Path(__file__).resolve().parents[3]


def look_at(cam, target_vec):
    direction = (target_vec - cam.location).normalized()
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def mat_p(name, color, rough=0.85, metal=0.0, emission=None, strength=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    out = nodes.get("Material Output")
    if emission is not None:
        emit = nodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = (*emission, 1.0)
        emit.inputs["Strength"].default_value = strength
        mat.node_tree.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    else:
        mat.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def point_light(name, loc, color=(1.0, 0.68, 0.30), energy=200.0):
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, "POINT"))
    bpy.data.collections["Collection"].objects.link(light)
    light.location = loc
    light.data.energy = energy
    light.data.color = color
    light.data.shadow_soft_size = 0.8
    return light


def make_cube(name, loc, scale, mat):
    bpy.ops.mesh.primitive_cube_add(location=loc, size=1)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def make_cone(name, loc, radius, depth, mat, radius2=None, vertices=24):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius,
                                    radius2=radius2 if radius2 is not None else radius,
                                    depth=depth, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


def make_sphere(name, loc, radius, mat, segments=20):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=loc, segments=segments)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


def clear_scene():
    for o in list(bpy.data.objects):
        try:
            bpy.data.objects.remove(o)
        except Exception:
            pass


def build_house():
    house_mat = mat_p("house_stone", (0.05, 0.06, 0.09), 0.93)
    house = make_cube("house", (0, 3.35, 1.65), (3.6, 1.5, 3.3), house_mat)

    roof_mat = mat_p("roof_mat", (0.035, 0.04, 0.06), 0.95)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=2.45, radius2=0.25,
                                    depth=1.75, location=(0, 3.35, 4.25))
    roof = bpy.context.active_object
    roof.name = "roof"
    roof.rotation_euler = (0, 0, math.radians(45))
    roof.data.materials.append(roof_mat)

    door_glow = mat_p("door_slit", (1.0, 0.66, 0.24), 0.4, 0.0,
                       emission=(1.0, 0.66, 0.24), strength=9.0)
    slit = make_cube("door_slit", (0, 2.555, 1.35), (0.10, 0.10, 2.1), door_glow)

    door_mat = mat_p("door_mat", (0.014, 0.013, 0.018), 0.85)
    door = make_cube("door", (0, 2.62, 1.05), (1.15, 0.12, 2.1), door_mat)

    win_mat = mat_p("win_left_mat", (1.0, 0.62, 0.20), 0.35, 0.0,
                    emission=(1.0, 0.56, 0.18), strength=2.8)
    win = make_cube("window_left", (-0.95, 2.59, 2.35), (0.62, 0.08, 0.92), win_mat)
    # dark mullions cross over the window
    mull_mat = mat_p("win_mull", (0.02, 0.018, 0.02), 0.9)
    make_cube("win_mull_v", (-0.95, 2.585, 2.35), (0.045, 0.10, 0.92), mull_mat)
    make_cube("win_mull_h", (-0.95, 2.585, 2.35), (0.62, 0.10, 0.045), mull_mat)

    win2_mat = mat_p("win_right_mat", (0.02, 0.025, 0.035), 0.85)
    win2 = make_cube("window_right", (0.95, 2.59, 2.35), (0.62, 0.08, 0.92), win2_mat)

    bulb = make_sphere("porch_bulb", (0, 2.44, 2.78), 0.085,
                        mat_p("bulb_mat", (1.0, 0.83, 0.55), 0.3, 0.0,
                              emission=(1.0, 0.72, 0.36), strength=13.0))
    porch = point_light("porch_light", (0, 2.30, 2.70), (1.0, 0.68, 0.30), 240.0)

    tree_mat = mat_p("tree_mat", (0.02, 0.022, 0.030), 1.0)
    trunk = make_cone("tree_trunk", (-6.2, 0.5, 2.6), 0.34, 5.2, tree_mat,
                       radius2=0.12, vertices=10)
    for i, (ang, z, r) in enumerate([(0.30, 4.6, 1.15), (1.25, 4.0, 0.95), (-0.55, 4.9, 1.0)]):
        branch = make_cone(f"tree_branch_{i}", (-6.2, 0.5, z), 0.13, r * 1.9, tree_mat,
                           radius2=0.02, vertices=8)
        branch.rotation_euler = (math.radians(55), math.radians(ang * 90), 0)
    bush_mat = mat_p("bush_mat", (0.025, 0.035, 0.030), 1.0)
    make_sphere("bush_l1", (-4.6, 2.2, 0.42), 1.05, bush_mat, 10)
    make_sphere("bush_r1", (5.3, 0.8, 0.50), 1.30, bush_mat, 10)
    make_sphere("bush_r2", (7.2, 2.9, 0.55), 0.80, bush_mat, 10)

    return {"house": house, "roof": roof, "slit": slit, "door": door,
            "win_left": win, "win_right": win2, "bulb": bulb, "porch": porch}


def build_eira():
    cloak_mat = mat_p("eira_cloak", (0.085, 0.085, 0.125), 0.88)
    grp = bpy.data.objects.new("eira_group", None)
    bpy.data.collections["Collection"].objects.link(grp)

    body = make_cone("eira_body", (0, 0, 1.10), 0.62, 2.2, cloak_mat, radius2=0.16)
    head = make_sphere("eira_head", (0, 0, 2.38), 0.26,
                        mat_p("eira_face", (0.90, 0.72, 0.55), 0.55), 20)
    brim = make_cone("eira_brim", (0, 0, 2.55), 0.55, 0.05, cloak_mat, radius2=0.55)
    crown = make_cone("eira_crown", (0, 0, 2.72), 0.27, 0.34, cloak_mat, radius2=0.22)

    lantern = make_sphere("eira_lantern", (0.10, 0.62, 1.10), 0.085,
                          mat_p("eira_lantern_mat", (1.0, 0.83, 0.55), 0.3, 0.0,
                                emission=(1.0, 0.72, 0.36), strength=5.5))
    wand = make_cone("eira_wand", (0.10, 0.42, 1.42), 0.035, 0.82, cloak_mat,
                     radius2=0.012, vertices=8)
    wand.rotation_euler = (math.radians(-32), 0, 0)

    for obj in [body, head, brim, crown, lantern, wand]:
        obj.parent = grp

    light = point_light("eira_light", (0.10, 0.62, 1.12), (1.0, 0.70, 0.35), 120.0)
    light.parent = grp
    return grp, light


def build_bram():
    cloak_mat = mat_p("bram_cloak", (0.043, 0.039, 0.058), 0.95)
    grp = bpy.data.objects.new("bram_group", None)
    bpy.data.collections["Collection"].objects.link(grp)

    body = make_cone("bram_body", (0, 0, 1.35), 0.72, 2.7, cloak_mat, radius2=0.24)
    brim = make_cone("bram_brim", (0, 0, 2.44), 0.58, 0.06, cloak_mat, radius2=0.58)
    crown = make_cone("bram_crown", (0, 0, 2.64), 0.32, 0.40, cloak_mat, radius2=0.26)
    for obj in [body, brim, crown]:
        obj.parent = grp
    return grp


def setup_scene():
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.render.fps = 24
    scene.render.image_settings.file_format = "PNG"

    scene.world.use_nodes = True
    nodes = scene.world.node_tree.nodes
    bg = nodes["Background"]
    bg.inputs["Strength"].default_value = 0.09
    bg.inputs["Color"].default_value = (0.075, 0.105, 0.165, 1.0)
    scatter = nodes.new("ShaderNodeVolumeScatter")
    scatter.inputs["Density"].default_value = 0.010
    scatter.inputs["Color"].default_value = (0.055, 0.085, 0.130, 1.0)
    out = nodes.get("World Output")
    scene.world.node_tree.links.new(scatter.outputs["Volume"], out.inputs["Volume"])

    moon = bpy.data.objects.new("moon_light", bpy.data.lights.new("moon_light", "SUN"))
    bpy.data.collections["Collection"].objects.link(moon)
    moon.rotation_euler = (math.radians(38), 0, math.radians(-24))
    moon.data.energy = 1.35
    moon.data.color = (0.62, 0.76, 0.95)

    fill = bpy.data.objects.new("fill_light", bpy.data.lights.new("fill_light", "POINT"))
    bpy.data.collections["Collection"].objects.link(fill)
    fill.location = (6.0, -8.0, 3.4)
    fill.data.energy = 17.0
    fill.data.color = (0.95, 0.82, 0.62)
    return scene


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames-dir", default=str(REPO / "ukaab_video" / "show" / "film" / "_frames"))
    ap.add_argument("--start", type=int, default=1)
    ap.add_argument("--end", type=int, default=480)
    ap.add_argument("--width", type=int, default=640)
    ap.add_argument("--height", type=int, default=360)
    ap.add_argument("--samples", type=int, default=4)
    ap.add_argument("--fps", type=int, default=16)
    args = ap.parse_args()

    frames_dir = Path(args.frames_dir)
    frames_dir.mkdir(parents=True, exist_ok=True)

    scene = setup_scene()
    scene.cycles.samples = args.samples
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.fps = args.fps
    scene.frame_start = args.start
    scene.frame_end = args.end

    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "ground"
    ground.data.materials.append(mat_p("ground_mat", (0.025, 0.040, 0.032), 1.0))

    house = build_house()

    eira_grp, eira_light = build_eira()
    eira_grp.location = (-0.55, -7.4, 0)
    eira_grp.rotation_euler = (0, 0, math.radians(12))

    bram_grp = build_bram()
    bram_grp.location = (0.0, 2.38, 0.0)
    bram_grp.rotation_euler = (0, 0, math.radians(180))

    stairs_grp = bpy.data.objects.new("stairs_group", None)
    bpy.data.collections["Collection"].objects.link(stairs_grp)
    for i in range(8):
        s = make_cube(f"stair_{i}", (0, -1.3 - i * 0.85, 0.32 + i * 0.42),
                      (2.7, 0.95, 0.28), mat_p("stair_mat", (0.045, 0.050, 0.070), 0.95))
        s.parent = stairs_grp
    stairs_grp.location = (4.7, -1.2, -0.15)
    stairs_grp.rotation_euler = (0, 0, math.radians(-8))

    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.data.collections["Collection"].objects.link(cam)
    cam.data.lens = 58
    scene.camera = cam

    # camera: slow drift, locked distance
    key_frames = [
        (1,    mathutils.Vector((0.55, -13.80, 3.05)), mathutils.Vector((0, 2.55, 1.95))),
        (240,  mathutils.Vector((0.35, -13.55, 2.97)), mathutils.Vector((0, 2.55, 1.95))),
        (479,  mathutils.Vector((0.10, -13.15, 2.88)), mathutils.Vector((0, 2.55, 1.95))),
    ]
    for f, pos, target in key_frames:
        if f > args.end:
            continue
        scene.frame_set(f)
        cam.location = pos
        look_at(cam, target)
        cam.keyframe_insert(data_path="location", frame=f)
        cam.keyframe_insert(data_path="rotation_euler", frame=f)

    # Eira walk: position path toward the door
    eira_path = [
        (1,   mathutils.Vector((-1.60, -3.50, 0))),
        (240, mathutils.Vector((-1.30, -5.40, 0))),
        (479, mathutils.Vector((-0.85, -6.50, 0))),
    ]
    for f, pos in eira_path:
        if f > args.end:
            continue
        scene.frame_set(f)
        eira_grp.location = pos
        eira_grp.keyframe_insert(data_path="location", frame=f)

    # walking bob + sway (light touch, keep the walk from looking robotic)
    for f in range(1, args.end + 1, 8):
        scene.frame_set(f)
        bob = 0.045 * abs(math.sin(f * 0.42))
        eira_grp.location.z = bob
        eira_grp.rotation_euler = (0, 0, math.radians(12) + 0.06 * math.sin(f * 0.33))
        eira_grp.keyframe_insert(data_path="location", frame=f)
        eira_grp.keyframe_insert(data_path="rotation_euler", frame=f)

    # — lamp flicker —
    for f in range(args.start, args.end + 1, 4):
        scene.frame_set(f)
        noise = 0.70 + 0.30 * (0.55 * math.sin(f * 0.55) + 0.45 * math.sin(f * 0.14 + 1.3))
        dip = 0.28 if (f % 101) < 3 else 1.0
        house["porch"].data.energy = 235.0 * noise * dip
        house["porch"].data.keyframe_insert(data_path="energy", frame=f)

        noise2 = 0.78 + 0.22 * math.sin(f * 0.42 + 0.8)
        eira_light.data.energy = 125.0 * noise2 * (0.45 if (f % 127) < 4 else 1.0)
        eira_light.data.keyframe_insert(data_path="energy", frame=f)

    scene.frame_set(args.start)
    scene.render.filepath = str(frames_dir / "frame_####.png")

    t0 = time.time()
    bpy.ops.render.render(animation=True)
    print(f"Rendered frames {args.start}-{args.end} in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
