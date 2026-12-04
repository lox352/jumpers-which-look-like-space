"""
The bodies the jumpers are settled on, one a size, from Anny
(https://github.com/naver/anny: code Apache-2.0, MakeHuman assets CC0).

    pip install --index-url https://download.pytorch.org/whl/cpu torch
    pip install anny trimesh scipy
    python scripts/bodies.py

For each size, a body whose chest is the jumper's finished chest less its
ease, standing with its arms hanging eighteen degrees out from its sides, as a
jumper is worn. Anny's own bodies span chests of about 78 to 105cm, smallest
with its gender at 1 and largest at 0; a size beyond that is the largest body
made wider and deeper, not taller.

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

import numpy as np
import torch
import trimesh
from scipy.spatial import ConvexHull, cKDTree

import anny

EASE_CM = 10
SIZES = [86, 96, 106, 116, 126, 136]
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


def chest_of(vertices, poses):
    """A tape round the fullest part of the chest, measured with the arms raised out of the way."""
    shoulder = poses[bones.index("upperarm01.L")][:3, 3]
    best = 0.0
    for z in np.linspace(shoulder[2] - 0.2, shoulder[2] - 0.08, 7):
        section = trimesh.Trimesh(vertices, faces, process=False).section(plane_origin=[0, 0, z], plane_normal=[0, 0, 1])
        points = np.array(section.vertices)[:, :2]
        points = points[np.abs(points[:, 0]) < shoulder[0] + 0.02]
        best = max(best, ConvexHull(points).area)
    return best


_candidates = []


def phenotype_for(chest_m):
    """Along gender, then weight, to the body nearest the chest; and how much wider it must be made."""
    if not _candidates:
        base = {k: 0.5 for k in model.phenotype_labels}
        for gender in np.linspace(1, 0, 9):
            for weight in (0.0, 0.5, 1.0):
                phenotype = dict(base, gender=float(gender), weight=weight)
                _candidates.append((phenotype, chest_of(*body(phenotype, -60))))
    phenotype, measured = min(_candidates, key=lambda c: abs(c[1] - chest_m))
    return phenotype, chest_m / measured


def to_jumper(points):
    """Anny is z up with the front at -y; the jumper is y up with the front at +z."""
    return np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1)


def main():
    OUT.mkdir(exist_ok=True)
    for size in SIZES:
        chest_m = (size - EASE_CM) / 100
        phenotype, widen = phenotype_for(chest_m)
        vertices, poses = body(phenotype, ARM_DOWN_DEGREES)
        joint = lambda name: to_jumper(poses[bones.index(name)][None, :3, 3])[0]
        v = to_jumper(vertices)
        shoulder_l, shoulder_r = joint("upperarm01.L"), joint("upperarm01.R")
        # The armpits: a little below the shoulder joints, scaled with the body.
        armpit_y = shoulder_l[1] - 0.085 * (shoulder_l[0] / 0.165)
        centre = np.array([0.0, armpit_y, np.mean(v[np.abs(v[:, 1] - armpit_y) < 0.05][:, 2])])
        v = v - centre
        if widen > 1:
            v[:, 0] *= widen
            v[:, 2] *= widen
        v *= 100  # centimetres

        def at(name):
            p = (joint(name) - centre) * 100
            if widen > 1:
                p[0] *= widen
                p[2] *= widen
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
            "widened": round(float(widen), 4) if widen > 1 else 1,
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
