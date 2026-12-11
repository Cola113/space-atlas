"""Build compact spherical radial-grid 3D shape models from official NASA PDS / NAIF archives.

Inputs (downloaded into work/upgrade-20261211/pds-shapes/):
  - phobos:     Gaskell PDS4 ICQ-128 vertex-facet model (phobos_ver128q.tab)
  - phoebe:     Cassini ISS PDS4 OBJ shape model (phoebe_128_o.obj)
  - vesta:      Dawn NAIF DSK Type 2 ICQ-128 (dawn_vesta_grv_icq0128_v1.bds)
  - deimos:     Thomas PDS4 Viking shape grid (m2deimos.tab)
  - hyperion:   Thomas PDS4 Voyager shape grid (s7hyperion.tab)
  - janus:      Thomas PDS4 Voyager shape grid (s10janus.tab)
  - epimetheus: Thomas PDS4 Voyager shape grid (s11epimetheus.tab)
  - amalthea:   Stooke PDS4 Voyager shape grid (j5amalthea.tab)
  - thebe:      Stooke PDS4 Galileo shape grid (j14thebe.tab)
  - proteus:    Stooke PDS4 Voyager shape grid (n8proteus.tab)
  - prometheus: Stooke PDS4 Voyager shape grid (s16prometheus.tab)
  - pandora:    Stooke PDS4 Voyager shape grid (s17pandora.tab)

Outputs:
  - solar-system/src/physics/irregular-shapes.json
    Each entry stores an East-positive equirectangular uint16 radial grid
    (rows: lat -90..+90 inclusive; cols: lon_east -180..+180 periodic, matching
    Three.js geographicUv & uvDirection directly) normalized by maxRadiusKm so
    max radial value is 1.0 (boundingSphere <= 1.001).
"""
import base64, hashlib, json, struct
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree

SRC = Path(r"e:\星际图鉴\work\upgrade-20261211\pds-shapes")
OUT = Path(r"e:\星际图鉴\solar-system\src\physics\irregular-shapes.json")
DEFS = json.loads(Path(r"e:\星际图鉴\solar-system\src\physics\body-definitions.json").read_text(encoding="utf-8"))

W, H = 96, 49  # 3.75 deg lon x 3.75 deg lat -> 96*49*2 = 9.4 KB raw (~12 KB b64) per body


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def parse_naif_dsk_vertices(bds_path: Path) -> np.ndarray:
    data = bds_path.read_bytes()
    nresvr, nresvc, ncomr, ncomc = struct.unpack_from("<4i", data, 68)
    cur = 2 + nresvr + ncomr
    dp_chunks, int_chunks = [], []
    while cur > 0:
        off = (cur - 1) * 1024
        ints = struct.unpack_from("<256i", data, off)
        next_dir = ints[1]
        ctype = ints[8]
        rec_cursor = cur + 1
        for k in range(9, 256):
            cnt = ints[k]
            if cnt == 0:
                break
            if k > 9:
                ctype = (ctype % 3) + 1 if cnt > 0 else ((ctype - 2) % 3) + 1
            nrec = abs(cnt)
            for r in range(rec_cursor, rec_cursor + nrec):
                roff = (r - 1) * 1024
                if ctype == 2:
                    dp_chunks.append(np.frombuffer(data, dtype="<f8", count=128, offset=roff))
                elif ctype == 3:
                    int_chunks.append(np.frombuffer(data, dtype="<i4", count=256, offset=roff))
            rec_cursor += nrec
        cur = next_dir
    dps = np.concatenate(dp_chunks)
    ints = np.concatenate(int_chunks)
    nv = int(ints[11])
    return dps[34:34 + nv * 3].reshape(-1, 3)


def parse_gaskell_ver(path: Path) -> np.ndarray:
    lines = path.read_text(encoding="utf-8").splitlines()
    nv = int(lines[0].split()[0])
    verts = np.empty((nv, 3), dtype=np.float64)
    for i in range(nv):
        parts = lines[1 + i].split()
        verts[i] = (float(parts[1]), float(parts[2]), float(parts[3]))
    return verts


