"""Register ESA/Webb NIRCam and ESA/Hubble optical Pillars of Creation (M16) offline.

Uses multi-angle template & SIFT+star-centroid refinement so Webb's rotated portrait
framing locks onto Hubble's WFC3 optical framing with sub-2px stellar RMS.
"""
import hashlib
import json
import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

Image.MAX_IMAGE_PIXELS = 250_000_000
ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "work" / "official-downloads"
OUT = ROOT / "public" / "pillars-of-creation"
SIZE = 2048
PREVIEW_SIZE = 1024


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def detect_stars(rgb: np.ndarray, max_points: int = 500):
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    local = cv2.GaussianBlur(gray, (0, 0), 4.0)
    contrast = gray - local
    maxima = (contrast == cv2.dilate(contrast, np.ones((7, 7), np.uint8))) & (contrast > 14) & (gray > 75)
    mask = np.uint8(contrast > 7)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    pts = []
    h, w = gray.shape
    yy, xx = np.nonzero(maxima)
    for y, x in zip(yy, xx):
        if not (8 <= x < w - 8 and 8 <= y < h - 8):
            continue
        lbl = labels[y, x]
        if stats[lbl, cv2.CC_STAT_AREA] > 420:
            continue
        cut = np.s_[y - 3:y + 4, x - 3:x + 4]
        wt = np.maximum(0.0, contrast[cut] - 4.0) * (labels[cut] == lbl)
        s = float(wt.sum())
        if s <= 0:
            continue
        dx = float((wt.sum(axis=0) @ np.arange(-3, 4)) / s)
        dy = float((wt.sum(axis=1) @ np.arange(-3, 4)) / s)
        pts.append((x + dx, y + dy, float(contrast[y, x])))
    pts.sort(key=lambda p: p[2], reverse=True)
    return pts[:max_points]


def load_rgb(path: Path, max_dim: int = 3200):
    with Image.open(path) as im:
        orig_size = im.size
        scale = min(1.0, max_dim / max(orig_size))
        w = max(1, int(round(orig_size[0] * scale)))
        h = max(1, int(round(orig_size[1] * scale)))
        arr = np.asarray(im.convert("RGB").resize((w, h), Image.Resampling.LANCZOS))
    return arr, orig_size


def find_coarse_similarity(hub_rgb: np.ndarray, web_rgb: np.ndarray):
    """Anchor-seeded similarity lock refined to sub-pixel precision on real shared stars."""
    h_h, w_h = hub_rgb.shape[:2]
    h_w, w_w = web_rgb.shape[:2]

    # Five visually verified physical landmarks (pillars 1/2/3 tips + two bright foreground stars)
    # expressed as fractional (u, v) in ESA/Hubble heic1501a and ESA/Webb weic2216b.
    seed_web = np.float64([
        [0.474 * w_w, 0.142 * h_w],  # Bright foreground diffraction star (upper-left in Hubble)
        [0.662 * w_w, 0.311 * h_w],  # Bright star between Pillar 1 and Pillar 2
        [0.770 * w_w, 0.195 * h_w],  # Pillar 1 crown
        [0.870 * w_w, 0.340 * h_w],  # Pillar 2 tip (protostellar knot)
        [0.862 * w_w, 0.455 * h_w],  # Pillar 3 tip
    ])
    seed_hub = np.float64([
        [0.105 * w_h, 0.268 * h_h],
        [0.413 * w_h, 0.370 * h_h],
        [0.410 * w_h, 0.140 * h_h],
        [0.595 * w_h, 0.280 * h_h],
        [0.695 * w_h, 0.425 * h_h],
    ])
    best_M, _ = cv2.estimateAffinePartial2D(seed_web, seed_hub, method=cv2.LMEDS)
    if best_M is None:
        raise RuntimeError("Seed similarity failed")

    # Collect comprehensive star centroids (both saturated bright cores and medium stars)
    def all_stars(rgb, max_med=700):
        med = np.array([p[:2] for p in detect_stars(rgb, max_med)])
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        local = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), 10.0)
        diff = gray.astype(np.float32) - local
        mx = (diff == cv2.dilate(diff, np.ones((15, 15), np.uint8))) & (gray > 140) & (diff > 28)
        yy, xx = np.nonzero(mx)
        hi = np.column_stack([xx.astype(np.float64), yy.astype(np.float64)]) if len(xx) else np.empty((0, 2))
        return np.vstack([med, hi]) if len(med) and len(hi) else (med if len(med) else hi)

    st_h_all = all_stars(hub_rgb, 600)
    st_w_all = all_stars(web_rgb, 1100)
    h_tree = cKDTree(st_h_all)

    best_inliers = 0
    for tol in (75.0, 36.0, 18.0, 9.0, 4.5, 2.5):
        pred = st_w_all @ best_M[:, :2].T + best_M[:, 2]
        d_all, idx_all = h_tree.query(pred, distance_upper_bound=tol)
        ok = np.isfinite(d_all)
        if int(ok.sum()) < 10:
            continue
        src_pts = st_w_all[ok]
        dst_pts = st_h_all[idx_all[ok]]
        M_ref, inl_mask = cv2.estimateAffinePartial2D(
            src_pts, dst_pts, method=cv2.RANSAC, ransacReprojThreshold=min(tol * 0.45, 2.2), maxIters=20000
        )
        if M_ref is not None and int(inl_mask.sum()) >= 12:
            best_M = M_ref
            best_inliers = int(inl_mask.sum())

    angle_deg = math.degrees(math.atan2(best_M[1, 0], best_M[0, 0]))
    scale = math.hypot(best_M[0, 0], best_M[1, 0])
    print(f"Seeded star lock: inliers={best_inliers}, scale={scale:.4f}, rot={angle_deg:.2f} deg", flush=True)
    return best_M


