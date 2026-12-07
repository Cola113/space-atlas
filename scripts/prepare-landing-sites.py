"""Build runtime panoramas for the second landing sites on existing bodies.

Reads saved generation sources and APPENDS to the published provenance record;
it never calls the network and never rewrites the original batch's entries.

    python scripts/prepare-landing-sites.py --sources <source-directory>

The source directory holds the raw provider PNGs. Their 3840x2160 frames are
reparameterized to 3840x1920 exactly like the first batch (see
landing_texture_lib.py), because the provider answers a 2:1 request with 16:9.
"""
import argparse
import json
from datetime import date
from pathlib import Path
from PIL import Image
from landing_texture_lib import dynamic_cloud_sea, panorama_from_frame, panorama_with_dp_wrap, panorama_with_traced_skyline, panorama_with_vacuum_dp_wrap, panorama_with_vacuum_skyline, sha256

MODEL_NOTE = {
    'model': 'gpt-image-2.5-sunburst',
    'requestedQuality': 'high',
    'requestedSize': '3840x1920',
    'qualityExecutionVerified': False,
}
# Default for the 2026-09-16 batch. A site processed later carries its own date in its
# extra fields, which override this one in the entry below.
GENERATED_ON = '2026-09-16'

# id, source file, mode, processing, extra record fields
SITES = [
    ('phobos-60e', 'phobos-60E-raw.png',
     'reference-redraw with MRO HiRISE orbital imagery',
     'Provider frame 1376x768 was reparameterized to 360x180 at 3840x1920; it is not a native 2:1 '
     'source and the local Lanczos resize is not AI upscaling. Black vacuum sky removed above a per-column '
     'source-pixel skyline; all terrain below it stays opaque, including dark crater-wall shadows; '
     'narrow wrap blend; nadir smoothing; WebP encoding. Phobos has no ground panorama: the terrain is '
     'a new ground-level redraw informed by the saved MRO HiRISE orbital references, with no source pixel '
     'claimed as surveyed ground.',
     {'generatedOn': '2026-09-27',
      'model': 'unverified (Antigravity generate_image)',
      'requestedQuality': None, 'requestedSize': None, 'requestedAspectRatio': '16:9',
      'generationRecord': 'phobos-generation-notes-20260927.md',
      'references': ['NASA/JPL-Caltech/University of Arizona HiRISE PSP_007769_9010 (orbital morphology only)',
                     'atlas-work/refs/phobos-20260927/SOURCES.md (local source log)'],
      'requestedSizeAccepted': None, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('phobos-311e', 'phobos-311e-raw.png',
     'reference-redraw with MRO HiRISE orbital morphology (gemini-nano-banana-2.1 4K)',
     'Native 4K 16:9 frame (5504x3072) generated via GCP Vertex AI gemini-nano-banana-2.1; '
     '96px left and 64px right outer smear margins trimmed, seamlessly wrapped across a 300-column DP '
     'wavy overlap seam, per-column vacuum skyline traced and placed with peak rim at 45.5 deg '
     '(~32.4-45.3 deg around the basin, ~36.4 deg toward Mars azimuth 91 deg) to restore deep Stickney '
     'Crater walls and lower-limb Mars rim occlusion while keeping Mars center (38.1-43.8 deg) clear '
     'for aiming, downsampled via Lanczos to 4096x2048 RGBA WebP (no upscaling), RGB seam-blended '
     'and nadir smoothed with solid interior alpha preserved.',
     {'generatedOn': '2026-12-01',
      'reprocessedOn': '2026-12-07',
      'model': 'gemini-nano-banana-2.1',
      'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'generationRecord': 'phobos-generation-notes-20260927.md',
      'references': ['NASA/JPL-Caltech/University of Arizona HiRISE PSP_007769_9010 (orbital morphology only)',
                     'atlas-work/refs/phobos-20260927/SOURCES.md (local source log)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('moon-farside', 'moon-farside-retry-1.png',
     'reference-edit with same-body material reference',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. The landscape is a new drawing informed by the '
     'mare floor description of Von Karman crater; the same body\'s published Hadley-Apennine panorama was '
     'attached for regolith colour and grain only, and is not reproduced.',
     {'references': ['public/surface/moon.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('pluto-charonface', 'pluto-charonface.png',
     'reference-edit with same-body material reference',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing; the Sputnik Planitia panorama was '
     'attached for ice colour and grain only, and is not reproduced.',
     {'references': ['public/surface/pluto.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('mercury-pole', 'mercury-pole.png',
     'reference-edit with same-body material reference',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing; the Caloris plains panorama was '
     'attached for regolith colour and tone only, and is not reproduced.',
     {'references': ['public/surface/mercury.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('io-subjovian', 'io-subjovian.png',
     'reference-edit with same-body material reference',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing; the volcanic plain panorama was '
     'attached for sulfur and basalt colour only, and is not reproduced.',
     {'references': ['public/surface/io.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('europa-subjovian', 'europa-subjovian.png',
     'reference-edit with same-body material reference',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing; the sub-Jovian ice field panorama was '
     'attached for ice colour and fracture tone only, and is not reproduced.',
     {'references': ['public/surface/europa.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('mars-phoenix', 'mars-phoenix.png',
     'multi-reference edit: observed Phoenix panorama for ground pattern, same-body panorama for material',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing. NASA PIA13804, the real full-circle '
     'Phoenix panorama of this landing area, supplied the polygonal ground pattern and flat horizon; the '
     'same body\'s Gediz Vallis panorama supplied Mars soil colour and tone. Lander deck, solar panels, '
     'meteorology mast and arm trenches visible in the photograph were not reproduced, and no pixel of '
     'either input is preserved.',
     {'references': ['NASA/JPL-Caltech/University of Arizona PIA13804 (ground pattern, observed)',
                     'public/surface/mars.webp (same body, material character only)'],
      'requestedSizeAccepted': False}),
    ('charon', 'charon.png',
     'text-to-image',
     'Complete 3840x2160 generated panorama reparameterized to 360x180 at 3840x1920; top-connected black '
     'sky removed; narrow wrap blend; nadir smoothing; WebP encoding. No reference image was supplied.',
     {'requestedSizeAccepted': False}),
    ('venus', 'venus.png',
     'reference-edit with the observed Venera 13 landing panorama',
     'Provider frame 3840x2160 reparameterized to 360x180 at 3840x1920; top-connected black sky removed; '
     'narrow wrap blend; nadir smoothing; WebP encoding. New drawing. The real Venera 13 colour panorama of '
     'this landing area (7.5S, 303E, east of Phoebe Regio) supplied the flat layered rock slabs, the dark '
     'soil with angular gravel and the warm ochre tone; that frame spans only about 40 degrees vertically, '
     'so the ground below it, which the probe never photographed, continues the same material and no new '
     'landform type is introduced. Lander hardware in the photograph (toothed rim, disc lens cap, striped '
     'ranging rod, antenna) was not reproduced, and no pixel of the input is preserved.',
     {'references': ['Venera 13 lander colour panorama, USSR/NASA, public domain (ground character, observed)'],
      'requestedSizeAccepted': False}),
    ('ceres', 'ceres-occator.png',
     'reference-edit with a Dawn orbiter mosaic of the same feature',
     'Source frame is already 3840x1920, the requested 2:1, so unlike every earlier site it is NOT '
     'reparameterized from 16:9; top-connected black sky removed; narrow wrap blend; nadir smoothing; '
     'WebP encoding. New drawing. The Dawn mosaic PIA21924 (Cerealia Facula at about 19.7N, 239.6E) and '
     'PIA24021 supplied the white-to-pale-yellow salt crust tone, its fractured structure, the dark '
     'gray-brown crater-floor regolith and the contrast between them; the top-down spacecraft viewpoint, '
     'framing, false-colour treatment and lighting of those images were not copied, and no pixel of the '
     'input is preserved. Standing height, side view of the deposit.',
     {'references': ['NASA/JPL-Caltech/UCLA/MPS/DLR/IDA PIA21924 (material and landform character)',
                     'NASA/JPL-Caltech/UCLA/MPS/DLR/IDA PIA24021 (salt/regolith contrast, false colour)'],
      # This batch was generated on 2026-09-19; the earlier sites keep 2026-09-16.
      'generatedOn': '2026-09-19',
      'requestedSizeAccepted': True}),
    ('earth', 'earth-maunakea.png',
     'text-to-image',
     'Source frame is native 3840x1920, the requested 2:1, so it is NOT reparameterized from 16:9. '
     'The provider kept a thin blue atmospheric band between the black sky and the cloud deck, so the '
     'transparent sky region is traced per column (through black and blue-dominant pixels, stopping at '
     'the first cloud or terrain pixel) instead of the black flood fill alone; the skyline now has a '
     'four-pixel coverage feather and a continuous cloud-deck horizon to avoid cutout stair steps. A separate translucent cloud-sea layer '
     'is extracted from the same frame for slow simulated drift; distant bluish summit '
     'silhouettes inside that band are removed with the sky. Wrap blend; nadir smoothing; WebP encoding. '
     'New drawing of the Mauna Kea summit cinder-cone plateau above the trade-wind cloud inversion; no '
     'reference image was supplied.',
     {'generatedOn': '2026-09-25',
      'requestedSizeAccepted': True}),
    ('moon-tycho', 'moon-tycho-4k-raw.png',
     'iterative multi-reference edit easter-egg panorama (gpt-image-2.5-sunburst)',
     'Provider frame 3840x2160 (requested 3840x2160 quality high; Image 1: pre-refinement moon-tycho '
     'panorama edit target, SHA-256 95042905b4f82802d47014b0ddfbd6bed842c19f11b8796c06ef863d36065ec5; '
     'Image 2: public/surface/moon-4k.webp for lunar regolith material only; no source pixels preserved) '
     'was seamlessly wrapped across a 240-column minimum-cost wavy '
     'overlap seam with two-band tone blending, reparameterized via Lanczos to 3840x1920 (not claimed as native '
     '2:1), top-connected pure-black vacuum sky flood-filled transparent, nadir smoothed, and encoded to RGBA '
     'WebP. Fictional commemorative tribute scene (Cyberpunk 2077: Phantom Liberty) at Tycho Crater rim; not '
     'surveyed lunar terrain.',
     {'generatedOn': '2026-11-22',
      'model': 'gpt-image-2.5-sunburst',
      'requestedQuality': 'high',
      'requestedSize': '3840x2160',
      'references': [
          'public/surface/moon-tycho.webp before refinement (edit target; SHA-256 95042905b4f82802d47014b0ddfbd6bed842c19f11b8796c06ef863d36065ec5)',
          'public/surface/moon-4k.webp (same body, regolith albedo and micro-texture only)',
      ],
      'editTargetSha256': '95042905b4f82802d47014b0ddfbd6bed842c19f11b8796c06ef863d36065ec5',
      'requestedSizeAccepted': True,
      'sourceNative2to1': False,
      'aiUpscaled': False}),
    ('triton', 'triton.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1; no input reference images) '
     'was seamlessly wrapped across a 280-column minimum-cost wavy overlap seam with two-band tone blending, '
     'per-column vacuum skyline traced above terrain to avoid punching dark wind-streak shadows, '
     'downsampled via Lanczos to 4096x2048 (not claimed as native 2:1; no AI upscaling), '
     'nadir smoothed, and encoded to RGBA WebP. Artistic surface reconstruction informed by Voyager 2 Triton observations; '
     'no surveyed ground panorama exists.',
     {'generatedOn': '2026-11-28',
      'model': 'gemini-nano-banana-2.1',
      'provider': 'gcp-vertex-ai',
      'requestedQuality': None,
      'requestedSize': '4K',
      'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL Voyager 2 Triton observations (text description only; no image input)'],
      'requestedSizeAccepted': True,
      'sourceNative2to1': False,
      'aiUpscaled': False}),
    ('iapetus', 'iapetus.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1; no input reference images) '
     'was seamlessly wrapped across a 280-column minimum-cost wavy overlap seam with two-band tone blending, '
     'per-column vacuum skyline traced above terrain so dark Cassini Regio carbonaceous slopes stay opaque, '
     'and the terrain band below the skyline (y >= 925, 2147 rows) was vertically placed starting at row 887 '
     '(+12.0 deg peak ridge) and downsampled via Lanczos to 4096x1161 on a transparent 4096x2048 canvas '
     '(not claimed as native 2:1; zero upscaling) so the equatorial ridge does not occlude Saturn (27-36 deg altitude), '
     'nadir smoothed, and encoded to RGBA WebP. Artistic surface reconstruction informed by Cassini Iapetus observations; '
     'no surveyed ground panorama exists.',
     {'generatedOn': '2026-11-28',
      'model': 'gemini-nano-banana-2.1',
      'provider': 'gcp-vertex-ai',
      'requestedQuality': None,
      'requestedSize': '4K',
      'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL-Caltech Cassini Iapetus observations (text description only; no image input)'],
      'requestedSizeAccepted': True,
      'sourceNative2to1': False,
      'aiUpscaled': False}),
    ('mimas', 'mimas-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced above terrain with peak rim placed at +52 deg '
     'so the central Herschel eastern saddle sits near 0 deg while towering icy walls frame half-buried 37.3 deg Saturn '
     'and its vertical 94.7 deg ring arc, downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL-Caltech Cassini Mimas Herschel Crater observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('amalthea', 'amalthea-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced with peak red cliffs at +58 deg and central '
     'gorge near -4 deg so 45.2 deg marbled Jupiter rises half-buried through the rust-red canyon, downsampled via '
     'Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA Galileo Amalthea observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('metis', 'metis-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced keeping native canyon relief so 66.2 deg '
     'colossal Jupiter rises from the dark fractured chasm between soaring umber crags, downsampled via Lanczos to '
     '4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA Galileo Metis observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('proteus', 'proteus-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced keeping monolithic charcoal-black polyhedral '
     'cliffs flanking the central chasm so 24.2 deg cobalt Neptune rises half-buried behind obsidian facets, '
     'downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL Voyager 2 Proteus observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('ganymede', 'ganymede-v2.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced with peak Galileo Regio escarpment placed at '
     '+44 deg so the bright grooved Sulci valley horizon sits at +1.5 deg below low-hovering 7.5 deg Jupiter and '
     'overhead volumetric auroras, downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA Galileo and Juno Ganymede observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('haumea', 'haumea-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced with peak crystalline water-ice hills placed '
     'at +12 deg leaving the upper sky wide open for Haumea\'s 180-degree equatorial ice ring and ellipsoidal shadow, '
     'downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['Ortiz et al. 2017 Nature & Kuiper Belt spectroscopy of Haumea (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('hyperion', 'hyperion-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced with peak honeycomb sponge walls placed at '
     '+40 deg so the central serrated rim sits near +3.5 deg below tumbling golden Saturn and its wide-open rings, '
     'downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL-Caltech Cassini Hyperion flyby observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('pan', 'pan-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced keeping the smooth creamy equatorial ridge '
     'right along -4 to +3 deg so 51.7 deg Saturn and 360-degree Encke Gap A-ring walls sweep unimpeded around the moon, '
     'downsampled via Lanczos to 4096x2048 RGBA WebP (not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL-Caltech Cassini Pan PIA21436 observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
    ('vesta', 'vesta-v1.png',
     'text-to-image (gemini-nano-banana-2.1)',
     'Provider frame 5504x3072 (requested 4K 16:9 via GCP Vertex AI gemini-nano-banana-2.1) seamlessly wrapped across '
     'a 280-column DP wavy overlap seam, per-column vacuum skyline traced with the 22 km Rheasilvia central peak placed '
     'at +29 deg and the curving 505 km basin rim at +6 to +12 deg, downsampled via Lanczos to 4096x2048 RGBA WebP '
     '(not native 2:1; zero upscaling).',
     {'generatedOn': '2026-12-07', 'model': 'gemini-nano-banana-2.1', 'provider': 'gcp-vertex-ai',
      'requestedQuality': None, 'requestedSize': '4K', 'requestedAspectRatio': '16:9',
      'references': ['NASA/JPL-Caltech Dawn Vesta Rheasilvia observations (text description only)'],
      'requestedSizeAccepted': True, 'sourceNative2to1': False, 'aiUpscaled': False}),
]

parser = argparse.ArgumentParser()
parser.add_argument('--sources', type=Path, required=True)
parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'public/surface')
# Processing one site later does not mean the earlier sources are still on disk, and
# the entries for them are already published, so allow selecting the ones to rebuild.
parser.add_argument('--only', help='comma-separated site ids; default is every site in SITES')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

selected = set(args.only.split(',')) if args.only else None
known = {site[0] for site in SITES}
if selected is not None and not selected <= known:
    raise SystemExit(f'--only names unknown sites: {sorted(selected - known)}')

record_path = args.output / 'landings-provenance.json'
published = json.loads(record_path.read_text(encoding='utf-8'))
records = published['assets']
by_id = {entry['id']: index for index, entry in enumerate(records)}

for site_id, filename, mode, processing, extra in SITES:
    if selected is not None and site_id not in selected:
        continue
    source = args.sources / 'raw' / filename
    # The earth sky carries an atmospheric band the black flood fill would keep;
    # its transparent region needs the per-column skyline trace instead.
    if site_id == 'phobos-60e':
        image = panorama_with_vacuum_skyline(source)
    elif site_id == 'phobos-311e':
        image = panorama_with_vacuum_dp_wrap(source, size=(4096, 2048), overlap=300, max_horizon_deg=45.5, trim_x=(96, 64))
    elif site_id == 'triton':
        image = panorama_with_vacuum_dp_wrap(source, size=(4096, 2048), overlap=280)
    elif site_id == 'iapetus':
        image = panorama_with_vacuum_dp_wrap(source, size=(4096, 2048), overlap=280, max_horizon_deg=12.0)
    elif site_id in ('mimas', 'amalthea', 'metis', 'proteus', 'ganymede', 'haumea', 'hyperion', 'pan', 'vesta'):
        max_h = {
            'mimas': 52.0,
            'amalthea': 58.0,
            'metis': None,
            'proteus': None,
            'ganymede': 44.0,
            'haumea': 12.0,
            'hyperion': 40.0,
            'pan': None,
            'vesta': 29.0,
        }[site_id]
        image = panorama_with_vacuum_dp_wrap(source, size=(4096, 2048), overlap=280, max_horizon_deg=max_h)
    elif site_id == 'moon-tycho':
        image = panorama_with_dp_wrap(source)
    elif site_id == 'earth':
        image = panorama_with_traced_skyline(source)
    else:
        image = panorama_from_frame(source)
    dest = args.output / f'{site_id}.webp'
    image.save(dest, quality=91, method=6, exact=True)
    entry = {
        'id': site_id,
        'generatedOn': GENERATED_ON,
        'mode': mode,
        'sourceFile': filename,
        'sourceDimensions': list(Image.open(source).size),
        'deliveredDimensions': list(image.size),
        'sourceSha256': sha256(source),
        'file': dest.name,
        'sha256': sha256(dest),
        'bytes': dest.stat().st_size,
        'processing': processing,
        **MODEL_NOTE, **extra,
    }
    if site_id == 'earth':
        cloud_dest = args.output / 'earth-cloud-sea.webp'
        cloud = dynamic_cloud_sea(source, ground=image)
        cloud.save(cloud_dest, quality=91, method=6, exact=True)
        entry['cloudLayerFile'] = cloud_dest.name
        entry['cloudLayerSha256'] = sha256(cloud_dest)
        entry['cloudLayerBytes'] = cloud_dest.stat().st_size
    if site_id in by_id:
        records[by_id[site_id]] = entry
    else:
        records.append(entry)
    print(f'{site_id}: {image.size}, {entry["bytes"]} bytes', flush=True)

published['updatedOn'] = date.today().isoformat()
record_path.write_text(json.dumps(published, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