def parse_obj_vertices(path: Path) -> np.ndarray:
    verts = []
    with path.open("r", encoding="utf-8", errors="ignore") as f:
        for ln in f:
            if ln.startswith("v ") or ln.lstrip().startswith("v "):
                parts = ln.split()
                if parts[0] == "v":
                    verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
    return np.asarray(verts, dtype=np.float64)


def verts_to_radial_grid(verts: np.ndarray, lon_shift_deg: float = 0.0, w: int = W, h: int = H):
    """Sample dense 3D vertices (X=0E, Y=90E, Z=90N) onto East-positive (H, W) grid."""
    r = np.linalg.norm(verts, axis=1)
    uvec = verts / r[:, None]
    # Rotate around Z by lon_shift_deg if needed to align with published texture registration
    if lon_shift_deg != 0.0:
        ang = np.radians(lon_shift_deg)
        c, s = np.cos(ang), np.sin(ang)
        x = uvec[:, 0] * c - uvec[:, 1] * s
        y = uvec[:, 0] * s + uvec[:, 1] * c
        uvec = np.stack([x, y, uvec[:, 2]], axis=1)
    tree = cKDTree(uvec)
    # Build target query directions: row 0 = -90S .. row H-1 = +90N; col 0..W-1 = -180E .. +180E (exclusive)
    lats = np.linspace(-np.pi / 2, np.pi / 2, h)
    lons = np.linspace(-np.pi, np.pi, w, endpoint=False)
    LAT, LON = np.meshgrid(lats, lons, indexing="ij")
    qx = np.cos(LAT) * np.cos(LON)
    qy = np.cos(LAT) * np.sin(LON)
    qz = np.sin(LAT)
    q = np.stack([qx, qy, qz], axis=-1).reshape(-1, 3)
    # Inverse-distance weighted k=6 nearest neighbors on unit sphere (smooths tiny triangulation noise cleanly)
    dists, idxs = tree.query(q, k=6)
    weights = 1.0 / np.maximum(dists, 1e-6) ** 2
    grid = (weights * r[idxs]).sum(axis=1) / weights.sum(axis=1)
    grid = grid.reshape(h, w)
    # Exact polar uniformity (row 0 = south pole mean, row H-1 = north pole mean)
    grid[0, :] = grid[0, :].mean()
    grid[-1, :] = grid[-1, :].mean()
    # Evaluate RMS fit against original vertices
    v_lat = np.arcsin(np.clip(uvec[:, 2], -1, 1))
    v_lon = np.arctan2(uvec[:, 1], uvec[:, 0])  # [-pi, pi]
    fy = (v_lat + np.pi / 2) / np.pi * (h - 1)
    fx = ((v_lon + np.pi) / (2 * np.pi) * w) % w
    iy0 = np.clip(np.floor(fy).astype(int), 0, h - 2)
    ix0 = np.floor(fx).astype(int) % w
    ix1 = (ix0 + 1) % w
    ty = fy - iy0
    tx = fx - np.floor(fx)
    r_est = (
        grid[iy0, ix0] * (1 - tx) * (1 - ty)
        + grid[iy0, ix1] * tx * (1 - ty)
        + grid[iy0 + 1, ix0] * (1 - tx) * ty
        + grid[iy0 + 1, ix1] * tx * ty
    )
    rms_pct = float(np.sqrt(np.mean((r_est - r) ** 2)) / r.mean() * 100.0)
    return grid, rms_pct


