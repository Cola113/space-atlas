"""Register the ESO public composite to the Hubble public composite offline."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

SIZE = 2048
Image.MAX_IMAGE_PIXELS = 210_000_000


def observation(path, infrared=False):
    with Image.open(path) as source:
        dimensions = source.size
        if not infrared:
            return np.array(source.resize((SIZE, SIZE), Image.Resampling.LANCZOS)), dimensions
        # ESO and Hubble coordinate listings provide a coarse tangent-plane seed.
        source.draft("RGB", (dimensions[0] // 2, dimensions[1] // 2))
        image = np.array(source)
    height, width = image.shape[:2]
    center_ra_offset = (83.822156 - 83.7905320053) * np.cos(np.deg2rad(5.4)) * 60
    center_dec_offset = (-5.390986 + 5.41397796614) * 60
    affine = np.array([
        [width / SIZE * 30.03 / 71.84, 0, width * (.5 + (center_ra_offset - 15.015) / 71.84)],
        [0, height / SIZE * 30.03 / 88.35, height * (.5 + (center_dec_offset - 15.015) / 88.35)],
    ])
    return cv2.warpAffine(image, affine, (SIZE, SIZE), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP), dimensions


def stars(image):
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY).astype(np.float32)
    local = cv2.GaussianBlur(gray, (0, 0), 4)
    contrast = gray - local
    maxima = (contrast == cv2.dilate(contrast, np.ones((7, 7), np.uint8))) & (contrast > 13) & (gray > 83)
    mask = np.uint8(contrast > 6)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    points = []
    yy, xx = np.nonzero(maxima)
    for y, x in zip(yy, xx):
        if not (6 <= x < SIZE - 6 and 6 <= y < SIZE - 6):
            continue
        label = labels[y, x]
        if stats[label, cv2.CC_STAT_AREA] > 420:
            continue
        cut = np.s_[y-3:y+4, x-3:x+4]
        weights = np.maximum(0, contrast[cut] - 4) * (labels[cut] == label)
        dx = (weights.sum(axis=0) @ np.arange(-3, 4)) / weights.sum()
        dy = (weights.sum(axis=1) @ np.arange(-3, 4)) / weights.sum()
        points.append((x + dx, y + dy, float(contrast[y, x]), x, y))
    points.sort(key=lambda p: p[2], reverse=True)
    return points


def register(optical, infrared):
    visible = np.array([p[:2] for p in stars(optical)])
    infrared = np.array([p[:2] for p in stars(infrared)])
    tree = cKDTree(infrared)
    candidates = tree.query_ball_point(visible, 54)
    shifts = np.concatenate([v - infrared[idx] for v, idx in zip(visible, candidates) if idx])
    votes, xs, ys = np.histogram2d(*shifts.T, bins=55, range=[[-55, 55], [-55, 55]])
    x, y = np.unravel_index(np.argmax(votes), votes.shape)
    coarse = np.array([xs[x]+1, ys[y]+1])
    closest, anchor = tree.query(visible - coarse)
    best = closest < 11
    matrix, inliers = cv2.estimateAffine2D(infrared[anchor[best]], visible[best], method=cv2.RANSAC,
                                          ransacReprojThreshold=2.0, maxIters=10000)
    if matrix is None:
        raise ValueError("No robust affine solution for matched stars")
    for tolerance in (3.0, 2.5, 2.0):
        aligned = infrared @ matrix[:, :2].T + matrix[:, 2]
        distance, index = cKDTree(aligned).query(visible)
        keep = distance <= tolerance
        # Solve one-to-one stellar correspondences and retain documented measured residuals.
        use = sorted(np.flatnonzero(keep), key=lambda i: distance[i])
        unique = {}
        for i in use:
            unique.setdefault(index[i], i)
        src = infrared[list(unique)]
        dst = visible[list(unique.values())]
        matrix = np.linalg.lstsq(np.column_stack((src, np.ones(len(src)))), dst, rcond=None)[0].T
    errors = np.linalg.norm(src @ matrix[:, :2].T + matrix[:, 2] - dst, axis=1)
    rms = float(np.sqrt(np.mean(errors * errors)))
    quadrants = {(x > SIZE / 2, y > SIZE / 2) for x, y in dst}
    if len(src) < 12 or len(quadrants) != 4 or rms > 2:
        raise ValueError(f"Registration gate failed: {len(src)} anchors, {len(quadrants)} quadrants, RMS {rms:.3f}")
    return matrix, dict(
        method="Official field centers and angular scales seed a tangent-plane resample; stellar maxima, affine RANSAC, and least-squares one-to-one refinement at 2048 pixels.",
        grid=[SIZE, SIZE], anchorCount=len(src), rmsPixels=rms, maxResidualPixels=float(errors.max()),
        affineNearInfraredToHubble=matrix.tolist(),
        anchors=np.round(np.column_stack((src, dst, errors)), 4).tolist(),
        anchorColumns=["vistaSeedX", "vistaSeedY", "hubbleX", "hubbleY", "residualPx"],
        caveat="Inlier residual of two rendered outreach composites, not an absolute astrometric uncertainty.",
    )


def separate(image, candidates):
    # Interpolate compact stellar cores with Telea's weighted ring-neighbour interpolation.
    # The input away from the masks never passes through a smoothing kernel.
    mask = np.zeros((SIZE, SIZE), np.uint8)
    for _, _, contrast, x, y in candidates:
        cv2.circle(mask, (x, y), 4 if contrast > 65 else 3 if contrast > 30 else 2, 255, -1)
    guide = cv2.inpaint(image, mask, 3, cv2.INPAINT_TELEA)
    catalog = []
    for x, y, contrast, ix, iy in candidates:
        color = image[iy, ix].astype(float) / 255
        catalog.append(dict(x=round((x + .5)/SIZE, 7), y=round((y + .5)/SIZE, 7),
                            power=round(min(1, max(color) * (.36 + contrast / 150)), 4),
                            color=np.round(color, 4).tolist()))
    return guide, catalog


def main():
    parser = argparse.ArgumentParser()
    for name in ("optical", "infrared", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    optical, _ = observation(args.optical)
    nir, nir_dimensions = observation(args.infrared, infrared=True)
    matrix, registration = register(optical, nir)
    nir = cv2.warpAffine(nir, matrix, (SIZE, SIZE), flags=cv2.INTER_LANCZOS4)
    optical_candidates = stars(optical)
    nir_candidates = stars(nir)
    guide, optical_catalog = separate(optical, optical_candidates)
    nir_guide, nir_catalog = separate(nir, nir_candidates)
    tree = cKDTree([p[:2] for p in optical_candidates])
    distances, _ = tree.query([p[:2] for p in nir_candidates])
    # Candidates lack a compact optical counterpart; a catalogue match is required to
    # establish membership or determine whether dust, colour or crowding is responsible.
    embedded = [s for s, p, dist in zip(nir_catalog, nir_candidates, distances) if dist > 4 and p[2] >= 26]
    output = args.output
    output.mkdir(parents=True, exist_ok=True)
    for name, image, quality in [
        ("observation", optical, 93), ("cloud-guide", guide, 96),
        ("infrared-observation", nir, 93), ("infrared-guide", nir_guide, 96),
        ("density-guide", cv2.resize(guide, (320, 320), interpolation=cv2.INTER_AREA), 94),
    ]:
        Image.fromarray(image).save(output / (name + ".webp"), quality=quality, method=5)
    for name, catalog in [("stars", optical_catalog), ("infrared-stars", embedded)]:
        (output / (name + ".json")).write_text(json.dumps(catalog, separators=(",", ":")), encoding="utf-8")
    print(json.dumps(dict(registration=registration, nirDimensions=nir_dimensions,
                          starCandidates=len(optical_catalog), infraredCandidates=len(embedded))))


if __name__ == "__main__":
    main()
