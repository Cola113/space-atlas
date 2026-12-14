"""Regenerate meshes and lightweight derived colour maps (numpy/scipy/Pillow/spiceypy).

No photo of another world is projected onto a moon. Only Arrokoth has a measured
albedo product here. The ten radial reliefs and ALL other surface colours are
illustrations; the Eros topography and Arrokoth dual-lobe outline are mission data.
"""
from pathlib import Path
from base64 import b64encode
import hashlib
import sys
import json

import numpy as np
import requests
from PIL import Image
import scipy.ndimage as ndi
import spiceypy as spice
from jplephem.spk import SPK

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
DATA.mkdir(exist_ok=True)
SRC = ROOT / 'solar-system/src/physics'
TEX = ROOT / 'public/solar-system/textures/frontier'
TEX.mkdir(exist_ok=True)
MODEL = {}
NAIF = 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/'
ARROKOTH = 'https://pdssbn.astro.umd.edu/holdings/pds4-nh_derived:arrokoth_shapemodel_porter2024-v1.0/'
EROS = NAIF + 'dsk/asteroids/eros/'
RETRIEVED = '2026-12-14'


def source(url, cache=None):
    p = DATA / (cache or url.split('/')[-1])
    if not p.exists():
        response = requests.get(url, timeout=120)
        response.raise_for_status()
        p.write_bytes(response.content)
    return p


def encoded(values, dtype='<u2'):
    return b64encode(np.rint(values).astype(dtype).tobytes()).decode('ascii')


def plate(id, v, f, url, file, uv=None):
    # PDS convention (x, y, z) -> Three (x, z, -y) without reflecting face winding.
    v = v[:, [0, 2, 1]] * [1, 1, -1]
    radius = np.linalg.norm(v, axis=1).max()
    assert f.max() < 65536
    model = dict(source=url, sourceSha256=hashlib.sha256(file.read_bytes()).hexdigest(), retrieved=RETRIEVED,
                 displayRadiusKm=radius, vertices=len(v), faces=len(f),
                 positionsI16=encoded(v * (32767 / radius), '<i2'), indicesU16=encoded(f))
    if uv is not None:
        assert len(uv) == len(v) and uv.min() >= 0 and uv.max() <= 1
        model['uvU16'] = encoded(uv * 65535)
    MODEL[id] = model


def arrokoth():
    obj = source(ARROKOTH + 'arrokoth_porter_2024_v01.obj')
    lines = obj.read_text().splitlines()
    v = np.array([line.split()[1:] for line in lines if line.startswith('v ')], dtype=float)
    uv = np.array([line.split()[1:] for line in lines if line.startswith('vt ')], dtype=float)
    f = np.array([[token.split('/') for token in line.split()[1:]] for line in lines if line.startswith('f ')], dtype=int)
    assert np.array_equal(f[:, :, 0], f[:, :, 1])
    plate('arrokoth', v, f[:, :, 0] - 1, ARROKOTH + obj.name, obj, uv)
    # PDS4 describes sample order as left-right and line order as bottom-up.
    # Preserve both distinct south-polar projections and the published mask's
    # original constant fill. The warm RGB tint is illustrative, not spectroscopy.
    fits = source(ARROKOTH + 'albedo_arrokoth4_fp36h2_masked1.fits')
    a = np.fromfile(fits, '>f4', offset=2880).reshape(1200, 600)[::-1]
    shade = np.clip(1 + (a - .041) * 21, .65, 1.58)
    rgb = shade[:, :, None] * [174, 111, 85] + np.maximum(0, shade[:, :, None] - 1) * [0, 26, 42]
    Image.fromarray(rgb.clip(0, 255).astype('uint8')).save(TEX / 'arrokoth.webp', quality=94)
    MODEL['arrokoth']['albedoSha256'] = hashlib.sha256(fits.read_bytes()).hexdigest()


def eros():
    dsk = source(EROS + 'near-a-msi-5-erosshape-v1_0_64q.bds')
    handle = spice.dasopr(str(dsk))
    segment = spice.dlabfs(handle)
    n, m = spice.dskz02(handle, segment)
    plate('eros', spice.dskv02(handle, segment, 1, n), spice.dskp02(handle, segment, 1, m) - 1,
          EROS + dsk.name, dsk)
    spice.dascls(handle)