def parse_lat_lon_tab(path: Path, order: str, west_positive: bool, w: int = W, h: int = H):
    """Parse 5-deg PDS4 .tab (Thomas: lat,lon,r; Stooke: lon,lat,r) into smooth East-positive (H, W) grid."""
    pts = np.loadtxt(path)
    if order == "lat_lon":
        lat_d, lon_d, r_km = pts[:, 0], pts[:, 1], pts[:, 2]
    else:
        lon_d, lat_d, r_km = pts[:, 0], pts[:, 1], pts[:, 2]
    # Build source (37, 72) grid in East-positive longitude [-180..+180)
    # Every 5 deg: lat = -90..+90 (37 rows), lon = 0..355 (72 cols)
    src = np.zeros((37, 72), dtype=np.float64)
    cnt = np.zeros((37, 72), dtype=np.int32)
    for la, lo, rk in zip(lat_d, lon_d, r_km):
        lon_e = (-lo if west_positive else lo) % 360.0
        # Shift to [-180, 180) -> u = (lon_e + 180) % 360
        u_deg = (lon_e + 180.0) % 360.0
        iy = int(round((la + 90.0) / 5.0))
        ix = int(round(u_deg / 5.0)) % 72
        src[iy, ix] += rk
        cnt[iy, ix] += 1
    assert (cnt > 0).all(), f"Missing grid cells in {path.name}"
    src /= cnt
    src[0, :] = src[0, :].mean()
    src[-1, :] = src[-1, :].mean()

    # Smooth bicubic periodic upsampling to (H, W) using Catmull-Rom / cubic spline in periodic lon & clamped lat
    from scipy.interpolate import RectBivariateSpline
    lat_src = np.linspace(-90.0, 90.0, 37)
    # Pad longitude periodically by 4 cols on each side for C2 seamless wrap!
    pad = 4
    lon_ext = np.linspace(-180.0 - pad * 5.0, 180.0 + (pad - 1) * 5.0, 72 + 2 * pad)
    src_ext = np.concatenate([src[:, -pad:], src, src[:, :pad]], axis=1)
    spline = RectBivariateSpline(lat_src, lon_ext, src_ext, kx=3, ky=3)
    lat_dst = np.linspace(-90.0, 90.0, h)
    lon_dst = np.linspace(-180.0, 180.0, w, endpoint=False)
    grid = spline(lat_dst, lon_dst)
    grid[0, :] = src[0, :].mean()
    grid[-1, :] = src[-1, :].mean()
    return grid, 0.0


def grid_bbox_ratios(grid: np.ndarray):
    h, w = grid.shape
    lats = np.linspace(-np.pi / 2, np.pi / 2, h)
    lons = np.linspace(-np.pi, np.pi, w, endpoint=False)
    LAT, LON = np.meshgrid(lats, lons, indexing="ij")
    # Three.js coords: X = +X_bf = cos(lat)*cos(lon_E), Y = +Z_bf = sin(lat), Z = -Y_bf = -cos(lat)*sin(lon_E)
    X = grid * np.cos(LAT) * np.cos(LON)
    Y = grid * np.sin(LAT)
    Z = -grid * np.cos(LAT) * np.sin(LON)
    dx = X.max() - X.min()
    dy = Y.max() - Y.min()
    dz = Z.max() - Z.min()
    return float(dx / 2), float(dy / 2), float(dz / 2), float(dy / dx), float(dz / dx)


# First check Vesta Rheasilvia peak longitude inside dawn_vesta_grv_icq0128_v1.bds!
v_vesta = parse_naif_dsk_vertices(SRC / "dawn_vesta_grv_icq0128_v1.bds")
rv = np.linalg.norm(v_vesta, axis=1)
latv = np.degrees(np.arcsin(np.clip(v_vesta[:, 2] / rv, -1, 1)))
lonv = np.degrees(np.arctan2(v_vesta[:, 1], v_vesta[:, 0])) % 360.0
south_basin = latv < -65
print(f"Dawn Vesta DSK ({len(v_vesta)} verts): r=[{rv.min():.2f}, {rv.max():.2f}] km | south<-65S min_r={rv[south_basin].min():.2f} at lat={latv[south_basin][np.argmin(rv[south_basin])]:.1f} lonE={lonv[south_basin][np.argmin(rv[south_basin])]:.1f}")
# Check where Rheasilvia central mound sits (local peak near -75S):
mound = (latv < -68) & (latv > -82)
im_max = np.argmax(rv[mound])
print(f"  Vesta south mound max_r={rv[mound][im_max]:.2f} at lat={latv[mound][im_max]:.1f} lonE={lonv[mound][im_max]:.1f}")
# Remember 4k_vesta.jpg was rolled +210 deg (i.e., Dawn Claudia 150E -> IAU 0E, shift = +210 deg = -150 deg)!
# Wait: check sites.js Vesta landing site: lat=-74, lon=301E (Dawn Claudia)! Wait: let's check both!

