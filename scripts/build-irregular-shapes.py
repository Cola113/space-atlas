"""Build unified spherical radial-grid 3D shape models across three provenance tiers.

Tier 1 — Official NASA PDS4 / NAIF spacecraft 3D shape models (15 bodies):
  - phobos:     Gaskell PDS4 ICQ-128 vertex-facet model (phobos_ver128q.tab)
  - mimas:      Cassini ISS PDS4 OBJ shape model 128 (mimas_128_o.obj, lon_shift=+180° aligned to 4k_mimas.jpg)
  - phoebe:     Cassini ISS PDS4 OBJ shape model 128 (phoebe_128_o.obj)
  - vesta:      Dawn NAIF DSK Type 2 ICQ-128 (dawn_vesta_grv_icq0128_v1.bds)
  - pan:        Cassini ISS PDS4 Thomas 30k plate model (pan_30k_plt.tab)
  - atlas:      Cassini ISS PDS4 Thomas 30k plate model (atlas_30k_plt.tab)
  - hyperion:   Cassini ISS PDS4 Thomas 30k plate model (hyperion_30k_plt.tab, principal-axis aligned)
  - janus:      Cassini ISS PDS4 Thomas 30k plate model (janus_30k_plt.tab)
  - epimetheus: Cassini ISS PDS4 Thomas 30k plate model (epimetheus_30k_plt.tab)
  - prometheus: Cassini ISS PDS4 Thomas 30k plate model (prometheus_30k_plt.tab)
  - pandora:    Cassini ISS PDS4 Thomas 30k plate model (pandora_30k_plt.tab)
  - deimos:     Thomas PDS4 Viking 5-deg shape grid (m2deimos.tab)
  - amalthea:   Stooke PDS4 Voyager 5-deg shape grid (j5amalthea.tab)
  - thebe:      Stooke PDS4 Galileo 5-deg shape grid (j14thebe.tab)
  - proteus:    Stooke PDS4 Voyager 5-deg shape grid (n8proteus.tab)

Tier 2 — Image-inferred 3D reconstructions from NASA spacecraft photos (4 bodies, via reconstruct-inferred-shapes.py):
  - kerberos, hydra, nix, metis

Tier 3 — Low-res / occultation / lightcurve constrained statistical shapes (4 bodies, via reconstruct-inferred-shapes.py):
  - himalia, nereid, styx, adrastea

Output:
  - solar-system/src/physics/irregular-shapes.json (128x65 East-positive uint16 radial grids)
  - work/irregular-shapes-20261211/validation_tier1_cassini.png (visual inspection sheet of new/upgraded Cassini models)
"""

import base64
import hashlib
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import RectBivariateSpline
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "work" / "upgrade-20261211" / "pds-shapes"
INF_DIR = ROOT / "work" / "irregular-shapes-20261211"
OUT = ROOT / "solar-system" / "src" / "physics" / "irregular-shapes.json"
DEFS = json.loads((ROOT / "solar-system" / "src" / "physics" / "body-definitions.json").read_text(encoding="utf-8"))

W, H = 128, 65  # 2.8125 deg lon x 2.8125 deg lat -> crisp match for 112x80 Three.js detailSphere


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
    return dps[34 : 34 + nv * 3].reshape(-1, 3)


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


def parse_thomas_plt_vertices(path: Path) -> np.ndarray:
    """Parse NASA PDS4 Thomas/Joseph/Ansty 30k Cassini plate model (.tab)."""
    lines = path.read_text(encoding="utf-8").splitlines()
    nv, _ = map(int, lines[0].split())
    return np.loadtxt(lines[1 : 1 + nv], dtype=np.float64)


def align_principal_axes(verts: np.ndarray) -> np.ndarray:
    """Rotate chaotically tumbling body (Hyperion) so longest -> X, intermediate -> Y, shortest -> Z."""
    centered = verts - verts.mean(axis=0)
    cov = centered.T @ centered / len(centered)
    evals, evecs = np.linalg.eigh(cov)
    order = np.argsort(evals)[::-1]
    R = evecs[:, order]
    if np.linalg.det(R) < 0:
        R[:, 2] *= -1
    return centered @ R


