"""Bake STScI's combined print model to a bounded signed distance field.
Usage: python scripts/build-pillars-volume.py work/atlas-flight/full.stl
Dependencies: numpy, scipy. Source, credits and interpretation in pillars-of-creation/README.md.
"""
from pathlib import Path
import gzip
import hashlib
import sys
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import ConvexHull

ROOT = Path(__file__).resolve().parents[1]
SOURCE_HASH = "d6c9f77a9b5f9a9c7c60a1f8ed7d2dc875d70ba205ae4896bad4f98da594f522"
data = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(data).hexdigest() != SOURCE_HASH:
    raise ValueError("Expected NASA Pillars of Creation (full).stl")
faces = np.frombuffer(data, dtype="(3,)f4,(3,3)f4,u2", offset=84)["f1"]
# World axes = (STL x, STL z - 60, -STL y). Sample half-mm cells.
grid = np.zeros((320, 192, 192), np.int16)
vertices = faces[:, :, [0, 2, 1]] * [2, 2, -2] + [96, -24, 160]
vertices = vertices[vertices[:, :, 1].max(axis=1) > 10]
# Intersect each yz pixel ray with all overlapping triangles. Accumulate
# winding counts rather than parity so overlapping solids stay filled.
for start in range(0, len(vertices), 30000):
    t = vertices[start:start+30000]
    lo = np.maximum(0, np.ceil(t[:, :, 1:].min(1)-0.5).astype(int))
    hi = np.minimum([192, 320], np.ceil(t[:, :, 1:].max(1)-0.5).astype(int))
    size = np.maximum(0, hi-lo)
    counts = size.prod(1)
    k = np.repeat(np.arange(len(t)), counts)
    index = np.arange(len(k)) - (counts.cumsum()-counts)[k]
    y = lo[k, 0] + index % size[k, 0]
    z = lo[k, 1] + index // size[k, 0]
    a, b, c = np.moveaxis(t[k], 1, 0)
    b, c = b-a, c-a
    dy, dz = y+.5-a[:, 1], z+.5-a[:, 2]
    det = b[:, 1]*c[:, 2] - c[:, 1]*b[:, 2]
    with np.errstate(divide="ignore", invalid="ignore"):
        u = (dy*c[:, 2] - dz*c[:, 1])/det
        v = (dz*b[:, 1] - dy*b[:, 2])/det
        ok = (u >= 0) & (v >= 0) & (u+v <= 1)
    x = np.rint(a[ok, 0] + b[ok, 0]*u[ok] + c[ok, 0]*v[ok]).astype(int).clip(0, 191)
    np.add.at(grid, (z[ok], y[ok], x), np.sign(det[ok]).astype(np.int16))

solid = (grid.cumsum(axis=2) != 0)
solid[:, :17] = False  # trim round pedestal
solid = nd.binary_fill_holes(solid)
# The lower half of pillar 3 is a hollow printing lattice. Use its horizontal
# envelopes as an approximate continuation, not a grid of bright holes in space.
z, x = np.indices((65, 192))
for y in range(17, 88):
    section = solid[250:315, y]
    pts = np.argwhere(solid[250:315, y-2:y+3].any(axis=1))
    if len(pts) > 5:
        hull = ConvexHull(pts)
        section |= np.logical_and.reduce([a*z + b*x + c <= 0.01 for a,b,c in hull.equations])
signed = nd.distance_transform_edt(solid) - nd.distance_transform_edt(~solid)
field = np.clip(np.rint(nd.gaussian_filter(signed, .95) * 6 + 128), 0, 255).astype('u1')
packed = gzip.compress(field.tobytes(), compresslevel=9, mtime=0)
(ROOT / "public/pillars-of-creation/volume.bin").write_bytes(packed)
print("cells", solid.sum(), "bytes", len(packed), "sha256", hashlib.sha256(packed).hexdigest())
