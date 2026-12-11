"""Append independent JPL Horizons + CSPICE ground-audit samples for the 2026-12-07 9-site batch.

Preserves all existing fixtures in solar-system/tests/ground-audit-reference.json,
fetches heliocentric ICRF vectors (CENTER=500@10) from JPL Horizons for all 9 new bodies
and their parent planets, evaluates CSPICE IAU_<BODY> frames (pck00011.tpc) for the 7 PCK
bodies (mimas, amalthea, metis, proteus, ganymede, pan, vesta) and retains the documented
illustrative spin basis for hyperion (chaotic tumbler) & haumea (uncalibrated spin meridian).
"""
import csv
import hashlib
import io
import json
import os
import sys
from pathlib import Path

import numpy as np
import requests
import spiceypy as spice

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'data/science-audit'
REF_PATH = ROOT / 'solar-system/tests/ground-audit-reference.json'

TARGET_IDS = {'mimas', 'amalthea', 'metis', 'proteus', 'ganymede', 'haumea', 'hyperion', 'pan', 'vesta'}
EXPEDITION_IDS = {'mercury-double-sunrise', 'pluto-ice-blades', 'callisto', 'tethys', 'umbriel', 'deimos',
                  'titan-moray', 'moon-connecting-ridge', 'mars-candor', 'mars-three-forks', 'bennu', 'comet-67p'}
if '--expedition' in sys.argv:
    TARGET_IDS = EXPEDITION_IDS
HORIZONS_COMMANDS = {
    'mimas': ('601', '(601)', '500@10'),
    'hyperion': ('607', '(607)', '500@10'),
    # Horizons serves 618 Pan from sat415_merged_DE437 while 699 Saturn uses sat441l/DE441.
    # Querying 618 directly relative to Saturn (500@699) stays within a single coherent frame
    # and avoids mixing DE437 and DE441 Saturn barycenter offsets (~2.3 km).
    'pan': ('618', '(618)', '500@699'),
    'saturn': ('699', '(699)', '500@10'),
    'ganymede': ('503', '(503)', '500@10'),
    'amalthea': ('505', '(505)', '500@10'),
    'metis': ('516', '(516)', '500@10'),
    'jupiter': ('599', '(599)', '500@10'),
    'proteus': ('808', '(808)', '500@10'),
    'neptune': ('899', '(899)', '500@10'),
    'vesta': ("'4;'", '4 Vesta', '500@10'),
    'haumea': ("'136108;'", '136108 Haumea', '500@10'),
    'mercury': ('199', '(199)', '500@10'),
    'pluto': ('999', '(999)', '500@10'),
    'charon': ('901', '(901)', '500@999'),
    'callisto': ('504', '(504)', '500@599'),
    'tethys': ('603', '(603)', '500@699'),
    'umbriel': ('702', '(702)', '500@799'),
    'uranus': ('799', '(799)', '500@10'),
    'deimos': ('402', '(402)', '500@499'),
    'mars': ('499', '(499)', '500@10'),
    'titan': ('606', '(606)', '500@699'),
    'moon': ('301', '(301)', '500@399'),
    'earth': ('399', '(399)', '500@10'),
    'bennu': ("'101955;'", '101955 Bennu', '500@10'),
    'comet-67p': ('90000702', 'Churyumov-Gerasimenko', '500@10'),
}
RELATIVE_PARENTS = {'pan': 'saturn', 'charon':'pluto', 'callisto':'jupiter', 'tethys':'saturn',
                    'umbriel':'uranus', 'deimos':'mars', 'titan':'saturn', 'moon':'earth'}
PCK_FRAMES = {
    'mimas': 'IAU_MIMAS',
    'amalthea': 'IAU_AMALTHEA',
    'metis': 'IAU_METIS',
    'proteus': 'IAU_PROTEUS',
    'ganymede': 'IAU_GANYMEDE',
    'pan': 'IAU_PAN',
    'vesta': 'IAU_VESTA',
    **{name: 'IAU_' + name.upper() for name in ('mercury', 'pluto', 'callisto', 'tethys', 'umbriel',
                                              'deimos', 'titan', 'moon', 'mars')},
}

inputs = [
    item for item in json.loads((CACHE / 'ground-input.json').read_text(encoding='utf-8'))
    if item['siteId'] in TARGET_IDS
]
if not inputs:
    raise RuntimeError('No batch-2 inputs found in data/science-audit/ground-input.json')

