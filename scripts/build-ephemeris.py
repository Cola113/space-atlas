"""Extract original JPL Chebyshev records into independently loadable years.

Setup: python -m venv --system-site-packages data/ephemeris-tools
       data/ephemeris-tools/Scripts/python -m pip install jplephem==2.24
Run:   data/ephemeris-tools/Scripts/python scripts/build-ephemeris.py

Raw SPK excerpts and HTTP ranges stay in ignored data/. Published coefficients
retain the original polynomial degree and time interval. Float32 is used only
when the all-times quantization bound is < 0.1 km per track; otherwise Float64.
This bounds encoding error, not the accuracy of JPL's physical orbit solution.
"""
import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
import struct

import numpy as np
import requests
from jplephem.daf import DAF
from jplephem.spk import SPK
from jplephem.excerpter import write_excerpt

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'data' / 'jpl'
DEST = ROOT / 'public' / 'ephemeris'
BASE = 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/'
SOURCES = {
    'saturn': ('sat441.bsp', {601, 602, 603, 604, 605, 606, 607, 608, 699}),
    'uranus': ('ura184_part-3.bsp', {701, 702, 703, 704, 705, 799}),
    'neptune': ('nep098_part-1.bsp', {801, 899}),
    'pluto': ('plu060.bsp', {9, 10, 901, 999}),
    'phobos': ('mar099.bsp', {401, 402, 499}),
    'jupiter': ('jup365.bsp', {505, 516, 599}),
    'proteus': ('nep098_part-3.bsp', {808, 899}),
    'pan': ('sat415.bsp', {618, 699}),
    'bennu': ('bennu_refdrmc_v1.bsp', {2101955}),
}
# Per-system default year spans and optional target re-expression (hours, degree)
# when an upstream NAIF kernel is heavily oversampled or stores type-3 velocities.
SYSTEM_YEARS = {
    'pan': (1950, 2049),
    'bennu': (2016, 2022),
}
REEXPRESS = {
    ('proteus', 808): (12.0, 15),
    ('pan', 618): (6.0, 15),
}
J2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)


def source_url(system, filename):
    if system == 'bennu':
        return f'https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/spk/{filename}'
    return BASE + filename


def epoch(year):
    # Calendar label interpreted as TDB, not a UTC-to-TDB conversion.
    return (datetime(year, 1, 1, tzinfo=timezone.utc) - J2000).total_seconds()


