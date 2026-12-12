"""Rebuild the offline E-21 excerpt. See solar-system/src/missions/CASSINI_DATA.md."""
import argparse
import csv
import hashlib
import json
import math
import os
import re
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen

import spiceypy as spice

OUT = Path(__file__).resolve().parents[1] / 'solar-system/src/missions/cassini-data.json'
NAIF = 'https://naif.jpl.nasa.gov/pub/naif/pds/data/co-s_j_e_v-spice-6-v1.0/cosp_1000/data/'
INMS = 'https://pds-ppi.igpp.ucla.edu/data/CO-S-INMS-3-L1A-U-V1.0/DATA/SATURN/2015/274_304_OCT/301/'
# Load the mission-specific PCK *after* the generic one (per NAIF).
KERNELS = {
    'lsk/naif0012.tls': '6279f0007955c31a202b80ec419b82e04ab4f2cdd369ed8346b68abbc5978bd7',
    'pck/pck00010.tpc': '9e8c02dfe283ff65c01ef1982a1d42746ea8b9a172e62dc1f453bcafb9ddbfc5',
    'pck/enceladus_ssd_250728_v2.tpc': '21577baf51ef428b77eeda488c03ca6df90fa764da8c6ba7d3ca7a4d879e6c04',
    'spk/200128RU_SCPSE_15279_15310.bsp': 'be9bff93b41bccd642b7e767cc8c692f6de3a2c8b992505a9289afe30890cd03',
}
FMT = 'b3c76566afcedc0ce958eac15b5f688ac9e6279d9d8594ec3f3db3bf5d97ab26'
PART = 'b35ba2e13637218dc7c0260173e67ed9bb5ef47bb7362049026f3d4dd9f5bf02'
START = '2015-10-28T15:19:42.000Z'
FRAME = 'IAU_ENCELADUS'
DURATION = 360


def source(url, expected, partial=False):
    path = Path(url.split('/')[-1] + ('.part' if partial else ''))
    if not path.exists():
        headers = {'Range': 'bytes=17900000-23900000'} if partial else {}
        with urlopen(Request(url, headers=headers), timeout=60) as response:
            if partial and response.headers.get('Content-Range') != 'bytes 17900000-23900000/55098274':
                raise ValueError('Unexpected range for ' + url)
            buf = response.read(12_000_000)
    else:
        buf = path.read_bytes()
    if hashlib.sha256(buf).hexdigest() != expected:
        raise ValueError('Source SHA-256 mismatch: ' + url)
    if not path.exists():
        path.write_bytes(buf)
    return path


def counts():
    names = re.findall(r'\bNAME\s*=\s*"([\w/ ]+)"', source(INMS + 'L1A_STRUCT_06.FMT', FMT).read_text('ascii'))
    data = source(INMS + '201530115_L1A_06.CSV', PART, True)
    # The slice brackets the desired interval on both sides; omit the two cut records.
    rows = csv.DictReader(data.read_text('ascii').splitlines()[1:-1], fieldnames=names)
    start = datetime.fromisoformat(START[:-1])
    t0 = (start.hour * 3600 + start.minute * 60 + start.second) * 1000
    selected = []
    for row in rows:
        dt = int(row['UTTIME']) - t0
        if not (0 <= dt <= DURATION * 1000 and row['TARGET'] == 'ENCELADUS'
                and row['SOURCE'] == 'csn' and float(row['MASS']) == 18.0):
            continue
        offset = datetime.strptime(row['SCLK'], '%Y-%jT%H:%M:%S.%f') - start
        if (round(offset.total_seconds() * 1000) != dt or row['COADD_CNT'] != '1'
                or row['CSP_FIL_3_STATUS'] != 'High-EV' or row['TABLE_SET_ID'] != '233-1'):
            raise ValueError('Unexpected timing or acquisition settings')
        selected.append([dt, int(row['C2COUNTS'])])
    if len(selected) != 121 or sum(n for _, n in selected) != 199:
        raise ValueError('INMS excerpt is incomplete')
    return selected


def generate():
    for remote, digest in KERNELS.items():
        spice.furnsh(str(source(NAIF + remote, digest)))
    start_et = spice.str2et(START[:-1])
    radii = list(spice.bodvrd('602', 'RADII', 3)[1])

    def state(seconds, body='-82', frame=FRAME):
        return spice.spkezr(body, start_et + seconds, frame, 'NONE', '602')[0]

    def trajectory(body, step):
        samples = []
        for t in range(0, DURATION + 1, step):
            sample = [round(float(c), 7 if i < 3 else 9) for i, c in enumerate(state(t, body))]
            if body == '-82':
                sample.append(round(math.hypot(*state(t, body, 'J2000')[3:]), 9))
            samples.append(sample)
        return {'step': step, 'rows': samples}

    # For this flyby the distance to the triaxial reference surface has one minimum.
    def altitude(t):
        return spice.nearpt(state(t)[:3], *radii)[1]

    left, right = 0, DURATION
    while right - left > 0.00001:
        d = (right - left) / 3
        if altitude(left + d) < altitude(right - d):
            right -= d
        else:
            left += d
    return {
        'start': START, 'duration': DURATION, 'closestOffsetMs': round(500 * (left + right)),
        'frame': FRAME, 'observer': 602, 'target': -82, 'aberration': 'NONE', 'radii': radii,
        'craft': trajectory('-82', 6), 'sun': trajectory('10', 60), 'saturn': trajectory('699', 60),
        'counts': counts(),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--check', action='store_true', help='verify without replacing the packaged slice')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    os.chdir(args.cache)  # CSPICE receives short ASCII names even with a Unicode checkout path.
    payload = json.dumps(generate(), separators=(',', ':'), allow_nan=False) + '\n'
    if args.check:
        if OUT.read_text('utf-8') != payload:
            raise ValueError('Different packaged slice; inspect source versions before updating')
    else:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_bytes(payload.encode('ascii'))
    print(f'{OUT.name}: {len(payload)} bytes')