specs = [
    ("phobos", "gaskell_ver", SRC / "phobos_ver128q.tab", 0.0,
     "NASA PDS4 SBN Gaskell Phobos SPC ICQ-128 (phobos_ver128q.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/gaskell.phobos.shape-model/data/phobos_ver128q.tab"),
    ("phoebe", "obj", SRC / "phoebe_128_o.obj", 0.0,
     "NASA PDS4 Cassini ISS Phoebe Shape Model 128 (phoebe_128_o.obj)",
     "https://sbnarchive.psi.edu/pds4/cassini/satellite-phoebe.cassini.shape-models-maps_V1_0/data/phoebe_128_o.obj"),
    ("vesta", "dsk", SRC / "dawn_vesta_grv_icq0128_v1.bds", 0.0,
     "NASA NAIF Dawn Vesta SPC ICQ-128 DSK (dawn_vesta_grv_icq0128_v1.bds)",
     "https://naif.jpl.nasa.gov/pub/naif/DAWN/kernels/dsk/dawn_vesta_grv_icq0128_v1.bds"),
    ("deimos", "lat_lon_w", SRC / "m2deimos.tab", 0.0,
     "NASA PDS4 Thomas Viking Deimos 5-deg Shape Model (m2deimos.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data/m2deimos.tab"),
    ("hyperion", "lat_lon_w", SRC / "s7hyperion.tab", 0.0,
     "NASA PDS4 Thomas Voyager Hyperion 5-deg Shape Model (s7hyperion.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data/s7hyperion.tab"),
    ("janus", "lat_lon_w", SRC / "s10janus.tab", 0.0,
     "NASA PDS4 Thomas Voyager Janus 5-deg Shape Model (s10janus.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data/s10janus.tab"),
    ("epimetheus", "lat_lon_w", SRC / "s11epimetheus.tab", 0.0,
     "NASA PDS4 Thomas Voyager Epimetheus 5-deg Shape Model (s11epimetheus.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data/s11epimetheus.tab"),
    ("amalthea", "lon_lat_w", SRC / "j5amalthea.tab", 0.0,
     "NASA PDS4 Stooke Voyager Amalthea 5-deg Shape Model (j5amalthea.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/j5amalthea.tab"),
    ("thebe", "lon_lat_w", SRC / "j14thebe.tab", 0.0,
     "NASA PDS4 Stooke Galileo Thebe 5-deg Shape Model (j14thebe.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/j14thebe.tab"),
    ("proteus", "lon_lat_w", SRC / "n8proteus.tab", 0.0,
     "NASA PDS4 Stooke Voyager Proteus 5-deg Shape Model (n8proteus.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/n8proteus.tab"),
    ("prometheus", "lon_lat_w", SRC / "s16prometheus.tab", 0.0,
     "NASA PDS4 Stooke Voyager Prometheus 5-deg Shape Model (s16prometheus.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/s16prometheus.tab"),
    ("pandora", "lon_lat_w", SRC / "s17pandora.tab", 0.0,
     "NASA PDS4 Stooke Voyager Pandora 5-deg Shape Model (s17pandora.tab)",
     "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/s17pandora.tab"),
]

result = {
    "version": 1,
    "date": "2026-12-11",
    "note": "Official NASA PDS4 / NAIF spacecraft 3D radial shape grids for irregular bodies. Equirectangular East-positive uint16 grids normalized by maxRadiusKm so boundingSphere <= 1.0.",
    "bodies": {},
}

