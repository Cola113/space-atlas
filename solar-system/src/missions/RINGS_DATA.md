# Saturn occultation photometer

The module reuses the solar scene's `ring-tau-profile.json`. No science data is
fetched at runtime. The [NASA PDS label](https://opus.pds-rings.seti.org/holdings/volumes/COUVIS_8xxx/COUVIS_8001/data/UVIS_HSP_2008_210_BETCEN_E_TAU01KM.LBL)
identifies **CO-SR-UVIS-HSP-2/4-OCC-V3.0**, volume COUVIS_8001, Cassini UVIS
HSP, β Centauri egress on day 210 of 2008. Use the label's dataset ID rather
than inferring it from the older profile's free-text version description.
The [original table](https://opus.pds-rings.seti.org/holdings/volumes/COUVIS_8xxx/COUVIS_8001/data/UVIS_HSP_2008_210_BETCEN_E_TAU01KM.TAB)
has SHA-256 `4686e27151d5cf1598b75b45d25a523a03597a6bae56c99e6fc7d5dda8fd2975`.

* Radius is measured from Saturn's centre. Use the existing 66,122 samples,
  74,491–140,612 km inclusive, 1 km spacing. Normal optical depth τ is from
  column 5, rounded to 0.001. Unlike the main scene, the experiment uses no
  extrapolated D-ring data.
* The profile fills negative values by interpolation. A separate 2-bit mask
  keeps these distinct from measurements: 2,333 filled values including
  17 explicitly bad rows (NOTE_FLAG bit 64), 2,713 non-negative values below
  the product-level 0.01 detection limit, 296 at the column 6 upper limit,
  and 60,780 remaining. Compare **before** rounding. The upper limit denotes
  25% photon-counting uncertainty, not a precise optical depth or a claim of
  complete opacity. The separate list of bad radii distinguishes them from
  the other filled samples. The graph includes fills; the cursor labels them.
* The source was observed at 66.7° elevation in 110–190 nm; all rows include
  light from two stars (NOTE_FLAG bit 16). Moving a single virtual star instead
  applies a homogeneous thin-slab approximation `T = exp(−τ / sin B)`, B the
  viewing elevation above the ring plane (5–90°). T is unscattered direct flux
  divided by incident flux. This is neither an event replay nor a visible-band
  prediction. Real wakes, azimuth and source geometry can alter transmission.
  The displayed star glow, ring radiance and illustrative solar lighting
  do not enter the readout. The chart bins **T**, not τ, showing mean and range.

To rebuild the mask, keep the original binary-preserved TAB outside the checkout.
Run from the repository root with the project's existing dependencies:

```sh
node scripts/build-rings-quality.mjs /path/to/UVIS_HSP_2008_210_BETCEN_E_TAU01KM.TAB
npx --no-install tsx --test solar-system/tests/rings-experiment.test.js
node scripts/verify-saturn-rings.mjs
```

The generator checks the archive hash, positions, flag patterns, number of
filled cells and every non-negative value against the existing profile.
The standalone browser test starts a loopback-only harness and writes screenshots
in `test-results/saturn-rings` or `ATLAS_RINGS_OUTPUT`.
