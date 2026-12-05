"""
The bodies the jumpers are settled on, one a size, from Anny
(https://github.com/naver/anny: code Apache-2.0, MakeHuman assets CC0).

    pip install --index-url https://download.pytorch.org/whl/cpu torch
    pip install anny trimesh scipy
    python scripts/bodies.py [size ...]

For each size, a body whose chest is the jumper's finished chest less its
ease, standing with its arms hanging eighteen degrees out from its sides, as a
jumper is worn. The chest is measured as a tape measures it: round the torso
under the arms, the arms down and out of it (chest_of). The body is Anny's
nearest, along gender, weight and build, at a middling age, height and
muscle: her bodies span chests of about 70 to 98cm that way, the largest a
heavy man. Each is then made to measure exactly: its torso a little wider
and deeper - for the sizes beyond Anny's range, by as much as they want - up to
its shoulders, its neck as it was, and its arms moved out with its shoulders,
as they are.

Written to bodies/, in the jumper's frame and in centimetres (x the wearer's
left, y up, z out of the chest, y = 0 at the armpits):

    <size>.json      where the grid lies, the arms' axes, the neck
    <size>.mesh.bin  float32 vertices, then uint32 triangles
    <size>.sdf.bin   int16 signed distance to the skin in millimetres,
                     on the grid, x fastest; inside negative
    <size>.torso.bin the same, to the skin of the torso alone
"""

import json
import math
import os
import pathlib
import sys

import numpy as np
import torch
import trimesh
from scipy.spatial import ConvexHull, cKDTree

import anny

EASE_CM = 10
SIZES = [76, 86, 96, 106, 116, 126, 136, 146]
ARM_DOWN_DEGREES = 24  # from Anny's rest pose, 48 degrees below level, to 72: hanging, 18 degrees out from the sides
ELBOW_STRAIGHTEN_DEGREES = 45
GRID_CM = 0.8
OUT = pathlib.Path(__file__).resolve().parent.parent / "bodies"