os.chdir(ROOT / 'data/jpl')  # CSPICE on Windows cannot open non-ASCII paths.
active, lines = False, []
for line in Path('pck00011.tpc').read_text(encoding='ascii').splitlines():
    if line.strip() == '\\begindata':
        active = True
    elif line.strip() == '\\begintext':
        active = False
    elif active:
        lines.append(line)
spice.lmpool(lines)
if '--expedition' in sys.argv:
    for name, url in {
        'bennu_v17.tpc': 'https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/pck/bennu_v17.tpc',
        'ROS_CG_ROT_1408_1409_V10.TPC': 'https://naif.jpl.nasa.gov/pub/naif/ROSETTA/kernels/pck/ROS_CG_ROT_1408_1409_V10.TPC',
    }.items():
        kernel = Path(name)
        if not kernel.exists():
            if '--download' not in sys.argv:
                raise FileNotFoundError(f'{name}: rerun with --download')
            response = requests.get(url, timeout=30)
            response.raise_for_status()
            kernel.write_bytes(response.content)
        spice.furnsh(name)

# Register NAIF small-body ID for Vesta if needed by CSPICE name lookup (2000004).
# Collect required epochs per body name.
needed_epochs = {}
for item in inputs:
    t = item['tdbSeconds']
    needed_epochs.setdefault(item['id'], set()).add(t)
    if item['parent'] != 'sun':
        needed_epochs.setdefault(item['parent'], set()).add(t)

CHUNK = 60
vectors, sources = {}, {}
for name, epoch_set in sorted(needed_epochs.items()):
    dates = sorted(epoch_set)
    command, check_token, center = HORIZONS_COMMANDS[name]
    vectors[name], chunks = {}, []
    for start in range(0, len(dates), CHUNK):
        epochs = dates[start:start + CHUNK]
        query = {
            'format': 'json', 'COMMAND': command, 'CENTER': center, 'MAKE_EPHEM': 'YES',
            'EPHEM_TYPE': 'VECTORS', 'TIME_TYPE': 'TDB', 'REF_PLANE': 'FRAME', 'REF_SYSTEM': 'ICRF',
            'VEC_TABLE': '2', 'VEC_CORR': 'NONE', 'OUT_UNITS': 'KM-S', 'CSV_FORMAT': 'YES',
            'TLIST': "'" + ' '.join(f'{2451545 + t / 86400:.12f}' for t in epochs) + "'",
        }
        query_id = hashlib.sha256(json.dumps(query, sort_keys=True).encode()).hexdigest()[:16]
        path = CACHE / f'horizons-{name}-{query_id}.json'
        if not path.exists():
            if '--download' not in sys.argv:
                raise FileNotFoundError(f'{path.name}: rerun with --download')
            response = requests.post('https://ssd.jpl.nasa.gov/api/horizons.api', data=query, timeout=90)
            response.raise_for_status()
            payload = response.json()
            result = payload.get('result', '')
            if '$$SOE' not in result:
                raise ValueError(payload.get('error', result or f'Invalid Horizons response for {name}'))
            if len(result.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()) != len(epochs):
                raise ValueError(f'{name}: Horizons truncated epochs')
            path.write_text(json.dumps(payload, indent=2), encoding='utf-8')
        raw = path.read_bytes()
        result = json.loads(raw)['result']
        header = result.split('$$SOE')[0]
        if check_token.lower() not in header.lower():
            raise ValueError(f'Wrong target in {path.name}: expected {check_token}')
        rows = list(csv.reader(io.StringIO(result.split('$$SOE')[1].split('$$EOE')[0].strip())))
        if len(rows) != len(epochs):
            raise ValueError(f'Missing epochs: {name}, {len(rows)} / {len(epochs)}')
        for t, row in zip(epochs, rows):
            if abs((float(row[0]) - 2451545) * 86400 - t) > 0.0002:
                raise ValueError(f'Wrong TDB epoch {name}')
            vectors[name][t] = np.array(list(map(float, row[2:5])))
        chunks.append({
            'url': 'https://ssd.jpl.nasa.gov/api/horizons.api',
            'query': query,
            'sha256': hashlib.sha256(raw).hexdigest(),
            'header': header,
        })
    sources[name] = {'requests': chunks}
    print(f'{name}: {len(vectors[name])} independent Horizons epochs in {len(chunks)} request(s)', flush=True)


