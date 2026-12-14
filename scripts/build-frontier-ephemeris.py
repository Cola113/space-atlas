"""Pack five heliocentric Horizons solutions and two NEP098 moon tracks.

Requires numpy, requests, spiceypy, jplephem, and the adjacent build-ephemeris.py.
Run from the project root. The optional --refresh flag downloads missing kernels.
The 20th-degree fits use an independent interleaved check grid. Adaptive bisection
keeps Phaethon's fast perihelion in tolerance without increasing the other files.
"""
import base64
import datetime as dt
import hashlib
import json
from pathlib import Path
import runpy
import struct
import sys

import numpy as np
import requests
import spiceypy as spice
from jplephem.spk import SPK

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
DATA.mkdir(exist_ok=True)
OUT = ROOT / 'public/ephemeris'
REF = ROOT / 'solar-system/tests/frontier-reference.json'
ANCHORS = ROOT / 'solar-system/src/physics/frontier-anchors.json'
HORIZONS = 'https://ssd.jpl.nasa.gov/api/horizons.api'
SMALL = [
    ('eros', '433;', 20000433), ('arrokoth', '486958;', 20486958),
    ('kamo', '469219;', 20469219), ('halley', 'DES=1P;CAP;NOFRAG;', 1000036),
    ('phaethon', '3200;', 20003200),
]
DEGREE = 20
NODES = np.cos((np.arange(DEGREE + 1) + .5) * np.pi / (DEGREE + 1))
CHECK = np.cos(np.arange(2 * DEGREE + 3) * np.pi / (2 * DEGREE + 2))
FIT = np.linalg.inv(np.polynomial.chebyshev.chebvander(NODES, DEGREE))
EVAL = np.polynomial.chebyshev.chebvander(CHECK, DEGREE)
EPOCH = dt.datetime(2000, 1, 1, 12)
GM = {10: 132712440041.9394, 899: 6835099.97}


def day(year):
    return (dt.datetime(year, 1, 1) - EPOCH).total_seconds()