class RangeFile:
    """Read only required HTTP ranges, with a validated on-disk block cache."""
    BLOCK = 256 * 1024

    def __init__(self, url):
        self.url = url
        self.offset = 0
        self.directory = CACHE / (url.rsplit('/', 1)[1] + '.ranges')
        self.directory.mkdir(parents=True, exist_ok=True)
        self.session = requests.Session()

    def seek(self, offset, whence=0):
        if whence != 0:
            raise ValueError('Only absolute seeks supported')
        self.offset = offset

    def read(self, size):
        output = bytearray()
        while size:
            start = (self.offset // self.BLOCK) * self.BLOCK
            path = self.directory / str(start)
            if path.exists():
                data = path.read_bytes()
            else:
                end = start + self.BLOCK - 1
                response = self.session.get(self.url, headers={'Range': f'bytes={start}-{end}', 'Accept-Encoding': 'identity'}, timeout=45)
                response.raise_for_status()
                cr = response.headers.get('Content-Range', '')
                if response.status_code != 206 or not cr.startswith(f'bytes {start}-'):
                    raise RuntimeError(f'Server did not honor the SPK byte range: {response.status_code} {cr}')
                data = response.content
                returned_end = int(cr.split('/')[0].split('-')[1])
                if len(data) != returned_end - start + 1:
                    raise RuntimeError('Truncated SPK range')
                path.write_bytes(data)
            offset = self.offset - start
            count = min(size, len(data) - offset)
            if count <= 0:
                raise EOFError('SPK range exceeded file')
            output.extend(data[offset:offset + count])
            self.offset += count
            size -= count
        return bytes(output)

    def close(self):
        self.session.close()


def excerpt(system, filename, targets, first=1900, last=2100):
    path = CACHE / f'{system}-{first - 1}-{last + 1}.bsp'
    if path.exists():
        check = SPK.open(path)
        present = {seg.target for seg in check.segments}
        check.close()
        if targets <= present:
            return path
        path.unlink()
    print(f'Extracting {filename}: targets {sorted(targets)} ({first}-{last})', flush=True)
    remote = RangeFile(source_url(system, filename))
    if system in ('saturn', 'phobos', 'neptune', 'jupiter', 'proteus', 'pan'):
        remote.BLOCK = 4 * 1024 * 1024
    source = SPK(DAF(remote))
    summaries = [summary for summary, segment in zip(source.daf.summaries(), source.segments) if segment.target in targets]
    found = {descriptor[2] for _, descriptor in summaries}
    if found != targets:
        raise RuntimeError(f'Missing targets: {targets - found}')
    pending = path.with_suffix('.partial')
    with pending.open('w+b') as stream:
        write_excerpt(source, stream, 2451545 + (epoch(first) - 86400) / 86400,
                      2451545 + (epoch(last + 1) + 86400) / 86400, summaries)
    source.close()
    pending.replace(path)
    print(f'{system}: {path.stat().st_size / 1048576:.2f} MiB extracted', flush=True)
    return path


def reexpress_segments(segments, first, last, hours, degree):
    """Re-express position tracks onto uniform Chebyshev windows with measured residual."""
    interval = hours * 3600.0
    seg_ranges = []
    for s in segments:
        init_jd, int_days, coeffs = s.load_array()
        lo = (init_jd - 2451545.0) * 86400.0
        hi = (init_jd + coeffs.shape[1] * int_days - 2451545.0) * 86400.0
        seg_ranges.append((lo, hi, s))
    seg_ranges.sort(key=lambda x: x[0])
    cov_lo = seg_ranges[0][0]
    cov_hi = max(hi for _, hi, _ in seg_ranges)
    req_start = epoch(first) - 86400.0
    req_end = epoch(last + 1) + 86400.0
    if cov_lo > req_start + 1.0 or cov_hi < req_end - 1.0:
        raise ValueError(f'Segment coverage [{cov_lo}, {cov_hi}] misses [{req_start}, {req_end}]')
    # Tile backwards from cov_hi (identical to build-small-body-ephemeris.py) so every window lies strictly inside [cov_lo, cov_hi].
    windows = math.ceil((cov_hi - req_start) / interval)
    initial = cov_hi - windows * interval
    if initial < cov_lo:
        # Shrink slightly to stay within exact [cov_lo, cov_hi]
        initial = cov_lo
        windows = math.floor((cov_hi - cov_lo) / interval)
    if initial > req_start + 1.0 or initial + windows * interval < req_end - 1.0:
        raise ValueError(f'Cannot fit {hours}h windows inside [{cov_lo}, {cov_hi}] covering [{req_start}, {req_end}]')
    n_fit = max(degree * 4, 48)
    x_fit = np.cos(np.pi * (np.arange(n_fit) + 0.5) / n_fit)  # Chebyshev nodes (strictly interior to (-1, 1))
    vander_fit = np.polynomial.chebyshev.chebvander(x_fit, degree)
    pinv_fit = np.linalg.pinv(vander_fit)
    x_chk = np.linspace(-0.999999, 0.999999, 29)
    vander_chk = np.polynomial.chebyshev.chebvander(x_chk, degree)

    starts = initial + np.arange(windows) * interval
    t_fit = (starts[:, None] + 0.5 * interval * (x_fit[None, :] + 1.0)).ravel()
    pos_fit = np.empty((len(t_fit), 3), dtype=np.float64)
    covered = np.zeros(len(t_fit), dtype=bool)
    for lo, hi, s in seg_ranges:
        mask = (t_fit >= lo) & (t_fit <= hi)
        if np.any(mask):
            pos_fit[mask] = s.compute(2451545.0, t_fit[mask] / 86400.0)[:3].T
            covered[mask] = True
    if not np.all(covered):
        raise ValueError('Uncovered fit epochs during re-expression')
    pos_fit = pos_fit.reshape(windows, n_fit, 3)
    coeffs_w = np.einsum('dn,wnc->wcd', pinv_fit, pos_fit)

    sample_idx = np.unique(np.concatenate([np.arange(min(200, windows)), np.arange(max(0, windows - 200), windows), np.linspace(0, windows - 1, min(windows, 800), dtype=int)]))
    t_chk = (starts[sample_idx, None] + 0.5 * interval * (x_chk[None, :] + 1.0)).ravel()
    pos_chk = np.empty((len(t_chk), 3), dtype=np.float64)
    for lo, hi, s in seg_ranges:
        mask = (t_chk >= lo) & (t_chk <= hi)
        if np.any(mask):
            pos_chk[mask] = s.compute(2451545.0, t_chk[mask] / 86400.0)[:3].T
    approx_chk = np.einsum('md,wcd->wmc', vander_chk, coeffs_w[sample_idx]).reshape(-1, 3)
    worst_residual = float(np.max(np.linalg.norm(approx_chk - pos_chk, axis=1)))
    if worst_residual > 0.02:
        raise ValueError(f'Re-expression residual {worst_residual} km too large')
    quantized = coeffs_w.astype('<f4')
    bound = float(np.max(np.linalg.norm(np.sum(np.abs(coeffs_w - quantized), axis=2), axis=1)))
    precision = 4 if (bound + worst_residual) < 0.1 else 8
    print(f'  re-expressed target={segments[0].target}: {windows} windows ({hours}h deg {degree}), residual={worst_residual:.6f} km, f32_bound={bound:.6f} km -> {"f32" if precision == 4 else "f64"}', flush=True)
    return {
        'target': segments[0].target, 'center': segments[0].center,
        'initial': initial, 'interval': interval, 'degree': degree,
        'precision': precision, 'encodingBoundKm': (bound if precision == 4 else 0.0) + worst_residual,
        'sourceResidualKm': worst_residual,
        'coefficients': coeffs_w.astype('<f4' if precision == 4 else '<f8'),
        'segments': seg_ranges,
    }


def build(system, filename, path, first, last):
    kernel = SPK.open(path)
    tracks = []
    by_target = {}
    for segment in kernel.segments:
        if segment.frame != 1 or segment.data_type not in (2, 3):
            raise ValueError('Expected original J2000 SPK type 2/3 records')
        by_target.setdefault(segment.target, []).append(segment)
    for target_id, segs in by_target.items():
        if (system, target_id) in REEXPRESS:
            hours, deg = REEXPRESS[(system, target_id)]
            tracks.append(reexpress_segments(segs, first, last, hours, deg))
            continue
        for segment in segs:
            initial_jd, interval_days, coefficients = segment.load_array()
            coefficients = np.moveaxis(coefficients[:3], 0, 1)  # record / xyz / ascending degree
            quantized = coefficients.astype('<f4')
            # |T_n(x)| <= 1 throughout [-1,1]. Triangle inequality gives a
            # conservative bound for every time in every original record.
            bound = float(np.max(np.linalg.norm(np.sum(np.abs(coefficients - quantized), axis=2), axis=1)))
            precision = 4 if bound < .1 else 8
            tracks.append({
                'target': segment.target, 'center': segment.center,
                'initial': (initial_jd - 2451545) * 86400,
                'interval': interval_days * 86400,
                'degree': coefficients.shape[2] - 1,
                'precision': precision, 'encodingBoundKm': bound if precision == 4 else 0,
                'coefficients': coefficients.astype('<f4' if precision == 4 else '<f8'),
                'segment': segment,
            })
    directory = DEST / system
    directory.mkdir(parents=True, exist_ok=True)
    files, fixtures = {}, []
    for year in range(first, last + 1):
        start, end = epoch(year) - 86400, epoch(year + 1) + 86400
        sample_times = [epoch(year), epoch(year) + 123456.789, epoch(year + 1)]
        if len(SOURCES[system][1]) == 1:
            span = epoch(year + 1) - epoch(year)
            sample_times.extend(epoch(year) + fraction * span for fraction in (.25, .5, .75))
        payload, metadata = bytearray(), []
        for track in tracks:
            i = max(0, math.floor((start - track['initial']) / track['interval']))
            j = min(len(track['coefficients']), math.floor((end - track['initial']) / track['interval']) + 1)
            if j <= i:
                continue  # Kernels can split a target into multiple date segments.
            data = track['coefficients'][i:j]
            payload.extend(b'\0' * ((-len(payload)) % 8))
            info = {key: value for key, value in track.items() if key not in ('coefficients', 'segment', 'segments')}
            info.update(initial=track['initial'] + i * track['interval'], count=j-i, offset=len(payload))
            metadata.append(info)
            payload.extend(data.tobytes())
            # Independent evaluator in jplephem supplies test vectors at the
            # year boundaries and a non-midpoint epoch; JS must reproduce them.
            for t in sample_times:
                if not (track['initial'] <= t <= track['initial'] + len(track['coefficients']) * track['interval']):
                    continue
                if 'segment' in track:
                    expected = track['segment'].compute(2451545, t / 86400)[:3]
                else:
                    seg = [s for lo, hi, s in track['segments'] if lo - 1e-3 <= t <= hi + 1e-3][-1]
                    expected = seg.compute(2451545, t / 86400)[:3]
                fixtures.append({'system': system, 'year': year, 'target': track['target'], 'center': track['center'], 'tdbSeconds': t, 'positionKm': expected.tolist()})
        for target in SOURCES[system][1]:
            intervals = sorted((t['initial'], t['initial'] + t['count'] * t['interval']) for t in metadata if t['target'] == target)
            covered = start
            for lo, hi in intervals:
                if lo > covered:
                    raise ValueError(f'{system}/{year}/{target}: gap in source coverage')
                covered = max(covered, hi)
            if covered < end:
                raise ValueError(f'{system}/{year}/{target}: incomplete source coverage')
        header = json.dumps({'version': 1, 'system': system, 'year': year, 'frame': 'J2000', 'timescale': 'TDB', 'units': 'km', 'tracks': metadata}, separators=(',', ':')).encode()
        header += b' ' * ((-len(header)) % 8)
        content = b'ATLEPH01' + struct.pack('<II', len(header), len(payload)) + header + payload
        name = f'{year}.bin'
        (directory / name).write_bytes(content)
        files[str(year)] = {'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()}
    result = {
        'source': source_url(system, filename), 'excerptSha256': hashlib.sha256(path.read_bytes()).hexdigest(),
        'fromYear': first, 'throughYear': last,
        'tracks': [{k: v for k, v in t.items() if k not in ('coefficients', 'segment', 'segments')} for t in tracks],
        'files': files,
    }
    kernel.close()
    print(f'{system}: {sum(f["bytes"] for f in files.values()) / 1048576:.2f} MiB published; maximum track encoding bound {max(t["encodingBoundKm"] for t in tracks):.6f} km', flush=True)
    return result, fixtures


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--download-only', action='store_true')
    parser.add_argument('--merge', action='store_true', help='merge selected systems into the shared manifest and reference fixtures')
    parser.add_argument('--system', choices=list(SOURCES))
    parser.add_argument('--first', type=int, default=1900)
    parser.add_argument('--last', type=int, default=2100)
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    DEST.mkdir(parents=True, exist_ok=True)
    sources, fixtures = {}, []
    for system, (filename, targets) in SOURCES.items():
        if args.system and args.system != system:
            continue
        sys_first, sys_last = SYSTEM_YEARS.get(system, (args.first, args.last))
        path = excerpt(system, filename, targets, sys_first, sys_last)
        if not args.download_only:
            sources[system], reference = build(system, filename, path, sys_first, sys_last)
            fixtures.extend(reference)
    if not args.download_only:
        if args.merge:
            manifest_path = DEST / 'manifest.json'
            manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
            manifest['sources'].update(sources)
            manifest_path.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
            fixture_path = ROOT / 'solar-system' / 'tests' / 'ephemeris-reference.json'
            kept = [r for r in json.loads(fixture_path.read_text(encoding='utf-8')) if r['system'] not in sources]
            fixture_path.write_text(json.dumps(kept + fixtures, separators=(',', ':')), encoding='utf-8')
            return
        suffix = f'-{args.system}' if args.system else ''
        (DEST / f'manifest{suffix}.json').write_text(json.dumps({'version': 1, 'fromYear': args.first, 'throughYear': args.last, 'generatedWith': 'jplephem 2.24', 'sources': sources}, indent=2), encoding='utf-8')
        (ROOT / 'solar-system' / 'tests' / f'ephemeris-reference{suffix}.json').write_text(json.dumps(fixtures, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