def verts_to_radial_grid(verts: np.ndarray, lon_shift_deg: float = 0.0, w: int = W, h: int = H):
    """Sample dense 3D vertices (X=0E, Y=90E, Z=90N) onto East-positive (H, W) grid."""
    r = np.linalg.norm(verts, axis=1)
    uvec = verts / r[:, None]
    if lon_shift_deg != 0.0:
        ang = np.radians(lon_shift_deg)
        c, s = np.cos(ang), np.sin(ang)
        x = uvec[:, 0] * c - uvec[:, 1] * s
        y = uvec[:, 0] * s + uvec[:, 1] * c
        uvec = np.stack([x, y, uvec[:, 2]], axis=1)
    tree = cKDTree(uvec)
    lats = np.linspace(-np.pi / 2, np.pi / 2, h)
    lons = np.linspace(-np.pi, np.pi, w, endpoint=False)
    LAT, LON = np.meshgrid(lats, lons, indexing="ij")
    q = np.stack([np.cos(LAT) * np.cos(LON), np.cos(LAT) * np.sin(LON), np.sin(LAT)], axis=-1).reshape(-1, 3)
    dists, idxs = tree.query(q, k=6)
    weights = 1.0 / np.maximum(dists, 1e-6) ** 2
    grid = ((weights * r[idxs]).sum(axis=1) / weights.sum(axis=1)).reshape(h, w)
    grid[0, :] = grid[0, :].mean()
    grid[-1, :] = grid[-1, :].mean()

    v_lat = np.arcsin(np.clip(uvec[:, 2], -1, 1))
    v_lon = np.arctan2(uvec[:, 1], uvec[:, 0])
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
    pts = np.loadtxt(path)
    if order == "lat_lon":
        lat_d, lon_d, r_km = pts[:, 0], pts[:, 1], pts[:, 2]
    else:
        lon_d, lat_d, r_km = pts[:, 0], pts[:, 1], pts[:, 2]
    src = np.zeros((37, 72), dtype=np.float64)
    cnt = np.zeros((37, 72), dtype=np.int32)
    for la, lo, rk in zip(lat_d, lon_d, r_km):
        lon_e = (-lo if west_positive else lo) % 360.0
        u_deg = (lon_e + 180.0) % 360.0
        iy = int(round((la + 90.0) / 5.0))
        ix = int(round(u_deg / 5.0)) % 72
        src[iy, ix] += rk
        cnt[iy, ix] += 1
    assert (cnt > 0).all(), f"Missing grid cells in {path.name}"
    src /= cnt
    src[0, :] = src[0, :].mean()
    src[-1, :] = src[-1, :].mean()

    lat_src = np.linspace(-90.0, 90.0, 37)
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
    X = grid * np.cos(LAT) * np.cos(LON)
    Y = grid * np.sin(LAT)
    Z = -grid * np.cos(LAT) * np.sin(LON)
    dx = X.max() - X.min()
    dy = Y.max() - Y.min()
    dz = Z.max() - Z.min()
    return float(dx / 2), float(dy / 2), float(dz / 2), float(dy / dx), float(dz / dx)


def encode_grid(grid: np.ndarray):
    max_r = float(grid.max())
    min_r = float(grid.min())
    norm = np.clip(grid / max_r, 0.0, 1.0)
    q = np.round(norm * 65535.0).astype("<u2")
    b64 = base64.b64encode(q.tobytes()).decode("ascii")
    ax, ay, az, py_x, pz_x = grid_bbox_ratios(grid)
    return max_r, min_r, b64, ax, ay, az, py_x, pz_x


