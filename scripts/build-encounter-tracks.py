"""Rebuild the three 1900–2100 SPK tracks, geocentric 2029 flyby and comet comparison.
Run with --refresh for missing kernels. Uses the frontier tool's interleaved 20 m
fit test. Heliocentric coordinates alone are NOT precise enough if the Earth
ephemeris used by the client does not come from the very same planetary kernel.
"""
import base64
import datetime as dt
import hashlib
import json
import runpy
import sys
from pathlib import Path

import requests
import spiceypy as sp

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
DEST = ROOT / 'solar-system/src'
BUILD = runpy.run_path(str(ROOT/'scripts/build-frontier-ephemeris.py'))
TRACKS = [
    ('apophis', '99942;', 20099942),
    ('dinkinesh', '152830;', 20152830),
    ('atlas3i', 'DES=3I;CAP;NOFRAG;', 1004083),
]
HALLEY = ('halley', 'DES=1P;CAP;NOFRAG;', 1000036)


def query(cmd, **kwargs):
    opts = dict(COMMAND=cmd, **kwargs)
    resp = requests.get(BUILD['HORIZONS'], params={'format':'json', **{k:f"'{v}'" for k,v in opts.items()}}, timeout=180)
    resp.raise_for_status()
    rec=resp.json()
    if 'error' in rec:
        raise ValueError(rec['error'])
    return rec


def load_spks():
    for name, cmd, target in TRACKS+[HALLEY]:
        path = DATA / (name+'.bsp')
        if '--refresh' in sys.argv and not path.exists():
            path.write_bytes(base64.b64decode(query(cmd,EPHEM_TYPE='SPK',SPK_FORMAT='B',
                START_TIME='1899-11-20', STOP_TIME='2101-02-10', STEP_SIZE='30 d')['spk']))
        assert target in sp.spkobj(str(path))


def save(path,data,indent=None):
    path.write_text(json.dumps(data,indent=indent,separators=None if indent else (',',':'))+'\n', encoding='utf8')


def passage():
    # JD in UTC, no atmospheric refraction, light time or aberration. The interval
    # includes 2029-04-13 21:45 UTC and both crossings of the reference radius.
    path=DATA/'apophis-geocentric.txt'
    if not path.exists():
        response=query('99942;',EPHEM_TYPE='VECTORS',CENTER='500@399',START_TIME='2029-04-13 18:45',
            STOP_TIME='2029-04-14 00:45',TIME_TYPE='UT',STEP_SIZE='1 m',REF_PLANE='FRAME',
            REF_SYSTEM='ICRF',OUT_UNITS='KM-S',VEC_CORR='NONE',VEC_TABLE='1',CSV_FORMAT='YES')
        path.write_text(response['result'],'utf8')
    records=path.read_text('utf8').split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()
    vectors=[[round(float(field),5) for field in line.split(',')[2:5]] for line in records]
    assert len(vectors)==361
    return dict(start='2029-04-13T18:45:00Z',stepMs=60000,center=399,target=20099942,frame='J2000',
        units='km',vectors=vectors)


def comets():
    curves={}
    for name,_,target in [TRACKS[-1],HALLEY]:
        path=DATA/(name+'.bsp')
        sp.furnsh(str(path))
        # A shared clock: watch interstellar departure AND the next Halley
        # perihelion. Denser samples around each perihelion are important.
        samples=[]
        start=dt.datetime(2024,1,1)
        # Keep the preceding half of Halley’s loop visible in the comparison.
        instant=dt.datetime(1986,2,9) if name=='halley' else start
        while instant<=dt.datetime(2063,1,1):
            tdb=(instant-BUILD['EPOCH']).total_seconds()+69.184
            p=sp.spkgeo(target,tdb,'J2000',10)[0][:3]/149597870.7
            samples.append([(instant-start).days,*[round(float(x),7) for x in p]])
            if instant==dt.datetime(2063,1,1):
                break
            step=1 if sum(p*p)<16 else (5 if sum(p*p)<225 else 22)
            instant=min(dt.datetime(2063,1,1),instant+dt.timedelta(days=step))
        curves[name]=dict(spkSha256=hashlib.sha256(path.read_bytes()).hexdigest(),samples=samples)
    sp.kclear()
    return dict(start='2024-01-01T00:00:00Z',center=10,frame='J2000',units='au',**curves)


if __name__=='__main__':
    load_spks()
    if '--events-only' not in sys.argv:
        reference,anchors=BUILD['build']('encounters',TRACKS,1900,2100,10,32*86400,8)
        save(ROOT/'solar-system/tests/encounter-reference.json',reference)
        save(DEST/'physics/encounter-anchors.json',anchors,2)
        print(reference['sources'],flush=True)
    save(DEST/'frontier/passage.json',passage())
    save(DEST/'frontier/comets.json',comets())