def fetch():
    for name, command, _ in SMALL:
        path = DATA / (name + '.bsp')
        if not path.exists():
            params = dict(format='json', COMMAND=f"'{command}'", EPHEM_TYPE='SPK', SPK_FORMAT='B',
                          START_TIME="'1899-11-20'", STOP_TIME="'2101-02-10'", STEP_SIZE="'30 d'")
            response = requests.get(HORIZONS, params=params, timeout=180)
            response.raise_for_status()
            path.write_bytes(base64.b64decode(response.json()['spk']))
    tools = runpy.run_path(str(ROOT / 'scripts/build-ephemeris.py'))
    tools['RangeFile'].BLOCK = 4194304
    for i, name in enumerate(['naiad', 'thalassa'], 1):
        tools['excerpt'](name, f'nep098_part-{i}.bsp', {802 + i, 899}, 2020, 2035)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def build(system, tracks, first, last, center, spacing, precision):
    directory = OUT / system
    directory.mkdir(exist_ok=True)
    inputs, kernels = {}, {}
    for name, command, target in tracks:
        path = DATA / ((name + '.bsp') if center == 10 else f'jpl/{name}-2019-2036.bsp')
        if center == 899:
            kernels[target] = SPK.open(str(path))
        else:
            spice.furnsh(str(path))
        inputs[name] = {'source': HORIZONS if center == 10 else command, 'target': target,
                        'spkSha256': sha(path.read_bytes()), 'command': command}
    def evaluate(target, t, velocity=False):
        if target not in kernels:
            if np.ndim(t):
                return np.array([spice.spkgeo(target, et, 'J2000', center)[0][:3] for et in t])
            state = spice.spkgeo(target, t, 'J2000', center)[0]
            return state if velocity else state[:3]
        kernel = kernels[target]
        moon, planet = kernel[8, target], kernel[8, center]
        day_offset = np.array(t) / 86400
        if velocity:
            p, v = moon.compute_and_differentiate(2451545., day_offset)
            c, w = planet.compute_and_differentiate(2451545., day_offset)
            return np.r_[p - c, (v - w) / 86400]
        return (moon.compute(2451545., day_offset) - planet.compute(2451545., day_offset)).T

    filemeta, references, epochs = {}, [], {}
    for name, _, target in tracks:
        epochs[name] = []
        for instant in [day(first) + 69.184, day(last + 1) + 69.184]:
            state = evaluate(target, instant, True)
            epochs[name].append([instant, *state.tolist(), GM[center]])
    for year in range(first, last + 1):
        payload, descriptors = bytearray(), []
        for name, _, target in tracks:
            def position(t):
                return evaluate(target, t)

            def fit(a, interval):
                times = a + (1 + NODES) * (interval / 2)
                coeffs = (FIT @ position(times)).astype(f'<f{precision}')
                truth = position(a + (CHECK + 1) * interval / 2)
                error = np.max(np.linalg.norm(EVAL @ coeffs - truth, axis=1))
                if error > .02:
                    if interval < 1800:
                        raise ValueError((name, error, interval))
                    fit(a, interval / 2)
                    fit(a + interval / 2, interval / 2)
                    return
                inputs[name]['maxCheckKm'] = max(float(error), inputs[name].get('maxCheckKm', 0))
                if not descriptors or descriptors[-1]['target'] != target or descriptors[-1]['interval'] != interval:
                    payload.extend(b'\0' * (-len(payload) % 8))
                    descriptors.append(dict(target=target, center=center, interval=interval, initial=a, count=0,
                                            precision=precision, degree=DEGREE, offset=len(payload)))
                descriptors[-1]['count'] += 1
                payload.extend(coeffs.T.tobytes())

            # Use a global grid so adjacent yearly chunks carry identical polynomials.
            left, right = day(year) - 120, day(year + 1) + 120
            start = day(first) - 86400 if center == 10 else day(first) - 43200
            a = start + np.floor((left - start) / spacing) * spacing
            while a < right:
                fit(float(a), spacing)
                a += spacing
            payload.extend(b'\0' * (-len(payload) % 8))
            for t in [day(year) + 69.184, day(year) + 13123456.789, day(year + 1) + 69.183]:
                references.append([year, target, t, *position(t).tolist()])
        meta = dict(version=1, system=system, year=year, frame='J2000', timescale='TDB', units='km', tracks=descriptors)
        header = json.dumps(meta, separators=(',', ':')).encode()
        header += b' ' * (-len(header) % 8)
        blob = b'ATLEPH01' + struct.pack('<II', len(header), len(payload)) + header + payload
        (directory / f'{year}.bin').write_bytes(blob)
        filemeta[str(year)] = sha(blob)
        if year % 10 == 0:
            print(system, year, len(blob), flush=True)
    for kernel in kernels.values():
        kernel.close()
    spice.kclear()
    return dict(sources=inputs, files=filemeta, center=center, fixtures=references), epochs


if __name__ == '__main__':
    if '--refresh' in sys.argv:
        fetch()
    results, anchors = {}, {}
    for name, rows, first, last, center, spacing, precision in [
        ('visitors', SMALL, 1900, 2100, 10, 32 * 86400, 8),
        ('inner-neptune', [(body, f'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/nep098_part-{i}.bsp', 802+i)
                           for i, body in enumerate(['naiad', 'thalassa'], 1)], 2020, 2035, 899, 28800, 4)
    ]:
        result, boundary = build(name, rows, first, last, center, spacing, precision)
        results[name] = result
        anchors.update(boundary)
        print(result['sources'])
    REF.write_text(json.dumps(results, separators=(',', ':')), encoding='utf-8')
    ANCHORS.write_text(json.dumps(anchors, indent=2) + '\n', encoding='utf-8')