def rotation(axis, degrees):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    x, y, z = axis
    r = np.array([
        [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
        [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
        [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
    ])
    t = np.eye(4)
    t[:3, :3] = r
    return torch.tensor(t, dtype=torch.float32)


model = anny.Anny().to(dtype=torch.float32)
bones = model.bone_labels
faces = model.faces.numpy().astype(np.uint32)


def arm_bones():
    parents = model.bone_parents.tolist() if hasattr(model.bone_parents, "tolist") else list(model.bone_parents)
    roots = {bones.index(f"upperarm01.{side}") for side in "LR"}
    arm = set()
    for b in range(len(bones)):
        a = b
        while a >= 0 and a not in roots:
            a = parents[a]
        if a >= 0:
            arm.add(b)
    return sorted(arm)


_arm_weight = (model.vertex_bone_weights * torch.isin(model.vertex_bone_indices, torch.tensor(arm_bones()))).sum(-1).numpy()
is_arm = _arm_weight > 0.5


def pose(arm_degrees):
    p = torch.eye(4)[None, None].repeat(1, model.bone_count, 1, 1).clone()
    p[0, bones.index("upperarm01.L")] = rotation((0, 1, 0), arm_degrees)
    p[0, bones.index("upperarm01.R")] = rotation((0, 1, 0), -arm_degrees)
    # Anny stands with its elbows bent and its hands forward; a sleeve wants the arm straight.
    for side in "LR":
        p[0, bones.index(f"lowerarm01.{side}")] = rotation((1, 0, 0), ELBOW_STRAIGHTEN_DEGREES)
    return p


def body(phenotype, arm_degrees):
    out = model(pose_parameters=pose(arm_degrees), phenotype_kwargs=phenotype)
    return out["vertices"][0].numpy().astype(np.float64), out["bone_poses"][0].numpy()


def to_jumper(points):
    """Anny is z up with the front at -y; the jumper is y up with the front at +z."""
    return np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1)


def armpit_of(poses):
    """The armpits' level: a little below the shoulder joints, scaled with the body. And the left shoulder joint."""
    shoulder = to_jumper(poses[bones.index("upperarm01.L")][None, :3, 3])[0]
    return shoulder[1] - 0.085 * (shoulder[0] / 0.165), shoulder


_torso_faces = faces[~is_arm[faces].any(axis=1)]


def chest_of(vertices, poses):
    """
    A tape round the chest, as a chest is measured: round the torso, with the
    arms down and out of it, under the arms - at its fullest within 10cm below
    the armpits. A tape lies across hollows, so the torso's outline is taken
    round its convex hull.
    """
    v = to_jumper(vertices)
    armpit, _ = armpit_of(poses)
    mesh = trimesh.Trimesh(v, _torso_faces, process=False)
    best = 0.0
    for y in armpit + np.arange(-0.10, 0.021, 0.01):
        section = mesh.section(plane_origin=[0, y, 0], plane_normal=[0, 1, 0])
        if section is not None:
            best = max(best, ConvexHull(np.array(section.vertices)[:, [0, 2]]).area)
    return best


_candidates = []


def phenotype_for(chest_m):
    """
    The body whose chest is nearest, from Anny's adults of middling age,
    height and muscle: along gender, weight and build. (A big chest is a
    heavier body, not a body-builder's: Anny's most muscular men have
    shoulders that stand out far beyond any jumper's yoke.) And how much wider
    its torso must be made to measure the chest exactly.
    """
    if not _candidates:
        base = {k: 0.5 for k in model.phenotype_labels}
        for gender in np.linspace(1, 0, 9):
            for weight in (0.0, 0.5, 1.0):
                for proportions in (0.5, 0.0):
                    phenotype = dict(base, gender=float(gender), weight=weight, proportions=proportions)
                    _candidates.append((phenotype, chest_of(*body(phenotype, ARM_DOWN_DEGREES))))
    phenotype, measured = min(_candidates, key=lambda c: abs(c[1] - chest_m))
    return phenotype, chest_m / measured


def main():
    OUT.mkdir(exist_ok=True)
    for size in [int(a) for a in sys.argv[1:]] or SIZES:
        chest_m = (size - EASE_CM) / 100
        phenotype, widen = phenotype_for(chest_m)
        vertices, poses = body(phenotype, ARM_DOWN_DEGREES)
        joint = lambda name: to_jumper(poses[bones.index(name)][None, :3, 3])[0]
        v = to_jumper(vertices)
        armpit_y, shoulder_l = armpit_of(poses)
        centre = np.array([0.0, armpit_y, np.mean(v[np.abs(v[:, 1] - armpit_y) < 0.05][:, 2])])
        v = v - centre
        # Made to measure: the torso wider and deeper by as much as the chest wants, the arms moved out with
        # the shoulders, as they are, and between the two as the arm's bones move a vertex.
        # The neck is left as it is: the widening goes from all of it at the shoulders to none at the neck's base.
        shift = (widen - 1) * abs(shoulder_l[0])
        arm = np.clip(_arm_weight, 0, 1)
        shoulder_y, neck_y = shoulder_l[1] - centre[1], joint("neck01")[1] - centre[1]
        def widening(y):
            return 1 + (widen - 1) * np.clip((neck_y - y) / (neck_y - shoulder_y), 0, 1)
        torso = widening(v[:, 1])
        v[:, 0] = (1 - arm) * v[:, 0] * torso + arm * (v[:, 0] + np.sign(v[:, 0]) * shift)
        v[:, 2] = (1 - arm) * v[:, 2] * torso + arm * v[:, 2]
        v *= 100  # centimetres

        def at(name):
            p = (joint(name) - centre) * 100
            if name.startswith(("upperarm", "lowerarm", "wrist")):
                p[0] += np.sign(p[0]) * shift * 100
            else:
                p[[0, 2]] *= widening(p[1] / 100)
            return p

        mesh = trimesh.Trimesh(v, faces, process=False)
        # A signed distance on a grid round the torso, the arms and the neck.
        lo = np.array([v[:, 0].min() - 8, -70.0, v[:, 2].min() - 8])
        hi = np.array([v[:, 0].max() + 8, at("head")[1] + 8, v[:, 2].max() + 8])
        shape = np.ceil((hi - lo) / GRID_CM).astype(int) + 1
        xs, ys, zs = (lo[k] + GRID_CM * np.arange(shape[k]) for k in range(3))
        grid = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), axis=-1).reshape(-1, 3)

        def signed_distance(faces_kept, name):
            part = trimesh.Trimesh(v, faces_kept, process=False)
            samples, face_index = trimesh.sample.sample_surface_even(part, 400_000, seed=1)
            normals = part.face_normals[face_index]
            distance, nearest = cKDTree(samples).query(grid, workers=-1)
            sign = np.sign(np.einsum("ij,ij->i", grid - samples[nearest], normals[nearest]))
            sdf = np.clip(sign * distance * 10, -3000, 3000).reshape(shape)
            # x fastest, as the solver reads it.
            sdf.transpose(2, 1, 0).astype("<i2").tofile(OUT / f"{size}.{name}.bin")

        signed_distance(faces, "sdf")
        # The torso alone, without the arms: what a jumper's body and hem rest on. Between the
        # arm and the side, the fabric is pressed into the arm, under the sleeve, as it is worn.
        # A vertex is the arm's if the arm's bones, from the upper arm to the fingertips, move it most.
        signed_distance(faces[~is_arm[faces].any(axis=1)], "torso")
        with open(OUT / f"{size}.mesh.bin", "wb") as f:
            f.write(v.astype("<f4").tobytes())
            f.write(faces.astype("<u4").tobytes())
        meta = {
            "size": size,
            "chestCm": size - EASE_CM,
            "phenotype": phenotype,
            "widened": round(float(widen), 4),
            "vertices": int(len(v)),
            "triangles": int(len(faces)),
            "grid": {"origin": lo.round(3).tolist(), "step": GRID_CM, "shape": shape.tolist()},
            "joints": {name: at(name).round(2).tolist() for name in [
                "neck01", "head", "upperarm01.L", "lowerarm01.L", "wrist.L", "upperarm01.R", "lowerarm01.R", "wrist.R",
            ]},
        }
        (OUT / f"{size}.json").write_text(json.dumps(meta, indent=1))
        print(size, "chest", meta["chestCm"], "widened", meta["widened"], "grid", shape.tolist())


if __name__ == "__main__":
    main()