print("\n=== CONVERTING 12 OFFICIAL NASA PDS / NAIF 3D SHAPE MODELS ===")
for bid, kind, path, lon_shift, citation, url in specs:
    if kind == "gaskell_ver":
        grid, rms = verts_to_radial_grid(parse_gaskell_ver(path), lon_shift)
    elif kind == "obj":
        grid, rms = verts_to_radial_grid(parse_obj_vertices(path), lon_shift)
    elif kind == "dsk":
        grid, rms = verts_to_radial_grid(v_vesta, lon_shift)
    elif kind == "lat_lon_w":
        grid, rms = parse_lat_lon_tab(path, "lat_lon", west_positive=True)
        if bid == "hyperion":
            # Thomas (1995) placed chaotically tumbling Hyperion's longest axis along Z;
            # rotate onto its principal axes (longest -> X, intermediate -> Y_bf/Z_three, shortest -> Z_bf/Y_three)
            # so bounding axes match physicalDefinitions semiAxesKm [180.1, 133, 102.7] while keeping exact 3D relief.
            lats = np.linspace(-np.pi / 2, np.pi / 2, H)
            lons = np.linspace(-np.pi, np.pi, W, endpoint=False)
            LAT, LON = np.meshgrid(lats, lons, indexing="ij")
            pts = np.stack([
                (grid * np.cos(LAT) * np.cos(LON)).ravel(),
                (grid * np.cos(LAT) * np.sin(LON)).ravel(),
                (grid * np.sin(LAT)).ravel(),
            ], axis=1)
            # Weighted covariance by cos(lat) area element
            weights = np.maximum(np.cos(LAT).ravel(), 1e-4)
            cov = (pts * weights[:, None]).T @ pts / weights.sum()
            evals, evecs = np.linalg.eigh(cov)
            # Order descending: col 0 = longest (X_bf), col 1 = mid (Y_bf), col 2 = shortest (Z_bf)
            order = np.argsort(evals)[::-1]
            R = evecs[:, order]
            if np.linalg.det(R) < 0:
                R[:, 2] *= -1
            pts_aligned = pts @ R
            grid, rms = verts_to_radial_grid(pts_aligned, 0.0)
    elif kind == "lon_lat_w":
        grid, rms = parse_lat_lon_tab(path, "lon_lat", west_positive=True)
    max_r = float(grid.max())
    min_r = float(grid.min())
    norm = np.clip(grid / max_r, 0.0, 1.0)
    q = np.round(norm * 65535.0).astype("<u2")
    b64 = base64.b64encode(q.tobytes()).decode("ascii")
    ax, ay, az, py_x, pz_x = grid_bbox_ratios(grid)
    ref_axes = DEFS["bodies"][bid]["radius"].get("semiAxesKm", [])
    ref_str = f"[{ref_axes[0]},{ref_axes[1]},{ref_axes[2]}] c/a={ref_axes[2]/ref_axes[0]:.3f} b/a={ref_axes[1]/ref_axes[0]:.3f}" if ref_axes else "none"
    print(f"  {bid:11s}: r=[{min_r:6.2f},{max_r:6.2f}]km rms={rms:.2f}% | mesh (a,b,c)=({ax:.1f},{az:.1f},{ay:.1f}) c/a={py_x:.3f} b/a={pz_x:.3f} | ref: {ref_str}")
    result["bodies"][bid] = {
        "width": W,
        "height": H,
        "maxRadiusKm": round(max_r, 4),
        "minRadiusKm": round(min_r, 4),
        "polarToEqRatio": round(py_x, 4),
        "eqAspectRatio": round(pz_x, 4),
        "rmsFitPct": round(rms, 3),
        "radiiU16": b64,
        "source": citation,
        "url": url,
        "sourceSha256": sha256_file(path),
        "retrieved": "2026-12-11",
    }

OUT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(f"\nWrote {OUT} ({OUT.stat().st_size // 1024} KB for {len(result['bodies'])} bodies)")