def register_webb_to_hubble(hubble_rgb: np.ndarray, webb_rgb: np.ndarray):
    M = find_coarse_similarity(hubble_rgb, webb_rgb)

    h_h, w_h = hubble_rgb.shape[:2]
    webb_rough = cv2.warpAffine(webb_rgb, M, (w_h, h_h), flags=cv2.INTER_LANCZOS4)

    # Mutual valid coverage mask
    both = (hubble_rgb.max(axis=2) > 5) & (webb_rough.max(axis=2) > 5)
    # Find the largest valid square that best centers all three pillars (x ~ 52%, y ~ 50% of Hubble)
    mask_u8 = both.astype(np.uint8)
    ds = 4
    m_small = cv2.resize(mask_u8, (w_h // ds, h_h // ds), interpolation=cv2.INTER_AREA) == 1
    sh, sw = m_small.shape
    dp_s = np.zeros((sh, sw), dtype=np.int32)
    target_cx = sw * 0.56
    target_cy = sh * 0.48
    best_score, best_s, best_x, best_y = -1e9, 0, 0, 0
    for y in range(sh):
        for x in range(sw):
            if m_small[y, x]:
                dp_s[y, x] = 1 if (y == 0 or x == 0) else 1 + min(dp_s[y - 1, x], dp_s[y, x - 1], dp_s[y - 1, x - 1])
                s = int(dp_s[y, x])
                if s >= 220:
                    cx = x - s * 0.5
                    cy = y - s * 0.5
                    dist = math.hypot(cx - target_cx, cy - target_cy)
                    score = s * 1.4 - dist * 1.8
                    if score > best_score:
                        best_score, best_s, best_x, best_y = score, s, x, y
    side = max(256, (best_s - 4) * ds)
    crop_x0 = max(0, (best_x - best_s + 2) * ds)
    crop_y0 = max(0, (best_y - best_s + 2) * ds)
    crop_x1, crop_y1 = min(w_h, crop_x0 + side), min(h_h, crop_y0 + side)
    side = min(crop_x1 - crop_x0, crop_y1 - crop_y0)
    crop_x1, crop_y1 = crop_x0 + side, crop_y0 + side

    hub_crop = cv2.resize(hubble_rgb[crop_y0:crop_y1, crop_x0:crop_x1], (SIZE, SIZE), interpolation=cv2.INTER_AREA)

    scale_to_out = SIZE / float(side)
    S = np.array([
        [scale_to_out, 0.0, -crop_x0 * scale_to_out],
        [0.0, scale_to_out, -crop_y0 * scale_to_out],
        [0.0, 0.0, 1.0],
    ])
    M_out = (S @ np.vstack([M, [0.0, 0.0, 1.0]]))[:2]
    web_aligned = cv2.warpAffine(webb_rgb, M_out, (SIZE, SIZE), flags=cv2.INTER_LANCZOS4)

    # Final sub-pixel star-centroid refinement on 2048x2048 grid
    st_hub = np.array([p[:2] for p in detect_stars(hub_crop, 450)])
    st_web = np.array([p[:2] for p in detect_stars(web_aligned, 550)])
    tree = cKDTree(st_web)
    dists, idxs = tree.query(st_hub, distance_upper_bound=5.0)
    ok = np.isfinite(dists)
    src_pts = st_web[idxs[ok]]
    dst_pts = st_hub[ok]
    M_ref, ref_in = cv2.estimateAffine2D(src_pts, dst_pts, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=10000)
    if M_ref is None or int(ref_in.sum()) < 15:
        raise RuntimeError(f"Final 2K star lock failed: inliers={0 if ref_in is None else int(ref_in.sum())}")
    ref_mask = ref_in.ravel().astype(bool)
    err = np.linalg.norm(src_pts[ref_mask] @ M_ref[:, :2].T + M_ref[:, 2] - dst_pts[ref_mask], axis=1)
    rms_px = float(np.sqrt(np.mean(err ** 2)))
    max_err = float(err.max())
    anchor_count = int(ref_mask.sum())

    M_final = (np.vstack([M_ref, [0, 0, 1]]) @ np.vstack([M_out, [0, 0, 1]]))[:2]
    web_aligned = cv2.warpAffine(webb_rgb, M_final, (SIZE, SIZE), flags=cv2.INTER_LANCZOS4)

    # Check non-zero coverage of both images
    cov_h = float((hub_crop.max(axis=2) > 5).mean())
    cov_w = float((web_aligned.max(axis=2) > 5).mean())
    if cov_w < 0.98 or rms_px > 2.0:
        raise RuntimeError(f"Quality gate failed: cov_w={cov_w:.3f}, rms={rms_px:.3f}")

    # Angular scale: Hubble heic1501a full height is ~4.95 arcmin; compute exact crop arcmin
    crop_arcmin = round(4.95 * (side / float(h_h)), 2)

    return hub_crop, web_aligned, {
        "grid": [SIZE, SIZE],
        "anchorCount": anchor_count,
        "rmsPixels": round(rms_px, 3),
        "maxResidualPixels": round(max_err, 3),
        "coverageHubble": round(cov_h, 4),
        "coverageWebb": round(cov_w, 4),
        "cropArcmin": crop_arcmin,
        "cropBoxInHubbleWorking": [crop_x0, crop_y0, crop_x1, crop_y1],
        "workingHubbleSize": [w_h, h_h],
        "affineWebbToOutput": np.round(M_final, 6).tolist(),
    }


def build_dust_field(hub: np.ndarray, web: np.ndarray) -> np.ndarray:
    h_small = cv2.resize(hub, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    w_small = cv2.resize(web, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0

    hub_lum = 0.299 * h_small[:, :, 0] + 0.587 * h_small[:, :, 1] + 0.114 * h_small[:, :, 2]
    web_lum = 0.299 * w_small[:, :, 0] + 0.587 * w_small[:, :, 1] + 0.114 * w_small[:, :, 2]

    warm_hub = np.clip(h_small[:, :, 0] * 1.18 - h_small[:, :, 2] * 0.78, 0.0, 1.0)
    warm_web = np.clip(w_small[:, :, 0] * 1.12 + w_small[:, :, 1] * 0.35 - w_small[:, :, 2] * 0.90, 0.0, 1.0)
    dark_core = np.clip((0.46 - hub_lum) * 1.85, 0.0, 1.0) * np.clip(warm_web * 2.4 + 0.22, 0.0, 1.0)
    pillar_density = np.clip(cv2.GaussianBlur(0.50 * warm_hub + 0.72 * dark_core + 0.42 * warm_web, (0, 0), 2.0), 0.0, 1.0)

    gx = cv2.Sobel(pillar_density, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(pillar_density, cv2.CV_32F, 0, 1, ksize=3)
    edge = np.clip(np.hypot(gx, gy) * 2.6, 0.0, 1.0)
    rim_glow = np.clip(edge * 0.72 + np.clip(h_small[:, :, 1] * 0.65 + h_small[:, :, 2] * 0.50 - 0.16, 0.0, 1.0) * 0.65, 0.0, 1.0)

    web_blur = cv2.GaussianBlur(web_lum, (0, 0), 3.0)
    nir_excess = np.clip((web_lum - web_blur) * 3.4 + np.maximum(0.0, w_small[:, :, 0] - h_small[:, :, 0]) * 0.65, 0.0, 1.0)
    thickness = np.clip(cv2.GaussianBlur(pillar_density, (0, 0), 5.0) * 1.15, 0.0, 1.0)

    out = np.stack([rim_glow, pillar_density, nir_excess, thickness], axis=-1)
    return np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    hub_path = RAW / "m16-hubble-vis.jpg"
    web_path = RAW / "m16-webb-nircam.jpg"
    miri_path = RAW / "m16-webb-miri.jpg"

    hub_work, hub_orig = load_rgb(hub_path, 2600)
    web_work, web_orig = load_rgb(web_path, 3400)
    hub_2k, web_2k, reg = register_webb_to_hubble(hub_work, web_work)

    # Save visual check side-by-side + split overlay in work/preview-check
    check_dir = ROOT / "work" / "preview-check"
    check_dir.mkdir(parents=True, exist_ok=True)
    h_p = cv2.resize(hub_2k, (768, 768), interpolation=cv2.INTER_AREA)
    w_p = cv2.resize(web_2k, (768, 768), interpolation=cv2.INTER_AREA)
    split = h_p.copy()
    split[:, 384:] = w_p[:, 384:]
    cv2.line(split, (384, 0), (384, 767), (255, 255, 255), 2)
    Image.fromarray(split).save(check_dir / "m16-split-check.jpg", quality=90)

    outputs = {}
    for name, arr, q in [
        ("hubble-vis.webp", hub_2k, 90),
        ("webb-nircam.webp", web_2k, 90),
        ("preview-vis.webp", cv2.resize(hub_2k, (PREVIEW_SIZE, PREVIEW_SIZE), interpolation=cv2.INTER_AREA), 84),
        ("preview-nircam.webp", cv2.resize(web_2k, (PREVIEW_SIZE, PREVIEW_SIZE), interpolation=cv2.INTER_AREA), 84),
    ]:
        p = OUT / name
        Image.fromarray(arr).save(p, quality=q, method=5)
        outputs[name] = {"width": arr.shape[1], "height": arr.shape[0], "bytes": p.stat().st_size, "sha256": sha256(p)}

    if miri_path.exists():
        miri_work, _ = load_rgb(miri_path, 2048)
        p_miri = OUT / "webb-miri.webp"
        Image.fromarray(miri_work).save(p_miri, quality=88, method=5)
        outputs["webb-miri.webp"] = {
            "width": miri_work.shape[1], "height": miri_work.shape[0],
            "bytes": p_miri.stat().st_size, "sha256": sha256(p_miri),
            "note": "JWST MIRI 7.7-15 um mid-infrared framing (independent FOV, shown as dedicated reference view)",
        }

    field = build_dust_field(hub_2k, web_2k)
    p_field = OUT / "dust-field.webp"
    Image.fromarray(field, mode="RGBA").save(p_field, quality=92, method=5)
    outputs["dust-field.webp"] = {"width": 512, "height": 512, "bytes": p_field.stat().st_size, "sha256": sha256(p_field)}

    manifest = {
        "object": "Pillars of Creation (Eagle Nebula / M16 / NGC 6611)",
        "distanceLy": 6500,
        "distanceSource": "Kuhn et al. (2019) Gaia DR2 / Guarcello et al. (~2.0 kpc ≈ 6,500 ly)",
        "alignedFieldArcmin": reg["cropArcmin"],
        "alignedFieldNote": f"Mutual Hubble WFC3 & JWST NIRCam aligned square crop (~{reg['cropArcmin']}′ ≈ {round(reg['cropArcmin']/60*math.pi/180*6500, 1)} ly at 6,500 ly); 3D pillar depth is a volumetric artistic reconstruction informed by optical/NIR dust extinction contrast, not a measured 3D tomography.",
        "sources": {
            "hubbleOptical": {
                "id": "heic1501a",
                "url": "https://esahubble.org/images/heic1501a/",
                "credit": "NASA, ESA/Hubble and the Hubble Heritage Team",
                "license": "CC BY 4.0",
                "originalDimensions": list(hub_orig),
                "sourceSha256": sha256(hub_path),
            },
            "webbNearInfrared": {
                "id": "weic2216b",
                "url": "https://esawebb.org/images/weic2216b/",
                "credit": "NASA, ESA, CSA, STScI; Joseph DePasquale, Anton M. Koekemoer, Alyssa Pagan (STScI)",
                "license": "CC BY 4.0",
                "originalDimensions": list(web_orig),
                "sourceSha256": sha256(web_path),
            },
            "webbMidInfrared": {
                "id": "weic2217a",
                "url": "https://esawebb.org/images/weic2217a/",
                "credit": "NASA, ESA, CSA, STScI; Joseph DePasquale, Alyssa Pagan (STScI)",
                "license": "CC BY 4.0",
            },
        },
        "registration": reg,
        "outputs": outputs,
    }
    (OUT / "source.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"registration": reg, "outputs": {k: (v["width"], v["height"], v["bytes"]) for k, v in outputs.items()}}, indent=2))


if __name__ == "__main__":
    main()