def daphnis():
    path = source(NAIF + 'spk/satellites/sat393_daphnis.bsp', 'sat393.bsp')
    k = SPK.open(path)
    rows = [[(s.start_jd - 2451545) * 86400, *s.daf.read_array(s.start_i, s.end_i).tolist()] for s in k.segments]
    k.close()
    (SRC / 'daphnis-equinoctial.json').write_text(json.dumps(rows, indent=2) + '\n', 'utf8')


def noise(rng, height, size):
    # Wrap longitude, reflect poleward. Same terrain signal at each resolution.
    field = rng.normal(size=(size + 1, size * 2)).astype('f')
    out = ndi.zoom(np.pad(field, [(0, 0), (1, 1)], mode='wrap'),
                   (height / (size + 1), (height * 2 + 2 * height // size) / (size * 2 + 2)),
                   order=1 if size > 128 else 3, grid_mode=True, mode='nearest')
    return out[:, height // size:height // size + height * 2]


def terrain(id, seed, axes, color, rough, source_key, note, basin=0):
    rng = np.random.default_rng(seed)
    h, w = 256, 512
    lat = np.linspace(-np.pi / 2, np.pi / 2, h, dtype='f')[:, None]
    lon = np.linspace(-np.pi, np.pi, w, endpoint=False, dtype='f')
    x, y, z = np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)
    a, b, c = axes
    r = 1 / np.sqrt((x / a)**2 + (y / c)**2 + (z / b)**2)
    field = sum(noise(rng, h, scale) * scale**-.78 for scale in [2, 4, 8, 16, 32, 64, 128])
    # Smoothly suppress longitude-dependent terms at the poles.
    relief = field * np.cos(lat)**2 * rough
    if id == 'selam':
        # Lucy measured both limbs, not the neck in shadow. Two mildly
        # overlapping spheroids leave a smooth, explicitly schematic neck.
        inner = -.100 * x + np.sqrt(.106**2 - .100**2 * (1 - x*x))
        outer =  .111 * x + np.sqrt(.117**2 - .111**2 * (1 - x*x))
        r = (inner + outer + np.sqrt((inner - outer)**2 + .00005)) / 2
        relief -= .036 * z*z
    elif id == 'dinkinesh':
        relief += .127 * np.exp(-((y - .035 * x) / .132)**2)
        relief -= .068 * np.exp(-((x - .35*y - .28) / .14)**2) * np.maximum(0, z)
    elif id == 'apophis':
        # Radar suggests elongation, not a confirmed contact binary.
        relief -= .093 * np.exp(-((x + .13) / .31)**2)
        relief += .08 * x*z
    elif id == 'daphnis':
        relief += .08 * np.exp(-(y / .115)**2)
    elif id == 'phaethon':
        relief += .05 * np.exp(-(y / .19)**2) - .10 * y**2
    elif id == 'halley':
        relief -= .09 * np.exp(-((x + .25) / .25)**2)
    elif id == 'kamo':
        relief += .08 * np.abs(x + y * .4)
    # Depressions and raised rims, NOT geolocated features.
    craters = np.zeros_like(r)
    for k in range(160):
        v = rng.normal(size=3)
        v /= np.linalg.norm(v)
        size = rng.uniform(.025, .16) if k else .39
        q = np.maximum(0, (1 - x * v[0] - y * v[1] - z * v[2]) * 2) / size**2
        craters += size * (-.29 * np.maximum(0, 1 - q)**2 + .051 * np.exp(-((q - 1) / .36)**2))
    r *= 1 + relief + craters * basin
    hh, ww = 96, 192
    rr = ndi.map_coordinates(r, np.meshgrid(np.linspace(0, h - 1, hh), np.arange(ww) * w / ww, indexing='ij'), order=1)
    if id != 'eros':
        MODEL[id] = dict(width=ww, height=hh, radiiU16=encoded(rr * (65535 / rr.max())), tier='frontier-illustration',
                         tierLabel='尺度约束的形态示意', methodNote=note, source=source_key, retrieved=RETRIEVED,
                         url=DEFINITIONS['sources'][source_key]['url'], minRadiusKm=float(rr.min()), maxRadiusKm=float(rr.max()),
                         eqAspectRatio=float(np.ptp(r * z) / np.ptp(r * x)), polarToEqRatio=float(np.ptp(r * y) / np.ptp(r * x)))
    # 4K numerical source. Downsample once for the interactive map.
    H = 2048
    field = ndi.zoom((field * .06 + craters * basin * 2.2)[::-1], H / h, order=1)
    for scale in [16, 32, 64, 128, 256, 512, 1024, 2048]:
        n = noise(rng, H, scale)
        field += (n + (.67 * np.abs(n) - .52)) * (.048 if scale < 512 else .073)
    fade = np.cos(np.linspace(-np.pi / 2, np.pi / 2, H, dtype='f'))[:, None].clip(0, 1)**.4
    # Blend a narrow wrap band, retaining grain elsewhere.
    for i in range(H // 32):
        blend = .5 * (1 - i / (H // 32))**2
        delta = (field[:, i] - field[:, -i - 1]) * blend
        field[:, i] -= delta
        field[:, -i - 1] += delta
    rgb = (1 + field[:, :, None] * fade[:, :, None]) * np.array(color, dtype='f')
    image = Image.fromarray(rgb.clip(0, 255).astype('uint8')).resize((1536, 768), Image.Resampling.LANCZOS)
    image.save(TEX / (id + '.webp'), quality=84)


def encounters():
    terrain('apophis', 99942, (.247,.157,.132), (168,143,125), .099, 'apophis-nasa', '约 340 米直径与雷达长轴约束；细节示意，并非雷达网格。', .41)
    terrain('dinkinesh', 152830, (.369,.35,.302), (173,168,159), .064, 'lucy-selam', '约 719 米等效直径和赤道脊，起伏参考露西号影像，未实测背面。', .36)
    terrain('selam', 152831, (.223,.113,.113), (175,169,157), .071, 'lucy-selam', '两瓣直径约 212 和 234 米；颈部在阴影中，连接处为模型假设。', .24)
    terrain('atlas3i', 1004083, (1.63,1.28,1.03), (121,123,130), .145, 'atlas3i-hst', '彗核半径为反照率假设下的估计；色彩和轮廓均为示意。', .36)


if __name__ == '__main__':
    DEFINITIONS = json.loads((SRC / 'body-definitions.json').read_text('utf8'))
    if '--encounters-only' in sys.argv:
        MODEL.update(json.loads((SRC/'frontier-shapes.json').read_text('utf8')))
    else:
        arrokoth()
        eros()
        daphnis()
        terrain('eros', 433, (17, 5.5, 5.5), (165, 147, 133), .05, 'eros-sbdb', '', .03)
        terrain('daphnis', 635, (4.6, 4.5, 2.8), (209, 190, 157), .052, 'pck', 'IAU 三轴；环粒腰脊与表面起伏为示意。', .34)
        terrain('halley', 1000036, (8, 4, 4), (109, 102, 97), .108, 'pck', '按 PCK 半轴，凹凸、煤黑表面和细节为示意。', .35)
        terrain('naiad', 803, (38, 28, 23), (157, 155, 153), .125, 'pck', 'PCK 平均半径 29 km，非球形起伏为示意。', .92)
        terrain('thalassa', 804, (50, 42, 30), (164, 159, 152), .083, 'pck', 'PCK 平均半径 40 km，非球形起伏为示意。', .74)
        terrain('kamo', 469219, (.032, .026, .020), (158, 142, 122), .176, 'kamo-spectrum', '估计半径约 26 m；轮廓与地表为示意，未采用任务测绘数据。', .21)
        terrain('phaethon', 3200, (3.125, 3.08, 2.92), (134, 141, 152), .071, 'phaethon-radar', '雷达约束的近球形；赤道脊、压扁程度与浅坑仅为示意。', .52)
    encounters()
    (SRC / 'frontier-shapes.json').write_text(json.dumps(MODEL, ensure_ascii=False, separators=(',', ':')), 'utf8')