def position(name, t):
    if name == 'sun':
        return np.zeros(3)
    if name in RELATIVE_PARENTS:
        return vectors[RELATIVE_PARENTS[name]][t] + vectors[name][t]
    return vectors[name][t]


def solar_visibility(sun, parent):
    r, R = sun['angularDiameter'] / 2, parent['angularDiameter'] / 2
    center = np.array(sun['direction'])
    occluder = np.array(parent['direction'])
    separation = spice.vsep(center, occluder)
    if separation > r + R:
        return 1.0
    if separation + r < R:
        return 0.0
    count = 131072
    index = np.arange(count) + 0.5
    rho = np.sqrt(index / count) * np.tan(r)
    theta = index * (np.pi * (3 - np.sqrt(5)))
    east = np.cross(center, [1, 0, 0] if abs(center[0]) < 0.9 else [0, 1, 0])
    east /= np.linalg.norm(east)
    north = np.cross(center, east)
    rays = center + np.outer(rho * np.cos(theta), east) + np.outer(rho * np.sin(theta), north)
    rays /= np.linalg.norm(rays, axis=1)[:, None]
    return float(np.mean(rays @ occluder < np.cos(R)))


def body_rotation_j2000_to_fixed(item):
    t = item['tdbSeconds']
    bid = item['id']
    if bid in ('bennu', 'comet-67p'):
        return spice.tipbod('J2000', {'bennu':2101955,'comet-67p':1000012}[bid], t)
    if bid in PCK_FRAMES:
        if bid == 'vesta':
            return spice.tipbod('J2000', 2000004, t)
        return spice.pxform('J2000', PCK_FRAMES[bid], t)
    b = item['illustrativeBasis']
    # Rows of J2000->body-fixed rotation matrix are [prime, east, north] in J2000.
    return np.array([b['prime'], b['east'], b['north']], dtype=np.float64)


new_fixtures = []
for item in inputs:
    t = item['tdbSeconds']
    body = position(item['id'], t)
    rotation = body_rotation_j2000_to_fixed(item)
    lat, lon = np.radians([item['latitude'], item['longitude']])
    up = spice.latrec(1, lon, lat)
    east = np.array([-np.sin(lon), np.cos(lon), 0.0])
    north = np.cross(up, east)
    local = np.array([east, up, -north]) @ rotation
    observer = body + rotation.T @ (up * (item['radiusKm'] + 0.00165))
    targets = {}
    for name in dict.fromkeys(('sun', item['parent'], *(item.get('extraTargets') or []))):
        target = position(name, t)
        relative = target - observer
        distance = np.linalg.norm(relative)
        direction = local @ relative / distance
        radius = 695700.0 if name == 'sun' else (item.get('targetRadiiKm') or {}).get(name, item['parentRadiusKm'])
        lit_fraction = 1.0 if name == 'sun' else (1.0 + spice.vdot(
            spice.vhat(-target), spice.vhat(observer - target))) / 2.0
        targets[name] = {
            'direction': direction.tolist(),
            'distanceKm': float(distance),
            'angularDiameter': float(2.0 * np.arcsin(radius / distance)),
            'illuminatedFraction': float(lit_fraction),
            'sunDirection': (local @ spice.vhat(-target)).tolist() if name != 'sun' else None,
        }
    clean = {k: v for k, v in item.items() if k != 'illustrativeBasis'}
    fixture = {**clean, 'targets': targets}
    if item['parent'] != 'sun':
        fixture['visibleSolarFraction'] = solar_visibility(targets['sun'], targets[item['parent']])
    new_fixtures.append(fixture)

ref = json.loads(REF_PATH.read_text(encoding='utf-8'))
kept = [f for f in ref['fixtures'] if f['siteId'] not in TARGET_IDS]
ref['fixtures'] = kept + new_fixtures
if '--expedition' in sys.argv:
    ref['expeditionHorizons'] = sources
else:
    ref.setdefault('horizons', {}).update(sources)
REF_PATH.write_text(json.dumps(ref, indent=2) + '\n', encoding='utf-8')
sites = sorted({f['siteId'] for f in ref['fixtures']})
print(f'Updated ground-audit-reference.json: {len(ref["fixtures"])} fixtures across {len(sites)} landing sites')