def main():
    v_vesta = parse_naif_dsk_vertices(SRC / "dawn_vesta_grv_icq0128_v1.bds")
    base_cassini_30k = "https://sbnarchive.psi.edu/pds4/cassini/saturn_satellite_shape_models_V1_0/data"

    tier1_specs = [
        ("phobos", "gaskell_ver", SRC / "phobos_ver128q.tab", 0.0,
         "NASA PDS4 SBN Gaskell Phobos SPC ICQ-128 (phobos_ver128q.tab)",
         "https://sbnarchive.psi.edu/pds4/non_mission/gaskell.phobos.shape-model/data/phobos_ver128q.tab",
         "官方航天器立体测光测斜（SPC）三维网格，还原斯蒂克尼巨坑与不规则外形。"),
        ("mimas", "obj", SRC / "mimas_128_o.obj", 180.0,
         "NASA PDS4 Cassini ISS Mimas Shape Model 128 (mimas_128_o.obj)",
         "https://sbnarchive.psi.edu/pds4/cassini/satellite-mimas.cassini.shape-models-maps/data/mimas_128_o.obj",
         "卡西尼号官方 10 万顶点三维地形网格，东经 +180° 配准至 4K 全球贴图，还原赫歇尔巨坑凹陷与中央峰。"),
        ("phoebe", "obj", SRC / "phoebe_128_o.obj", 0.0,
         "NASA PDS4 Cassini ISS Phoebe Shape Model 128 (phoebe_128_o.obj)",
         "https://sbnarchive.psi.edu/pds4/cassini/satellite-phoebe.cassini.shape-models-maps_V1_0/data/phoebe_128_o.obj",
         "卡西尼号官方实测三维网格，还原巨型撞击坑与崎岖边缘。"),
        ("vesta", "dsk", SRC / "dawn_vesta_grv_icq0128_v1.bds", 0.0,
         "NASA NAIF Dawn Vesta SPC ICQ-128 DSK (dawn_vesta_grv_icq0128_v1.bds)",
         "https://naif.jpl.nasa.gov/pub/naif/DAWN/kernels/dsk/dawn_vesta_grv_icq0128_v1.bds",
         "黎明号官方三维形状内核，还原南极雷亚西尔维亚巨型盆地与赤道槽谷。"),
        ("pan", "thomas_plt", SRC / "pan_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Pan Shape Model (pan_30k_plt.tab)",
         f"{base_cassini_30k}/pan_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格，还原不对称赤道环粒堆积裙边（“飞碟/馄饨”轮廓）。"),
        ("atlas", "thomas_plt", SRC / "atlas_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Atlas Shape Model (atlas_30k_plt.tab)",
         f"{base_cassini_30k}/atlas_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格，还原真实不对称飞碟状赤道隆起。"),
        ("hyperion", "thomas_plt_pca", SRC / "hyperion_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Hyperion Shape Model (hyperion_30k_plt.tab)",
         f"{base_cassini_30k}/hyperion_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格（由原旅行者 5° 粗网格升级），保留海绵状大凹坑并对齐主惯量轴。"),
        ("janus", "thomas_plt", SRC / "janus_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Janus Shape Model (janus_30k_plt.tab)",
         f"{base_cassini_30k}/janus_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格（由原旅行者 5° 粗网格升级）。"),
        ("epimetheus", "thomas_plt", SRC / "epimetheus_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Epimetheus Shape Model (epimetheus_30k_plt.tab)",
         f"{base_cassini_30k}/epimetheus_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格（由原旅行者 5° 粗网格升级）。"),
        ("prometheus", "thomas_plt", SRC / "prometheus_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Prometheus Shape Model (prometheus_30k_plt.tab)",
         f"{base_cassini_30k}/prometheus_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格（由原旅行者 5° 粗网格升级），细长雪茄形牧羊卫星。"),
        ("pandora", "thomas_plt", SRC / "pandora_30k_plt.tab", 0.0,
         "NASA PDS4 Cassini ISS Thomas 30k Pandora Shape Model (pandora_30k_plt.tab)",
         f"{base_cassini_30k}/pandora_30k_plt.tab",
         "卡西尼号官方 3 万面实测三维网格（由原旅行者 5° 粗网格升级）。"),
        ("deimos", "lat_lon_w", SRC / "m2deimos.tab", 0.0,
         "NASA PDS4 Thomas Viking Deimos 5-deg Shape Model (m2deimos.tab)",
         "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data/m2deimos.tab",
         "海盗号官方 5° 形状网格，西经正转换为东经正。"),
        ("amalthea", "lon_lat_w", SRC / "j5amalthea.tab", 0.0,
         "NASA PDS4 Stooke Voyager Amalthea 5-deg Shape Model (j5amalthea.tab)",
         "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/j5amalthea.tab",
         "旅行者/伽利略号官方 5° 形状网格，细长尖角不规则轮廓。"),
        ("thebe", "lon_lat_w", SRC / "j14thebe.tab", 0.0,
         "NASA PDS4 Stooke Galileo Thebe 5-deg Shape Model (j14thebe.tab)",
         "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/j14thebe.tab",
         "伽利略号官方 5° 形状网格，西经正转换为东经正。"),
        ("proteus", "lon_lat_w", SRC / "n8proteus.tab", 0.0,
         "NASA PDS4 Stooke Voyager Proteus 5-deg Shape Model (n8proteus.tab)",
         "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data/n8proteus.tab",
         "旅行者 2 号官方 5° 形状网格，多面体块状外形与法罗斯巨坑凹陷。"),
    ]

    result = {
        "version": 2,
        "date": "2026-12-11",
        "note": (
            "Spherical radial-grid 3D shapes (128x65 East-positive uint16 normalized by maxRadiusKm) "
            "explicitly tiered by provenance: (1) official-spacecraft NASA PDS4/NAIF meshes (15 bodies), "
            "(2) image-inferred reconstructions from resolved NASA spacecraft imagery (4 bodies), and "
            "(3) constrained-statistical shapes bounded by measured axes/occultation/lightcurves (4 bodies)."
        ),
        "bodies": {},
    }

    cassini_preview_grids = {}
    print("=== TIER 1: 15 OFFICIAL NASA PDS4 / NAIF 3D SHAPE MODELS ===")
    for bid, kind, path, lon_shift, citation, url, note in tier1_specs:
        if kind == "gaskell_ver":
            grid, rms = verts_to_radial_grid(parse_gaskell_ver(path), lon_shift)
        elif kind == "obj":
            grid, rms = verts_to_radial_grid(parse_obj_vertices(path), lon_shift)
        elif kind == "dsk":
            grid, rms = verts_to_radial_grid(v_vesta, lon_shift)
        elif kind == "thomas_plt":
            grid, rms = verts_to_radial_grid(parse_thomas_plt_vertices(path), lon_shift)
        elif kind == "thomas_plt_pca":
            grid, rms = verts_to_radial_grid(align_principal_axes(parse_thomas_plt_vertices(path)), lon_shift)
        elif kind == "lat_lon_w":
            grid, rms = parse_lat_lon_tab(path, "lat_lon", west_positive=True)
        elif kind == "lon_lat_w":
            grid, rms = parse_lat_lon_tab(path, "lon_lat", west_positive=True)
        else:
            raise ValueError(kind)

        if bid in {"pan", "atlas", "mimas", "hyperion", "janus", "epimetheus", "prometheus", "pandora"}:
            cassini_preview_grids[bid] = grid

        max_r, min_r, b64, ax, ay, az, py_x, pz_x = encode_grid(grid)
        ref_axes = DEFS["bodies"][bid]["radius"].get("semiAxesKm", [])
        ref_str = f"[{ref_axes[0]},{ref_axes[1]},{ref_axes[2]}] c/a={ref_axes[2]/ref_axes[0]:.3f} b/a={ref_axes[1]/ref_axes[0]:.3f}" if ref_axes else "none"
        print(f"  [T1] {bid:11s}: r=[{min_r:6.2f},{max_r:6.2f}]km rms={rms:.2f}% | mesh c/a={py_x:.3f} b/a={pz_x:.3f} | ref: {ref_str}")
        result["bodies"][bid] = {
            "tier": "official-spacecraft",
            "tierLabel": "NASA 官方实测三维网格",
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
            "methodNote": note,
            "retrieved": "2026-12-11",
        }

    # Tier 2 & Tier 3 from reconstruct-inferred-shapes.py
    inferred_npz = np.load(INF_DIR / "inferred_grids.npz")
    inferred_meta = json.loads((INF_DIR / "inferred_meta.json").read_text(encoding="utf-8"))

    print("\n=== TIER 2 (IMAGE-INFERRED) & TIER 3 (CONSTRAINED-STATISTICAL): 8 BODIES ===")
    for bid in ["kerberos", "hydra", "nix", "metis", "himalia", "nereid", "styx", "adrastea"]:
        grid = inferred_npz[bid]
        m = inferred_meta[bid]
        tier = m["reconstructionType"]
        assert grid.shape == (H, W), f"{bid}: expected {(H, W)}, got {grid.shape}"
        max_r, min_r, b64, ax, ay, az, py_x, pz_x = encode_grid(grid)
        tag = "T2" if tier == "image-inferred" else "T3"
        extra = f" IoU={m['silhouetteIoU']:.3f}" if "silhouetteIoU" in m else ""
        print(f"  [{tag}] {bid:11s}: r=[{min_r:6.2f},{max_r:6.2f}]km | mesh c/a={py_x:.3f} b/a={pz_x:.3f}{extra}")
        entry = {
            "tier": tier,
            "tierLabel": "基于探测器实拍影像推测重建" if tier == "image-inferred" else "低清影像/掩星/光变约束形态示意",
            "width": W,
            "height": H,
            "maxRadiusKm": round(max_r, 4),
            "minRadiusKm": round(min_r, 4),
            "polarToEqRatio": round(py_x, 4),
            "eqAspectRatio": round(pz_x, 4),
            "rmsFitPct": 0.0,
            "radiiU16": b64,
            "source": m["refSource"],
            "url": m["refUrl"],
            "methodNote": m["methodNote"],
            "retrieved": "2026-12-11",
        }
        if "silhouetteIoU" in m:
            entry["silhouetteIoU"] = m["silhouetteIoU"]
        if "overhangRays" in m:
            entry["overhangRays"] = m["overhangRays"]
        result["bodies"][bid] = entry

    OUT.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nWrote {OUT} ({OUT.stat().st_size // 1024} KB for {len(result['bodies'])} bodies)")

    # Render quick visual inspection sheet of the 8 new/upgraded Cassini Tier 1 models!
    import sys
    sys.path.insert(0, str(Path(__file__).parent))
    from importlib.machinery import SourceFileLoader
    recon = SourceFileLoader("recon", str(Path(__file__).parent / "reconstruct-inferred-shapes.py")).load_module()
    cell = 150
    bids = ["pan", "atlas", "mimas", "hyperion", "janus", "epimetheus", "prometheus", "pandora"]
    sheet = Image.new("RGB", (4 * cell, len(bids) * (cell + 22)), (10, 12, 16))
    draw = ImageDraw.Draw(sheet)
    for row, bid in enumerate(bids):
        y0 = row * (cell + 22)
        draw.text((8, y0 + 4), f"{bid.upper()} (NASA Cassini PDS4 Official 3D Model)", fill=(220, 235, 250))
        g = cassini_preview_grids[bid]
        # For Mimas aim camera right at Herschel crater (u=0.682 -> lon=+65.5E -> azim=65.5)!
        views = [(65, 5), (20, 20), (-110, 15), (0, 82)] if bid == "mimas" else [(25, 16), (-60, 12), (140, -14), (0, 82)]
        for kv, (az, el) in enumerate(views):
            rgb, _ = recon.render_grid_orthographic(g, azim_deg=az, elev_deg=el, sun_dir=(0.65, 0.35, 0.68), size=cell - 6)
            sheet.paste(Image.fromarray(rgb), (kv * cell + 3, y0 + 20))
    sheet.save(INF_DIR / "validation_tier1_cassini.png")
    print("Saved Tier 1 Cassini validation sheet:", INF_DIR / "validation_tier1_cassini.png")


if __name__ == "__main__":
    main()
